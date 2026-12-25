    // Breakpoints in files that no editor shows. Nobody follows their lines, so they are looked for again by their text. A file
    // is only read when it matters: a program starts, or the list of the breakpoints is on the screen.
    //   breakpointsAreReady(adapter) -> null | promise     for debug-program.js, before a start: null when nothing has to be
    //                                                      read. It always resolves, after three seconds at the latest
    //   lookForBreakpointFiles()                           for the list
    //   breakpointText(path) -> { lines, textOf } | null   the text of a file as far as the page has it
    //   breakpointDiskDoc(path), breakpointDiskDocs()      the documents of those that were read here and are not open
    //   breakpointFileState(path, item) -> { missing, beyond }
    //   breakpointPathMoved(workspaceId, from, to)         a file or folder has another path; '' when the user has deleted it
    // A file that is gone for another reason keeps its breakpoints: another branch may have it again.

    const BREAKPOINT_READS = 4;            // at the same time
    const BREAKPOINT_READ_MS = 3000;

    // workspace -> { files: path -> { doc, fresh, missing }, reading: path -> promise, taken: { path: [breakpoint] } }. All windows
    // on the workspace share it. taken: what went with a deleted file, for when the deletion is taken back.
    const breakpointBooks = new Map();

    function breakpointBook(id = state.workspaceId) {
        if (!breakpointBooks.has(id)) breakpointBooks.set(id, { files: new Map(), reading: new Map(), taken: {} });
        return breakpointBooks.get(id);
    }

    const breakpointFileIsHere = path => path.startsWith(WORKSPACE_ROOT + '/');
    const breakpointTabOf = path => state.openTabs.find(tab => tab.path === path && tabTakesBreakpoints(tab)) || null;

    function breakpointTabDoc(tab) {
        if (tab.problem) return null;
        return isSourceTab(tab) ? tabDoc(tab) : (breakpointEditor(tab) || {}).doc || null;
    }

    function breakpointText(path) {
        const tab = breakpointTabOf(path);
        const doc = tab ? breakpointTabDoc(tab) : breakpointDiskDoc(path);
        if (doc) return { lines: doc.lines, textOf: line => doc.line(line).text };
        if (!tab || tab.problem || !isSourceTab(tab)) return null;
        const rows = String(tab.content).split('\n');
        return { lines: rows.length, textOf: line => rows[line - 1] };
    }

    function breakpointDiskDoc(path) {
        const file = breakpointBook().files.get(path);
        return file && file.fresh && file.doc || null;
    }

    // id -> line in the file as it was read, as far as the store has another one from an editor with a text of its own.
    function breakpointLinesOnDisk(path, items) {
        const doc = breakpointDiskDoc(path);
        const textOf = line => doc.line(line).text;
        if (!doc || items.every(({ line, text }) => line > doc.lines || !text || BREAKPOINTS.lineText(textOf(line)) === text)) return new Map();
        return new Map([...BREAKPOINTS.reanchor(items, { lines: doc.lines, textOf })].map(([id, { line }]) => [id, line]));
    }

    function breakpointDiskDocs() { return [...breakpointBook().files].filter(([path, { fresh, doc }]) => fresh && doc && !breakpointTabOf(path)).map(([path, { doc }]) => [path, doc]); }

    function breakpointFileState(path, item) {
        const tab = breakpointTabOf(path);
        const file = breakpointBook().files.get(path);
        const missing = tab ? (!!tab.conflict && tab.conflict.kind === 'deleted') || (!!tab.problem && tab.problem.kind === 'gone') : !!file && file.missing;
        const doc = tab ? breakpointTabDoc(tab) : breakpointDiskDoc(path);
        return { missing, beyond: !missing && !!doc && item.line > doc.lines };
    }

    /* ---- Reading ---- */

    function breakpointsAreReady(adapter) {
        const { files, muted } = debugStore();
        const paths = muted ? [] : unreadBreakpointFiles(Object.keys(files).filter(path => BREAKPOINT_FILES[adapter].test(path) && files[path].some(({ enabled }) => enabled)));
        if (!paths.length) return null;
        let timer = 0;
        const late = new Promise(resolve => { timer = setTimeout(resolve, BREAKPOINT_READ_MS); });
        return Promise.race([readBreakpointFiles(paths), late]).finally(() => clearTimeout(timer));
    }

    function lookForBreakpointFiles() {
        const paths = unreadBreakpointFiles(Object.keys(debugStore().files));
        if (paths.length) readBreakpointFiles(paths);
    }

    // The text of a library does not change, and one that is open is followed.
    function unreadBreakpointFiles(paths) {
        const { files } = breakpointBook();
        return paths.filter(path => breakpointFileIsHere(path) && !breakpointTabOf(path) && !(files.has(path) && files.get(path).fresh));
    }

    async function readBreakpointFiles(paths) {
        const target = state;
        const { reading } = breakpointBook();
        const here = sameWorkspace(target);
        const waiting = [...paths];
        const next = async () => {
            while (waiting.length && here()) {
                const path = waiting.shift();
                if (!reading.has(path)) reading.set(path, runWithInstance(target, () => readBreakpointFile(target, path)).finally(() => reading.delete(path)));
                await reading.get(path);
            }
        };
        await Promise.all(Array.from({ length: BREAKPOINT_READS }, next));
    }

    async function readBreakpointFile(target, path) {
        const { workspaceId } = target;
        const file = { doc: null, fresh: true, missing: false };
        const { files } = breakpointBook(workspaceId);
        const here = sameWorkspace(target);
        files.set(path, file); // What changes on the disk from now on makes it old again.
        const read = await readTabFile(target, path, true);
        if (!here() || !read || files.get(path) !== file) return;
        runWithInstance(target, () => {
            const cm = state.cmModule;
            file.missing = !!read.gone;
            if (read.file && typeof read.file.content === 'string' && cm) file.doc = cm.Text.of(DOC.splitDiskText(read.file.content).text.split('\n'));
            const before = JSON.stringify(debugStore().files[path]);
            if (file.doc && !breakpointTabOf(path)) findBreakpointsAgain(path, file.doc);
            if (file.missing && JSON.stringify(debugStore().files[path]) === before) tellDebugStore(id => id === workspaceId);
        });
    }

    function findBreakpointsAgain(path, doc) {
        changeDebugStore(store => {
            const places = BREAKPOINTS.reanchor(store.files[path] || [], { lines: doc.lines, textOf: line => doc.line(line).text });
            (store.files[path] || []).forEach(item => {
                const { line, found } = places.get(item.id);
                item.line = line;
                if (found && line <= doc.lines) item.text = BREAKPOINTS.lineText(doc.line(line).text);
            });
        });
    }

    /* ---- What happens to files ---- */

    on('editor-mount', ({ tab }) => { breakpointBook().files.delete(tab.path); });

    // An event for every window on the workspace, and all of them say the same.
    on('files-changed', ({ paths, gone }) => {
        const { workspaceId } = state;
        const book = breakpointBook();
        const inside = (path, folders) => folders.some(folder => FILE_MOVES.isWithin(path, folder));
        let isNews = false;
        book.files.forEach((file, path) => { if (!paths || inside(path, paths)) file.fresh = false; });
        if (!paths) return;
        Object.keys(debugStore().files).filter(path => inside(path, paths) && !breakpointTabOf(path)).forEach(path => {
            const missing = inside(path, gone);
            const file = book.files.get(path);
            if (!file && !missing) return;
            isNews = isNews || missing !== (!!file && file.missing);
            book.files.set(path, { doc: null, fresh: missing, missing });
        });
        const back = Object.keys(book.taken).filter(path => inside(path, paths) && !inside(path, gone));
        if (back.length) {
            const items = back.map(path => [path, book.taken[path]]);
            back.forEach(path => { delete book.taken[path]; });
            changeDebugStore(store => items.forEach(([path, own]) => { store.files[path] = store.files[path] || own; }));
        } else if (isNews) tellDebugStore(id => id === workspaceId);
    });

    function breakpointPathMoved(workspaceId, from, to = '') {
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, writeBreakpoints));
        const book = breakpointBook(workspaceId);
        const isInside = path => FILE_MOVES.isWithin(path, from);
        changeDebugStore(store => {
            if (to) {
                store.files = BREAKPOINTS.moveFiles(store.files, path => (isInside(path) ? FILE_MOVES.movedPath(path, from, to) : path));
                return;
            }
            const { files, taken } = BREAKPOINTS.takeFiles(store.files, isInside);
            store.files = files;
            Object.assign(book.taken, taken);
        }, workspaceId);
        [...book.files.keys()].filter(isInside).forEach(path => book.files.delete(path));
    }

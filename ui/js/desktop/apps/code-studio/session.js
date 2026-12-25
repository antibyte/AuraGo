    // What this browser remembers of Code Studio. Two kinds:
    //   for each workspace   the tabs, the split, the docks, the open folders and the files used last. The rules, also for
    //                        several windows of one workspace, are in session-model.js. The tabs are read in tab-restore.js.
    //   for all of them      the size of the code, what Run runs, the names of the projects, and the last arrangement of the
    //                        docks: a workspace that is opened for the first time starts with it.

    const SESSION_MODEL = window.CodeStudioSessionModel;
    const SESSION_REST_MS = 400; // Opening folders comes in bursts.
    // The names of files and projects in all of this are locked, see sealed-values.js.
    const sessionsOf = { browser: sealedSessions('browser'), page: sealedSessions('page') };
    const PROJECT_NAMES = ['runEntries', 'projectNames'];
    const projectValues = sealedValue('browser', 'aurago.codeStudio.projects', { late: (own, stored) => Object.fromEntries(PROJECT_NAMES.map(name => [name, { ...stored[name], ...own[name] }])) });

    /* ---- This tab of the browser ---- */

    // Two tabs of the browser can show the same workspace. Each keeps its own docks, tabs and folders while it lives. What was
    // written last by any of them is what a new one starts with.
    const WINDOWS_KEY = 'aurago.codeStudio.windows'; // The workspaces of the open windows, those in front last.
    let windowsOfLastTime = null;

    function pageStorage() {
        try { return window.sessionStorage; } catch (_) { return null; }
    }

    function readSession(id, place) { return SESSION_MODEL.read(sessionsOf.page, id, place) || SESSION_MODEL.read(sessionsOf.browser, id, place); }

    // An own copy that cannot be written any more goes: it would hide the newer shared one. Tells whether that one is kept.
    function writeSession(id, place, session) {
        const own = sessionsOf.page;
        if (!SESSION_MODEL.write(own, id, place, session)) SESSION_MODEL.forget(own, id);
        return SESSION_MODEL.write(sessionsOf.browser, id, place, session);
    }

    function forgetSessions(id) { Object.values(sessionsOf).forEach(storage => SESSION_MODEL.forget(storage, id)); }

    function lastWorkspace() { return WS_MODEL.knowsActive(pageStorage()) ? WS_MODEL.readActive(pageStorage()) : WS_MODEL.readActive(localStorage); }

    function rememberWorkspace(id) { [pageStorage(), localStorage].forEach(storage => WS_MODEL.writeActive(storage, id)); }

    // After a reload the desktop opens its windows again, those in front last. Each gets a workspace of last time. A window that
    // is opened for a file of the desktop shows this computer.
    function workspaceToStartWith() {
        if (!windowsOfLastTime) {
            try { windowsOfLastTime = JSON.parse(pageStorage().getItem(WINDOWS_KEY)); } catch (_) { /* no storage, or damaged */ }
            if (!Array.isArray(windowsOfLastTime)) windowsOfLastTime = [];
        }
        const known = windowsOfLastTime;
        if (!state.launchPaths.length) return known.length ? WS_MODEL.normalizeId(known.shift()) : lastWorkspace();
        if (known.includes(WS_MODEL.LOCAL_ID)) known.splice(known.indexOf(WS_MODEL.LOCAL_ID), 1);
        return WS_MODEL.LOCAL_ID;
    }

    function rememberWindows() {
        const depth = instance => Number((instance.root.closest('.vd-window') || instance.root).style.zIndex) || 0;
        const open = Array.from(instances.values()).filter(instance => instance.sessionWorkspace).sort((a, b) => depth(a) - depth(b));
        try { pageStorage().setItem(WINDOWS_KEY, JSON.stringify(open.map(instance => instance.sessionWorkspace))); } catch (_) { /* no storage, or full */ }
    }

    on('workspace', () => {
        if (Array.from(instances.values()).every(instance => instance.booted)) windowsOfLastTime = [];
        rememberWindows();
    });

    /* ---- Windows and their places ---- */

    // The windows of this page that show the workspace, or are on their way to it.
    function workspaceWindows(id = state.sessionWorkspace) {
        return Array.from(instances.values()).filter(instance => instance.sessionWorkspace === id);
    }

    function takeSessionPlace(id) {
        const taken = workspaceWindows(id).filter(instance => instance !== state).map(instance => instance.sessionPlace);
        state.sessionPlace = SESSION_MODEL.freePlace(taken);
        state.sessionWorkspace = id;
        state.sessionWritten = '';
    }

    // The windows behind this one move up, so that the places in use are always the first ones.
    function leaveSessionPlace() {
        const id = state.sessionWorkspace;
        let free = state.sessionPlace;
        state.sessionPlace = 0;
        if (!free) return;
        workspaceWindows(id).filter(instance => instance.sessionPlace > free).sort((a, b) => a.sessionPlace - b.sessionPlace).forEach(instance => {
            Object.values(sessionsOf).forEach(storage => SESSION_MODEL.swapPlaces(storage, id, free, instance.sessionPlace));
            [free, instance.sessionPlace] = [instance.sessionPlace, free];
        });
    }

    function storedSession() {
        return state.sessionPlace ? readSession(state.sessionWorkspace, state.sessionPlace) : null;
    }

    /* ---- Reading ---- */

    function studioWidth() { return parseFloat(getComputedStyle(state.root).width) || 0; }

    // The arrangement of the docks is known before anything is drawn, so that nothing moves while the workspace opens.
    function loadState() {
        const instance = state;
        const width = studioWidth();
        let saved = null;
        try {
            saved = LAYOUT_MODEL.readState(localStorage, width);
        } catch (err) {
            console.warn('Failed to load Code Studio state', err);
        }
        saved = saved || {};
        takeOldTabs(saved);
        takeSessionPlace(workspaceToStartWith());
        const session = storedSession();
        state.layout = LAYOUT_MODEL.sanitize((session && session.layout) || saved, width);
        state.layoutMode = LAYOUT_MODEL.mode(width);
        if (startsWithPage(session) && !state.launchPaths.length) state.layout = LAYOUT_MODEL.setScene(state.layout, 'start');
        takeRecentFiles(state, SESSION_MODEL.readRecent(sessionsOf.browser, state.sessionWorkspace));
        state.expandedDirs = new FolderSet(bind(scheduleSessionSave));
        // Only a size the user chose is stored; the standard follows the updates of the app.
        state.editorFontSize = saved.editorZoomExplicit === true ? clampEditorFontSize(saved.editorFontSize) : DEFAULT_EDITOR_FONT_SIZE;
        // Older builds kept them beside the docks.
        if (!projectValues.get() && PROJECT_NAMES.some(name => saved[name])) projectValues.set(Object.fromEntries(PROJECT_NAMES.map(name => [name, valuesByWorkspace(saved[name])])));
        takeProjectValues();
        state.testsOnSave = valuesByWorkspace(saved.testsOnSave);
        watchCodeText();
        state.fontSizeShown = state.editorFontSize;
        registerDisposer(() => runWithInstance(instance, () => {
            if (state.sessionTimer) saveState();
            leaveSessionPlace();
            setTimeout(rememberWindows); // Without this window.
        }));
    }

    // The start page has the window for itself when it had it last time, and in a new window of a known workspace. The first
    // visit shows everything there is.
    function startsWithPage(session) {
        return session ? !!session.start : !!readSession(state.sessionWorkspace);
    }

    function valuesByWorkspace(values) {
        return values && typeof values === 'object' && !Array.isArray(values) ? Object.assign({}, values) : {};
    }

    // What Run runs, and what the projects are called.
    function takeProjectValues() {
        const kept = projectValues.get() || {};
        PROJECT_NAMES.forEach(name => { state[name] = valuesByWorkspace(kept[name]); });
    }

    // Older builds kept the tabs of the container beside the arrangement of the docks.
    function takeOldTabs(saved) {
        if (!Array.isArray(saved.openTabs) || SESSION_MODEL.read(sessionsOf.browser, WS_MODEL.LOCAL_ID)) return;
        SESSION_MODEL.write(sessionsOf.browser, WS_MODEL.LOCAL_ID, 1, saved);
        SESSION_MODEL.changeRecent(sessionsOf.browser, WS_MODEL.LOCAL_ID, () => saved.recentFiles || []);
    }

    // The window shows this workspace now: its tabs, docks, folders and files used last. At the start loadState() has taken
    // the place and the docks already, and the user may have moved them since.
    function applyWorkspaceSession(id) {
        closeTabPicker();
        clearTimeout(state.sessionTimer);
        state.sessionTimer = 0;
        const arrives = state.sessionWorkspace !== id;
        if (arrives) {
            leaveSessionPlace();
            takeSessionPlace(id);
        }
        const session = storedSession();
        state.firstVisit = !readSession(id);
        state.tabNavigation = createTabNavigation();
        state.openTabs = (session ? session.openTabs : []).map(path => Object.assign(newUnreadTab(path), { pinned: session.pinnedTabs.includes(path) }));
        state.activeTabIndex = session ? session.activeTabIndex : -1;
        restoreBesideTabs(session);
        restoreDiffs(session && session.diffs); // Their places count the tabs beside a text.
        if (session && session.diffMode) state.diffMode = session.diffMode;
        state.foldersWait = session && session.folders && session.folders.length ? session.folders : null;
        takeRecentFiles(state, SESSION_MODEL.readRecent(sessionsOf.browser, id));
        restoreSplitPreference(session && session.split);
        restoreAuraConversation(session && session.conversation);
        if (!arrives) return;
        const layout = session && session.layout ? LAYOUT_MODEL.sanitize(session.layout, studioWidth()) : state.layout;
        changeLayout(LAYOUT_MODEL.setScene(layout, startsWithPage(session) ? 'start' : ''), { save: false });
    }

    /* ---- Writing ---- */

    // The docks can be moved while a workspace still opens. Its tabs are not complete then, so what is stored about the
    // workspace stays as it is until workspaceReady().
    function saveState() {
        if (!state || !state.layout) return;
        clearTimeout(state.sessionTimer);
        state.sessionTimer = 0;
        state.saveWaits = !state.booted;
        if (state.booted) {
            saveWorkspaceSession();
            saveProjectValues();
        }
        shareEditorFontSize();
        const payload = LAYOUT_MODEL.serialize(state.layout);
        if (state.editorFontSize !== DEFAULT_EDITOR_FONT_SIZE) Object.assign(payload, { editorFontSize: state.editorFontSize, editorZoomExplicit: true });
        // Another window may have changed what belongs to its own workspace.
        const { [state.workspaceId]: _before, ...others } = valuesByWorkspace((LAYOUT_MODEL.readState(localStorage, 0) || {}).testsOnSave);
        const testsOnSave = state.testsOnSave[state.workspaceId] ? { ...others, [state.workspaceId]: true } : others;
        if (Object.keys(testsOnSave).length) payload.testsOnSave = testsOnSave;
        try {
            localStorage.setItem(LAYOUT_MODEL.STATE_KEY, JSON.stringify(payload));
        } catch (_) {
            sayNothingIsKept();
        }
    }

    // Another window may have changed what belongs to its own workspace.
    function saveProjectValues() {
        const stored = projectValues.get() || {};
        const values = Object.fromEntries(PROJECT_NAMES.map(name => {
            const { [state.workspaceId]: _before, ...others } = valuesByWorkspace(stored[name]);
            const own = state[name][state.workspaceId];
            return [name, own ? { ...others, [state.workspaceId]: own } : others];
        }));
        const text = JSON.stringify(values);
        if (text !== JSON.stringify({ runEntries: stored.runEntries || {}, projectNames: stored.projectNames || {} })) projectValues.set(values);
    }

    // The storage of the browser is full or switched off. Said once, because every change would say it again.
    let nothingIsKept = false;
    function sayNothingIsKept() {
        if (nothingIsKept) return;
        nothingIsKept = true;
        showNotice({
            text: tr('codeStudio.layoutNotKept', 'This browser does not keep the arrangement of the window'),
            detail: tr('codeStudio.layoutNotKeptHint', 'Its storage is full or switched off. Your files are not affected.')
        });
    }

    // Writes only what changed in this window since its last write: another page of the desktop may show the workspace too.
    function saveWorkspaceSession() {
        if (!state.sessionPlace) return;
        const files = state.openTabs.filter(isSourceTab);
        const diffs = storedDiffs();
        const session = {
            ...besideSession(),
            openTabs: files.map(tab => tab.path), pinnedTabs: files.filter(tab => tab.pinned).map(tab => tab.path),
            activeTabIndex: files.length ? Math.max(0, files.indexOf(activeTab())) : -1, split: splitStatePayload(), diffs, diffMode: state.diffMode,
            conversation: state.aura.conversationId, layout: LAYOUT_MODEL.serialize(state.layout), start: !files.length && !diffs.length && state.layout.scene === 'start', folders: [...new Set([...state.expandedDirs, ...(state.foldersWait || [])])]
        };
        const written = JSON.stringify(session);
        if (written === state.sessionWritten) return;
        if (writeSession(state.sessionWorkspace, state.sessionPlace, session)) state.sessionWritten = written;
        else sayNothingIsKept();
    }

    function scheduleSessionSave() {
        if (!state.booted) {
            state.saveWaits = true;
            return;
        }
        clearTimeout(state.sessionTimer);
        state.sessionTimer = setTimeout(bind(saveState), SESSION_REST_MS);
    }

    /* ---- The open folders of the tree ---- */

    // A set that says when it changes.
    class FolderSet extends Set {
        constructor(changed) {
            super();
            this.changed = changed;
        }
        add(path) {
            if (this.has(path)) return this;
            super.add(path);
            this.changed();
            return this;
        }
        delete(path) {
            const known = super.delete(path);
            if (known) this.changed();
            return known;
        }
        clear() {
            if (!this.size) return;
            super.clear();
            this.changed();
        }
    }

    // Reads the folders that were open last time and draws the tree once. A folder that does not exist any more is
    // forgotten; one that cannot be read now stays remembered until the next try.
    async function restoreFolders() {
        const target = state;
        const wanted = target.foldersWait;
        if (!wanted) return;
        const ask = requestsOf(target);
        const queue = SESSION_MODEL.visibleFolders(wanted, WORKSPACE_ROOT);
        const read = new Map();
        let failed = false;
        const readNext = async () => {
            while (queue.length && ask.here()) {
                const path = queue.shift();
                try {
                    const answer = await ask(() => apiClient.files(path));
                    read.set(path, sortTreeEntries(answer.files));
                } catch (err) {
                    failed = failed || !['missing', 'gone', 'no-file'].includes(DOC.readErrorKind(err));
                }
            }
        };
        await Promise.all(Array.from({ length: 6 }, readNext));
        if (!ask.here() || target.foldersWait !== wanted) return;
        runWithInstance(target, () => {
            if (!failed) state.foldersWait = null;
            for (const path of SESSION_MODEL.visibleFolders(read.keys(), WORKSPACE_ROOT)) {
                state.treeCache[path] = read.get(path);
                state.expandedDirs.add(path);
            }
            renderTree();
        });
    }

    /* ---- The files used last: state.recentFiles are the paths, state.recentTimes their times, the newest first ---- */

    function takeRecentFiles(instance, list) {
        instance.recentFiles = list.map(entry => entry.path);
        instance.recentTimes = new Map(list.map(entry => [entry.path, entry.at]));
    }

    // They belong to the workspace: every window of it shows the change.
    function changeRecentFiles(change) {
        const list = SESSION_MODEL.changeRecent(sessionsOf.browser, state.sessionWorkspace, change);
        workspaceWindows().forEach(instance => runWithInstance(instance, () => {
            takeRecentFiles(state, list);
            refreshStartPage('recent');
        }));
    }

    function rememberRecentFile(path) {
        changeRecentFiles(list => SESSION_MODEL.withRecent(list, path, Date.now()));
    }

    // Without a new path the file, or the folder with everything in it, is gone.
    function renameRecentFiles(from, to) {
        changeRecentFiles(list => SESSION_MODEL.renameRecent(list, from, to));
    }

    on('file-save', ({ path }) => rememberRecentFile(path));
    // Working in a file counts as using it, also when its tab was there all the time.
    on('file-change', ({ tab }) => { if (isSourceTab(tab) && tab.modified && state.recentFiles[0] !== tab.path) rememberRecentFile(tab.path); });

    // A page that reloads does not wait for the pause.
    window.addEventListener('pagehide', () => {
        instances.forEach(instance => { if (instance.sessionTimer) runWithInstance(instance, saveState); });
        rememberWindows();
    });

    // Another page of the desktop used a file.
    on('sealed-values', () => {
        takeRecentFiles(state, SESSION_MODEL.readRecent(sessionsOf.browser, state.sessionWorkspace));
        refreshStartPage('recent');
    });

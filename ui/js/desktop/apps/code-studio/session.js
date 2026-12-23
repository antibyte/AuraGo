    // What this browser remembers of Code Studio: the arrangement of the docks (layout-model.js), the open files, the split
    // and the size of the code. Version 1 is read once and never written, so an older build finds its own state again.
    // The tabs of each workspace are stored separately, see workspaceSaveSession().
    const MAX_PERSISTED_PATHS = 20;

    function normalizePersistedPaths(values) {
        const unique = [];
        const seen = new Set();
        for (const item of Array.isArray(values) ? values : []) {
            const rawPath = typeof item === 'string' ? item : (item && item.path);
            const path = normalizeCodeStudioPath(rawPath);
            if (path === WORKSPACE_ROOT || seen.has(path)) continue;
            seen.add(path);
            unique.push(path);
            if (unique.length >= MAX_PERSISTED_PATHS) break;
        }
        return unique;
    }

    function loadState() {
        const width = parseFloat(getComputedStyle(state.root).width) || 0;
        let saved = null;
        try {
            saved = LAYOUT_MODEL.readState(localStorage, width);
        } catch (err) {
            console.warn('Failed to load Code Studio state', err);
        }
        state.layout = LAYOUT_MODEL.sanitize(saved, width);
        state.layoutMode = LAYOUT_MODEL.mode(width);
        if (!saved) return;
        // Only a size the user chose is stored; the standard follows the updates of the app.
        state.editorFontSize = saved.editorZoomExplicit === true ? clampEditorFontSize(saved.editorFontSize) : DEFAULT_EDITOR_FONT_SIZE;
        state.recentFiles = normalizePersistedPaths(saved.recentFiles);
        state.runEntries = saved.runEntries && typeof saved.runEntries === 'object' ? saved.runEntries : {};
        state.projectNames = saved.projectNames && typeof saved.projectNames === 'object' ? saved.projectNames : {};
        restoreSplitPreference(saved.split);
        state.openTabs = normalizePersistedPaths(saved.openTabs).map(path => ({
            path,
            content: '',
            modified: false,
            language: languageForPath(path),
            view: null
        }));
        const active = Number(saved.activeTabIndex);
        state.activeTabIndex = state.openTabs.length && Number.isInteger(active) ? Math.min(Math.max(active, 0), state.openTabs.length - 1) : -1;
    }

    // What is stored about the tabs of the local workspace, also when only version 1 is there.
    function storedTabs() {
        const saved = LAYOUT_MODEL.readState(localStorage, 0) || {};
        return {
            openTabs: Array.isArray(saved.openTabs) ? saved.openTabs : [],
            activeTabIndex: Number.isInteger(saved.activeTabIndex) ? saved.activeTabIndex : -1,
            recentFiles: Array.isArray(saved.recentFiles) ? saved.recentFiles : [],
            split: saved.split || null
        };
    }

    // The docks can be moved while a workspace still opens. Its list of tabs is not complete then, so what is stored about the
    // tabs stays as it is until workspaceReady().
    function saveState() {
        if (!state || !state.layout) return;
        const openPaths = normalizePersistedPaths(state.openTabs.filter(tab => !isVirtualTab(tab)));
        const recentPaths = normalizePersistedPaths(state.recentFiles);
        const pinnedTabs = state.openTabs.filter(tab => tab.pinned && isSourceTab(tab)).map(tab => tab.path);
        const activeIndex = openPaths.length ? Math.max(0, openPaths.indexOf(activeTab()?.path)) : -1;
        const split = splitStatePayload();
        state.saveWaits = !state.booted;
        if (state.booted) workspaceSaveSession({ openTabs: openPaths, pinnedTabs, activeTabIndex: activeIndex, recentFiles: recentPaths, split });
        // The tabs belong to the workspace. An SSH workspace must not replace the ones of the local workspace here.
        const payload = Object.assign(LAYOUT_MODEL.serialize(state.layout), !state.booted || workspaceIsRemote() ? storedTabs() : {
            openTabs: openPaths.map(path => ({ path })), activeTabIndex: activeIndex, recentFiles: recentPaths, split
        });
        if (state.editorFontSize !== DEFAULT_EDITOR_FONT_SIZE) Object.assign(payload, { editorFontSize: state.editorFontSize, editorZoomExplicit: true });
        if (Object.keys(state.runEntries).length) payload.runEntries = state.runEntries;
        if (Object.keys(state.projectNames).length) payload.projectNames = state.projectNames;
        try {
            localStorage.setItem(LAYOUT_MODEL.STATE_KEY, JSON.stringify(payload));
        } catch (err) {
            console.warn('Failed to save Code Studio state', err); // private mode, or the storage is full
        }
    }

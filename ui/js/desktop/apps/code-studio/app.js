    // What the desktop and the tests can call: window.CodeStudioApp. Every call names its window, without one the last
    // used window is meant. This is the last part of the bundle.

    // Functions by name for CodeStudioApp.command(name, args, windowId). The id of a registered command works as well.
    const STUDIO_FUNCTIONS = {
        closeAllTabs, closeTab, createNewFile, jumpToLine, navigateTabHistory, openConnectDialog, openGoToLine, openGoToSymbol, openPreview, openToSide,
        runCurrentFile, runEditorCommand, saveAllFiles, saveCurrentFile, showView, hideDock, toggleDock, applyLayout, splitEditor, switchWorkspace, toggleAgentPanel,
        toggleGitBlame, toggleGitPanel, toggleZenMode, resetPreview
    };

    function exposedCommand(name, args, windowId) {
        const list = Array.isArray(args) ? args : [];
        if (Object.hasOwn(STUDIO_FUNCTIONS, name)) return runOnWindow(windowId, () => STUDIO_FUNCTIONS[name](...list));
        return commandTable.has(name) ? runOnWindow(windowId, () => runCommand(name, ...list)) : undefined;
    }

    // Every file this window has seen: the current folder and the folders of the tree that were opened.
    function knownFiles() {
        const files = new Map();
        [state.files, ...Object.values(state.treeCache)].forEach(list => (list || []).forEach(entry => {
            if (entry && entry.type === 'file' && !files.has(entry.path)) files.set(entry.path, { path: entry.path, name: entry.name });
        }));
        return Array.from(files.values());
    }

    function documentSymbols() {
        const tab = activeTab();
        return isSourceTab(tab) && !tab.problem ? symbolsOfTab(tab) : [];
    }

    // From outside there is no window at hand: each call goes to the last used one.
    const onLastWindow = calls => Object.fromEntries(Object.entries(calls).map(([name, call]) => [name, (...args) => runOnWindow(null, () => call(...args))]));

    window.CodeStudioApp = {
        render,
        dispose,
        get state() { return currentInstance(); },
        instances,
        trapDialogFocus,
        api: onLastWindow(apiClient),
        editor: onLastWindow({
            startInlineEdit, showInlineDiff, setEditorMarks, editorMarks, registerGutterSign, registerLensProvider, refreshLenses, tabDoc, applyTabChanges, textChanges, undoTab, redoTab,
            registerDocSource, loadDocSource, highlightText, renderStaticLine, on
        }),
        isVirtualTab,
        command: exposedCommand,
        knownFiles: windowId => runOnWindow(windowId, knownFiles) || [],
        documentSymbols: windowId => runOnWindow(windowId, documentSymbols) || [],
        loadState: windowId => runOnWindow(windowId, loadState),
        saveState: windowId => runOnWindow(windowId, saveState),
        refreshFiles: (path, windowId) => runOnWindow(windowId, () => refreshFiles(path || state.currentPath)),
        showsThisComputer,
        passOnToThisComputer,
        openFile: (path, persist, windowId) => runOnWindow(windowId, () => openWhenReady(path, persist, openFile)),
        openPath: (path, persist, windowId) => runOnWindow(windowId, () => openWhenReady(path, persist, openPath)),
        openFileFromDialog: windowId => runOnWindow(windowId, openFileFromDialog),
        saveCurrentFile: windowId => runOnWindow(windowId, saveCurrentFile),
        uploadFile: windowId => runOnWindow(windowId, uploadFile),
        downloadFile: (file, windowId) => runOnWindow(windowId, () => downloadFile(file)),
        parseDiagnostics: (output, source, windowId) => runOnWindow(windowId, () => parseDiagnosticOutput(output, source)) || []
    };
    window.CodeStudio = window.CodeStudioApp;
})();

    // Editor settings. One settings object lives in localStorage and is shared by every Code
    // Studio window of the page. The defaults are the editor's behaviour before the settings existed: 4 spaces, word
    // wrap on, everything else off. Every CodeMirror view keeps the indentation, tab size and word wrap extensions in
    // a compartment of its own (view.csSettings), so a change reaches the open editors live.
    const EDITOR_SETTINGS_KEY = 'aurago.codeStudio.settings.v1';
    const EDITOR_TAB_SIZES = [2, 4, 8];
    const AUTO_SAVE_DELAY_MS = 1000;
    let editorSettingsCache = null;

    function normalizeEditorSettings(raw) {
        const value = raw && typeof raw === 'object' ? raw : {};
        const tabSize = Number(value.tabSize);
        return {
            tabSize: EDITOR_TAB_SIZES.includes(tabSize) ? tabSize : 4,
            insertSpaces: value.insertSpaces !== false,
            wordWrap: value.wordWrap !== false,
            autoSave: value.autoSave === 'afterDelay' ? 'afterDelay' : 'off',
            trimTrailingWhitespace: value.trimTrailingWhitespace === true,
            insertFinalNewline: value.insertFinalNewline === true,
            formatOnSave: value.formatOnSave === true,
            // Code intelligence through the language servers; on unless switched off.
            codeIntelligence: value.codeIntelligence !== false,
            ...normalizeAppearanceSettings(value)
        };
    }

    function editorSettings() {
        if (!editorSettingsCache) {
            let stored = null;
            try {
                stored = JSON.parse(localStorage.getItem(EDITOR_SETTINGS_KEY) || 'null');
            } catch (_) {
                stored = null;
            }
            editorSettingsCache = normalizeEditorSettings(stored);
        }
        return editorSettingsCache;
    }

    function updateEditorSettings(patch) {
        editorSettingsCache = normalizeEditorSettings(Object.assign({}, editorSettings(), patch || {}));
        try {
            localStorage.setItem(EDITOR_SETTINGS_KEY, JSON.stringify(editorSettingsCache));
        } catch (_) {}
        applyEditorSettingsToOpenEditors();
        emitToAll('settings', { source: 'editor', settings: editorSettingsCache });
        return editorSettingsCache;
    }

    // The extensions behind view.csSettings: indent unit, tab size and word wrap.
    function editorSettingsExtensions(cm) {
        const settings = editorSettings();
        const extensions = [];
        if (cm.indentUnit) extensions.push(cm.indentUnit.of(settings.insertSpaces ? ' '.repeat(settings.tabSize) : '\t'));
        if (cm.EditorState.tabSize) extensions.push(cm.EditorState.tabSize.of(settings.tabSize));
        if (settings.wordWrap && cm.EditorView.lineWrapping) extensions.push(cm.EditorView.lineWrapping);
        return extensions;
    }

    // Reconfigures the settings compartment of every mounted editor in every Code Studio window.
    function applyEditorSettingsToOpenEditors() {
        instances.forEach(instance => runWithInstance(instance, () => {
            const cm = state.cmModule;
            if (cm) {
                state.openTabs.forEach(tab => (tab.views || []).forEach(view => {
                    if (!view || !view.csSettings) return;
                    try { view.dispatch({ effects: view.csSettings.reconfigure(editorSettingsExtensions(cm)) }); } catch (_) {}
                }));
            }
            lspApplyAvailability(); // The "Code intelligence (LSP)" switch
            if (studioRoot()) renderStatus();
        }));
    }

    // The font size of the dialog is the existing zoom state of the window.
    function setEditorFontSize(size) {
        const next = clampEditorFontSize(size);
        if (next === state.editorFontSize) return;
        state.editorFontSize = next;
        applyEditorZoom();
        saveState();
        renderWindowMenus();
        renderStatus();
    }

    // Auto save writes a dirty file tab after a 1 s pause. Read-only windows and virtual tabs (Git diff) never save,
    // and auto save writes the buffer as it is: the save actions run on explicit saves only.
    function scheduleAutoSave(tab) {
        const instance = state;
        if (!instance || !isSourceTab(tab) || !tab.modified || editorSettings().autoSave !== 'afterDelay' || !canWrite(instance)) return;
        if (tab.autoSaveTimer) clearTimeout(tab.autoSaveTimer);
        tab.autoSaveTimer = setTimeout(bindInstance(instance, () => {
            tab.autoSaveTimer = null;
            if (!tab.modified || !state.openTabs.includes(tab) || editorSettings().autoSave !== 'afterDelay') return;
            saveTab(state, tab);
        }), AUTO_SAVE_DELAY_MS);
    }

    // The values of the settings; the tab that shows them is in settings-view.js. One object lives in localStorage and is
    // shared by every Code Studio window of this browser. The defaults are the editor's behaviour before the settings
    // existed: 4 spaces, word wrap on, everything else off. Every CodeMirror view keeps the indentation, tab size and word
    // wrap extensions in a compartment of its own (view.csSettings), so a change reaches the open editors live. The size of
    // the code is the zoom of the editor and is kept in state.editorFontSize, see session.js.
    const EDITOR_SETTINGS_KEY = 'aurago.codeStudio.settings.v1';
    const EDITOR_TAB_SIZES = [2, 4, 8];
    const AUTO_SAVE_DELAY_MS = 1000;
    const EDITOR_LINE_HEIGHTS = [1.35, 1.55, 1.75, 2]; // 1.55 is --cs-code-line in code-studio-base.css
    // The fonts for the code: without a stack the one of the style sheet, the others come from code-studio-settings.css and
    // from the computer of the user.
    const EDITOR_FONTS = [
        { id: 'geist', label: () => 'Geist Mono', stack: '' },
        { id: 'jetbrains', label: () => 'JetBrains Mono', stack: "'Code Studio JetBrains Mono', 'Geist Mono', monospace" },
        { id: 'system', label: () => tr('codeStudio.fontSystem', 'System'), stack: "ui-monospace, 'Cascadia Code', 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace" }
    ];
    let editorSettingsCache = null;

    function normalizeEditorSettings(raw) {
        const value = raw && typeof raw === 'object' ? raw : {};
        const tabSize = Number(value.tabSize);
        return {
            tabSize: EDITOR_TAB_SIZES.includes(tabSize) ? tabSize : 4,
            insertSpaces: value.insertSpaces !== false,
            wordWrap: value.wordWrap !== false,
            autoSave: value.autoSave === 'afterDelay' ? 'afterDelay' : 'off',
            drafts: value.drafts !== false,
            trimTrailingWhitespace: value.trimTrailingWhitespace === true,
            insertFinalNewline: value.insertFinalNewline === true,
            formatOnSave: value.formatOnSave === true,
            taskTags: window.CodeStudioTodoModel.readTags(value.taskTags).text,
            // Code intelligence through the language servers; on unless switched off.
            codeIntelligence: value.codeIntelligence !== false,
            ...normalizeLanguageHints(value),
            debugValues: value.debugValues !== false,
            // Git in the editor: the bar beside changed lines, and who wrote the line of the caret.
            changeMarks: value.changeMarks !== false,
            blameLine: value.blameLine !== false,
            // Comparisons: how a new window begins, and what is left out.
            diffMode: value.diffMode === 'unified' ? 'unified' : 'split',
            diffFold: value.diffFold !== false,
            diffBlank: value.diffBlank === true,
            codeFont: EDITOR_FONTS.some(font => font.id === value.codeFont) ? value.codeFont : EDITOR_FONTS[0].id,
            // The history of Git: the lines of the branches, and what a click on a commit opens.
            gitGraph: value.gitGraph !== false,
            gitCommitOpen: value.gitCommitOpen === 'tab' ? 'tab' : 'details',
            lineHeight: EDITOR_LINE_HEIGHTS.includes(Number(value.lineHeight)) ? Number(value.lineHeight) : 1.55,
            ...normalizeEditorFeatures(value),
            ...normalizeViewerSettings(value),
            ...normalizeAppearanceSettings(value),
            ...normalizeAISettings(value)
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
        showEditorSettings();
        return editorSettingsCache;
    }

    function showEditorSettings() {
        restoreAppearance();
        applyCodeText();
        applyEditorSettingsToOpenEditors();
        emitToAll('settings', { source: 'editor', settings: editorSettings() });
    }

    // Another page of the desktop changed them.
    window.addEventListener('storage', event => {
        if (event.key !== EDITOR_SETTINGS_KEY || event.storageArea !== localStorage) return;
        editorSettingsCache = null;
        if (instances.size) showEditorSettings();
    });

    /* ---- Font and line height of the code ---- */

    // Written on the body, because the lists of suggestions and the peek views lie outside of the window.
    function applyCodeText() {
        const { codeFont, lineHeight } = editorSettings();
        const { stack } = EDITOR_FONTS.find(font => font.id === codeFont);
        const { style } = document.body;
        const before = [style.getPropertyValue('--cs-code-font'), style.getPropertyValue('--cs-code-line')].join('|');
        const line = lineHeight === 1.55 ? '' : String(lineHeight);
        if (before === [stack, line].join('|')) return;
        setBodyVariable('--cs-code-font', stack);
        setBodyVariable('--cs-code-line', line);
        const measure = () => instances.forEach(instance => runWithInstance(instance, measureVisibleEditors));
        requestAnimationFrame(measure);
        // The file of a font arrives later, and its letters have another width.
        if (stack && document.fonts && document.fonts.load) document.fonts.load('13px ' + stack.split(',')[0]).then(measure, () => {});
    }

    function setBodyVariable(name, value) {
        if (value) document.body.style.setProperty(name, value);
        else document.body.style.removeProperty(name);
    }

    // For every new window, see loadState(). The last one takes the variables away again.
    function watchCodeText() {
        applyCodeText();
        registerDisposer(() => {
            if (instances.size > 1) return;
            setBodyVariable('--cs-code-font', '');
            setBodyVariable('--cs-code-line', '');
        });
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

    // The size of the code is the zoom of the editor.
    function setEditorFontSize(size) {
        const next = clampEditorFontSize(size);
        if (next === state.editorFontSize) return;
        state.editorFontSize = next;
        applyEditorZoom();
        saveState();
        renderWindowMenus();
        renderStatus();
    }

    // For saveState(), which follows every change of the zoom: the size is the same in every window.
    function shareEditorFontSize() {
        const size = state.editorFontSize;
        instances.forEach(instance => {
            if (instance.editorFontSize === size && instance.fontSizeShown === size) return;
            instance.editorFontSize = instance.fontSizeShown = size;
            runWithInstance(instance, () => {
                applyEditorZoom();
                refreshSettingsPage();
                renderWindowMenus();
            });
        });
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

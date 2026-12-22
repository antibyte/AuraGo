    function renderEditor() {
        const editor = shellPart('[data-editor]');
        if (!editor) return;
        const tab = activeTab();
        pruneClosedSplitPane(); // IDE package 1A: a closed secondary tab ends the split
        state.openTabs.forEach(openTab => destroyTabView(openTab));
        editor.classList.remove('code-studio-split', 'split-right', 'split-down');
        editor.style.gridTemplateColumns = '';
        editor.style.gridTemplateRows = '';
        if (!tab) {
            editor.innerHTML = `<div class="cs-editor-empty">
                <div class="cs-empty-icon">{ }</div>
                <div class="cs-empty-title">${esc(tr('codeStudio.welcome', 'Welcome to Code Studio'))}</div>
                <div class="cs-empty-hint">${esc(tr('codeStudio.welcomeHint', 'Open a file from the sidebar or press Ctrl+Shift+P to open the Command Palette'))}</div>
                <div class="cs-empty-keys">
                    <span><kbd>Ctrl+P</kbd> ${esc(tr('codeStudio.quickOpen', 'Quick open'))}</span>
                    <span><kbd>Ctrl+N</kbd> ${esc(tr('codeStudio.newFile', 'New File'))}</span>
                    <span><kbd>?</kbd> ${esc(tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'))}</span>
                </div>
            </div>`;
            editor.oncontextmenu = null;
            editor.onwheel = null;
            highlightActiveTreeRow();
            return;
        }
        editor.innerHTML = '';
        if (isVirtualTab(tab)) {
            if (tab.kind === 'commit') renderGitCommitTab(editor, tab);
            else renderGitDiffTab(editor, tab);
            editor.oncontextmenu = null;
            editor.onwheel = null;
            return;
        }
        if (state.splitMode) {
            renderSplitPanes(editor, tab);
        } else {
            tab.view = createEditorView(editor, tab, null);
            tab.views = [tab.view];
        }
        editor.oncontextmenu = bind(event => {
            event.preventDefault();
            showCodeActionMenu(event.clientX, event.clientY);
        });
        editor.onwheel = bind(event => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            adjustEditorZoom(event.deltaY < 0 ? 1 : -1);
        });
        highlightActiveTreeRow();
    }

    function createEditorView(container, tab, link) {
        const index = link ? link.views.length : 0;
        const snapshot = tab[index ? 'secondaryEditorSnapshot' : 'editorSnapshot'];
        const view = state.editorType === 'codemirror'
            ? createCodeMirrorEditor(container, tab, link, index, snapshot)
            : createTextareaEditor(container, tab, link, snapshot);
        if (link) link.views.push(view);
        if (snapshot) {
            if (view.textarea && snapshot.selection) view.textarea.setSelectionRange(...snapshot.selection);
            const scroll = view.scrollDOM || view.textarea;
            if (scroll) {
                const restoreScroll = () => { scroll.scrollTop = snapshot.top; scroll.scrollLeft = snapshot.left; };
                if (view.requestMeasure) view.requestMeasure({ read: () => null, write: restoreScroll });
                else restoreScroll();
            }
        }
        return view;
    }

    function focusedEditorView(tab) {
        return tab && (tab.focusedView || tab.view);
    }

    // IDE package 1A: a tab that holds a workspace file. Virtual tabs (Git diff, later the commit view) carry a kind;
    // file tabs never do.
    function isSourceTab(tab) {
        return !!tab && !tab.kind;
    }

    function usesLightEditorTheme() {
        const body = document.body;
        if (!body) return false;
        if (body.dataset.scheme) return body.dataset.scheme === 'light';
        if (body.dataset.theme === 'fruity') return body.dataset.fruityMode !== 'dark'; // harnesses that set data-theme directly
        return body.dataset.theme === 'light';
    }

    function codeMirrorHighlightExtensions(cm) {
        if (usesLightEditorTheme()) {
            return cm.syntaxHighlighting && cm.defaultHighlightStyle
                ? [cm.syntaxHighlighting(cm.defaultHighlightStyle)]
                : [];
        }
        return cm.oneDark ? [cm.oneDark] : [];
    }

    // Syntax palette plus dark flag: the only editor extensions that depend on the colour scheme. Each view
    // keeps them in a compartment of its own so a theme switch can swap them on an open editor.
    function codeMirrorSchemeExtensions(cm) {
        const highlight = codeMirrorHighlightExtensions(cm);
        return usesLightEditorTheme() || !cm.EditorView.darkTheme ? highlight : [...highlight, cm.EditorView.darkTheme.of(true)];
    }

    // One observer per Code Studio window re-themes its open CodeMirror views when the theme or scheme changes.
    function watchEditorScheme() {
        if (state.schemeObserver || typeof MutationObserver !== 'function' || !document.body) return;
        const instance = state;
        const observer = new MutationObserver(bindInstance(instance, () => {
            const cm = state.cmModule;
            const light = usesLightEditorTheme();
            if (!cm) return;
            state.openTabs.forEach(tab => (tab.views || []).forEach(view => {
                if (!view || !view.csScheme || view.csLight === light) return;
                view.csLight = light;
                try { view.dispatch({ effects: view.csScheme.reconfigure(codeMirrorSchemeExtensions(cm)) }); } catch (_) {}
            }));
        }));
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-fruity-mode', 'data-scheme'] });
        state.schemeObserver = observer;
        instance.disposers.push(() => observer.disconnect());
    }

    function syncLinkedView(link, update) {
        if (!link || !update.docChanged || link.syncing) return;
        const other = (link.views || []).find(view => view && view !== update.view);
        if (!other || !other.state) return;
        link.syncing = true;
        try {
            update.transactions.forEach(transaction => {
                if (transaction.docChanged) other.dispatch({ changes: transaction.changes });
            });
        } finally {
            link.syncing = false;
        }
    }

    function createCodeMirrorEditor(container, tab, link, index, snapshot) {
        const cm = state.cmModule;
        if (!cm || !cm.EditorState || !cm.EditorView) return createTextareaEditor(container, tab, link);
        const light = usesLightEditorTheme();
        // IDE package 1A: indentation, tab size and word wrap follow the editor settings live (view.csSettings).
        const settingsCompartment = new cm.Compartment();
        const scheme = new cm.Compartment();
        const policy = new cm.Compartment();
        // Blame gutter of git-history.js, switched per view without rebuilding the editor.
        const blame = new cm.Compartment();
        // IDE package 2b: the LSP extensions of lsp.js (view.csLsp). The settings switch, the read-only policy and the
        // session state swap them on the open editor.
        const lspCompartment = new cm.Compartment();
        const lspInitial = lspEditorExtensions(cm, tab);
        const extensions = [
            blame.of(gitBlameExtensions(cm, tab)),
            cm.lineNumbers && cm.lineNumbers(),
            cm.highlightActiveLineGutter && cm.highlightActiveLineGutter(),
            cm.highlightSpecialChars && cm.highlightSpecialChars(),
            cm.drawSelection && cm.drawSelection(),
            cm.dropCursor && cm.dropCursor(),
            cm.highlightActiveLine && cm.highlightActiveLine(),
            cm.EditorState.allowMultipleSelections && cm.EditorState.allowMultipleSelections.of(true),
            settingsCompartment.of(editorSettingsExtensions(cm)),
            scheme.of(codeMirrorSchemeExtensions(cm)),
            policy.of(editorPolicyExtensions(cm)),
            cm.closeBrackets && cm.closeBrackets(),
            cm.autocompletion && cm.autocompletion(),
            cm.linter && cm.linter(),
            cm.lintGutter && cm.lintGutter(),
            cm.rectangularSelection && cm.rectangularSelection(),
            cm.crosshairCursor && cm.crosshairCursor(),
            cm.highlightSelectionMatches && cm.highlightSelectionMatches(),
            // IDE package 1A: code folding with a fold gutter, bracket matching and indentation on input.
            cm.codeFolding && cm.codeFolding(),
            cm.foldGutter && cm.foldGutter(),
            cm.bracketMatching && cm.bracketMatching(),
            cm.indentOnInput && cm.indentOnInput(),
            languageExtension(cm, tab.language),
            lspCompartment.of(lspInitial),
            cm.keymap && cm.keymap.of([
                cm.indentWithTab,
                ...(cm.closeBracketsKeymap || []),
                ...(cm.defaultKeymap || []),
                // IDE package 1A: Ctrl+Shift+[ folds, Ctrl+Shift+] unfolds.
                ...(cm.foldKeymap || []),
                // The studio ships its own find widget, so CodeMirror's search panel is skipped.
                // Ctrl+G belongs to the studio's Go to Line, so CodeMirror's find-next binding is skipped too.
                ...(cm.searchKeymap || []).filter(binding => binding.key !== 'Mod-f' && binding.key !== 'Mod-g'),
                ...(cm.historyKeymap || []).map(binding => index ? { ...binding,
                    run: () => binding.run(tab.view),
                    shift: binding.shift ? () => binding.shift(tab.view) : undefined
                } : binding),
                ...(cm.completionKeymap || []),
                // The studio owns the problems panel and the problem navigation, so the
                // lint panel shortcut and F8 of CodeMirror are not bound.
                ...(cm.lintKeymap || []).filter(binding => binding.key !== 'Mod-Shift-m' && binding.key !== 'F8'),
                // Ctrl+F and Ctrl+H are handled by the studio shortcut handler, so no
                // second binding may run them a second time.
                { key: 'Ctrl-s', run: bind(() => { saveCurrentFile(); return true; }) },
                { key: 'F5', run: bind(() => { runCurrentFile(); return true; }) }
            ].filter(Boolean)),
            cm.EditorView.domEventHandlers({ focus: (_event, view) => { tab.focusedView = view; } }),
            cm.EditorView.theme({
                '&': {
                    fontSize: 'var(--cs-editor-font-size, 11px)',
                    fontFamily: 'var(--cs-mono-font)',
                    backgroundColor: 'var(--cs-panel-soft)',
                    color: 'var(--cs-text)'
                },
                '.cm-scroller': {
                    fontFamily: 'var(--cs-mono-font)'
                },
                '.cm-gutters': {
                    background: 'var(--cs-panel)',
                    color: 'var(--cs-muted)',
                    borderRight: '1px solid var(--cs-border-subtle)'
                },
                '.cm-activeLineGutter': {
                    background: 'var(--cs-accent-soft)'
                },
                '.cm-activeLine': {
                    background: 'var(--cs-accent-faint)'
                },
                '.cm-matchingBracket': {
                    background: 'var(--cs-accent-soft)',
                    outline: '1px solid var(--cs-accent-glow)'
                },
                '.cm-selectionBackground': {
                    background: 'var(--cs-selection) !important'
                },
                '&.cm-focused .cm-selectionBackground': {
                    background: 'var(--cs-selection-strong) !important'
                },
                '.cm-cursor': {
                    borderLeftColor: 'var(--cs-accent)',
                    borderLeftWidth: '2px'
                },
                '.cm-indentGuide': {
                    borderLeft: '1px solid var(--cs-border-subtle)'
                }
            }),
            link ? cm.EditorView.updateListener.of(bind(update => syncLinkedView(link, update))) : null,
            cm.EditorView.updateListener.of(bind(update => {
                if (update.selectionSet && !update.docChanged) {
                    renderStatus();
                    return;
                }
                if (!update.docChanged) return;
                if (!index) mapTabLocations(tab, update.changes);
                updateTabContent(tab, update.state.doc.toString());
                scheduleAutoSave(tab);
                renderTabs();
                renderStatus();
            }))
        ].filter(Boolean);
        const compartmentKey = index ? 'secondaryEditorConfig' : 'editorConfig';
        const compartment = tab[compartmentKey] || (tab[compartmentKey] = new cm.Compartment());
        const editorState = snapshot && snapshot.state || cm.EditorState.create({
            doc: tab.content, extensions: [index ? [] : cm.history(), compartment.of([])]
        });
        const view = new cm.EditorView({
            state: editorState.update({ effects: compartment.reconfigure(extensions) }).state,
            parent: container
        });
        view.csSettings = settingsCompartment;
        view.csScheme = scheme;
        view.csPolicy = policy;
        view.csBlame = blame;
        view.csLsp = lspCompartment;
        view.csLspActive = lspInitial.length > 0;
        view.csLight = light;
        watchEditorScheme();
        return view;
    }

    function editorPolicyExtensions(cm) {
        return [cm.EditorState.readOnly.of(!canWrite()), cm.EditorView.editable.of(canWrite())];
    }

    // The textarea fallback highlights with highlight.js, which knows JavaScript and
    // TypeScript but not the JSX and TSX dialects as separate names.
    const HLJS_LANGUAGES = { jsx: 'javascript', tsx: 'typescript' };

    function highlightLanguage(language) {
        return HLJS_LANGUAGES[language] || language;
    }

    function createTextareaEditor(container, tab, link) {
        const wrapper = document.createElement('div');
        wrapper.className = 'cs-textarea-wrap';
        const textarea = document.createElement('textarea');
        textarea.className = 'code-studio-textarea';
        textarea.value = tab.content;
        textarea.spellcheck = false;
        textarea.readOnly = !canWrite();
        const preview = document.createElement('pre');
        preview.className = 'code-studio-preview hljs';
        wrapper.appendChild(textarea);
        wrapper.appendChild(preview);
        container.appendChild(wrapper);
        let highlightTimer = null;
        const view = { textarea, destroy: () => clearTimeout(highlightTimer), getValue: () => textarea.value, setValue: value => { textarea.value = value; updatePreview(); } };
        textarea.addEventListener('focus', () => { tab.focusedView = view; });
        const updatePreview = bind(() => {
            updateTabContent(tab, textarea.value);
            scheduleAutoSave(tab);
            clearTimeout(highlightTimer);
            highlightTimer = setTimeout(() => {
                if (!wrapper.isConnected) return;
                preview.textContent = textarea.value;
                if (window.hljs && tab.language) {
                    try {
                        preview.innerHTML = window.hljs.highlight(textarea.value, { language: highlightLanguage(tab.language), ignoreIllegals: true }).value;
                    } catch (_) {}
                }
            }, 100);
            if (link && !link.syncing) {
                link.syncing = true;
                try {
                    (link.views || []).forEach(other => {
                        if (other && other !== view && other.textarea && other.textarea.value !== textarea.value) other.setValue(textarea.value);
                    });
                } finally {
                    link.syncing = false;
                }
            }
            renderTabs();
            renderStatus();
        });
        textarea.addEventListener('input', updatePreview);
        textarea.addEventListener('keyup', bind(() => renderStatus()));
        textarea.addEventListener('click', bind(() => renderStatus()));
        textarea.addEventListener('keydown', bind(event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                saveCurrentFile();
            }
            if (event.key === 'Tab' && canWrite()) {
                event.preventDefault();
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                textarea.value = textarea.value.slice(0, start) + '    ' + textarea.value.slice(end);
                textarea.selectionStart = textarea.selectionEnd = start + 4;
                updatePreview();
            }
        }));
        updatePreview();
        return view;
    }

    function updateTabContent(tab, content) {
        if (tab.content !== content) {
            tab.revision = (tab.revision || 0) + 1;
            tab.content = content;
            tab.modified = true;
            // Blame line numbers belong to the saved file; hide the gutter until the post-save refresh.
            if (tab.blameOn && tab.blameLines) {
                tab.blameLines = null;
                tab.blameRequest = null;
                applyGitBlame(tab);
            }
            if (!tab.secondaryView) tab.secondaryEditorSnapshot = null;
            updateSuggestionStatus();
            scheduleDocumentCheck();
        }
    }

    // IDE package 1A: CodeMirror commands the palette and the shortcut sheet offer (folding, multi-cursor, lines).
    const EDITOR_COMMANDS = ['foldCode', 'unfoldCode', 'selectNextOccurrence', 'moveLineUp', 'moveLineDown', 'copyLineUp', 'copyLineDown', 'toggleComment', 'deleteLine'];

    function runEditorCommand(name) {
        const tab = activeTab();
        const view = focusedEditorView(tab);
        const cm = state.cmModule;
        if (!isSourceTab(tab) || !view || !view.state || !cm || !EDITOR_COMMANDS.includes(name) || typeof cm[name] !== 'function') return false;
        view.focus();
        return cm[name](view);
    }

    function destroyTabView(tab, discard = false) {
        if (!tab) return;
        [tab.view, tab.secondaryView].forEach((view, index) => {
            if (view && !discard) {
                const scroll = view.scrollDOM || view.textarea;
                tab[index ? 'secondaryEditorSnapshot' : 'editorSnapshot'] = {
                    state: view.state,
                    selection: view.textarea ? [view.textarea.selectionStart, view.textarea.selectionEnd] : null,
                    top: scroll && scroll.scrollTop || 0, left: scroll && scroll.scrollLeft || 0
                };
            }
            if (view && typeof view.destroy === 'function') {
                try { view.destroy(); } catch (_) {}
            }
        });
        if (discard) tab.editorSnapshot = tab.secondaryEditorSnapshot = null;
        if (tab.viewLink) tab.viewLink.views = [];
        tab.view = null;
        tab.secondaryView = null;
        tab.focusedView = null;
        tab.views = [];
    }

    function applyEditorZoom() {
        const root = studioRoot();
        if (!root) return;
        root.style.setProperty('--cs-editor-font-size', clampEditorFontSize(state.editorFontSize) + 'px');
        const target = state;
        const refresh = () => {
            if (isLiveInstance(target)) runWithInstance(target, refreshActiveEditorZoomLayout);
        };
        if (typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(refresh);
        } else {
            refresh();
        }
    }

    function refreshActiveEditorZoomLayout() {
        // IDE package 1A: both split panes can show different tabs, so every mounted editor is measured.
        measureVisibleEditors();
    }

    function adjustEditorZoom(delta) {
        const nextSize = clampEditorFontSize(state.editorFontSize + delta);
        if (nextSize === state.editorFontSize) return;
        state.editorFontSize = nextSize;
        applyEditorZoom();
        saveState();
        renderWindowMenus();
        renderStatus();
    }

    function resetEditorZoom() {
        if (state.editorFontSize === DEFAULT_EDITOR_FONT_SIZE) return;
        state.editorFontSize = DEFAULT_EDITOR_FONT_SIZE;
        applyEditorZoom();
        saveState();
        renderWindowMenus();
        renderStatus();
    }

    function codeStudioCursor() {
        const tab = activeTab();
        const view = focusedEditorView(tab);
        if (!view) return { line: 0, column: 0 };
        if (view.state && view.state.doc) {
            const head = view.state.selection.main.head;
            const line = view.state.doc.lineAt(head);
            return { line: line.number, column: head - line.from + 1 };
        }
        if (view.textarea) {
            const value = view.textarea.value.slice(0, view.textarea.selectionStart || 0);
            const lines = value.split('\n');
            return { line: lines.length, column: lines[lines.length - 1].length + 1 };
        }
        return { line: 0, column: 0 };
    }

    function codeStudioSelection() {
        const tab = activeTab();
        const view = focusedEditorView(tab);
        if (!view) return { text: '' };
        if (view.state && view.state.doc) {
            const range = view.state.selection.main;
            if (range.empty) return { text: '' };
            return { text: view.state.doc.sliceString(range.from, range.to), from: range.from, to: range.to };
        }
        if (view.textarea) {
            const start = view.textarea.selectionStart || 0;
            const end = view.textarea.selectionEnd || 0;
            return { text: start === end ? '' : view.textarea.value.slice(start, end), from: start, to: end };
        }
        return { text: '' };
    }

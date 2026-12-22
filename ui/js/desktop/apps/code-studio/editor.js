    function renderEditor() {
        const editor = shellPart('[data-editor]');
        if (!editor) return;
        const tab = activeTab();
        pruneClosedSplitPane(); // IDE package 1A: a closed secondary tab ends the split
        state.openTabs.forEach(openTab => destroyTabView(openTab));
        editor.classList.remove('code-studio-split', 'split-right', 'split-down');
        editor.style.gridTemplateColumns = '';
        editor.style.gridTemplateRows = '';
        editor.replaceChildren();
        editor.oncontextmenu = null;
        editor.onwheel = null;
        if (!tab) {
            renderEmptyEditor(editor);
            highlightActiveTreeRow();
            return;
        }
        if (state.splitMode) {
            renderSplitPanes(editor, tab);
        } else {
            mountTabEditor(editor, tab);
        }
        editor.oncontextmenu = bind(event => {
            if (event.target.closest('.cs-kind') || !isSourceTab(activeTab())) return; // Such an editor brings its own menu.
            event.preventDefault();
            showCodeActionMenu(event);
        });
        editor.onwheel = bind(event => {
            if (!(event.ctrlKey || event.metaKey) || event.target.closest('.cs-kind')) return;
            event.preventDefault();
            adjustEditorZoom(event.deltaY < 0 ? 1 : -1);
        });
        highlightActiveTreeRow();
    }

    // One tab in one place: the text editor for a file, the registered part for everything else.
    function mountTabEditor(host, tab) {
        if (!isSourceTab(tab)) {
            mountEditorKind(editorKindHost(host), tab);
            return;
        }
        tab.view = createEditorView(host, tab, null);
        tab.views = [tab.view];
    }

    function editorKindHost(host) {
        const box = document.createElement('div');
        box.className = 'cs-kind';
        host.append(box);
        return box;
    }

    // Without an open tab: what to do next, and the files of last time.
    function renderEmptyEditor(editor) {
        const actions = ['command-palette', 'new-file', 'open-file-dialog', 'workspace-connect'].filter(commandAvailable);
        const recent = state.recentFiles.slice(0, 6);
        const row = (attribute, sign, label, detail, keys) => `<button type="button" class="cs-row" ${attribute}>${sign}<span class="cs-row-label">${esc(label)}</span>${detail ? `<span class="cs-empty-path">${esc(detail)}</span>` : ''}${keys ? `<kbd class="cs-kbd">${esc(shortcutText(keys))}</kbd>` : ''}</button>`;
        editor.innerHTML = `<div class="cs-editor-empty"><div class="cs-editor-empty-card">
            <h2 class="cs-empty-title">${esc(tr('codeStudio.welcome', 'Welcome to Code Studio'))}</h2>
            <div class="cs-editor-empty-list">${actions.map(id => {
                const command = commandTable.get(id);
                return row(`data-command="${esc(id)}"`, csIcon(command.icon, 15), commandLabel(id), '', command.shortcut);
            }).join('')}</div>
            ${recent.length ? `<h3>${esc(tr('codeStudio.recentFiles', 'Recent files'))}</h3><div class="cs-editor-empty-list">${recent.map(path =>
                row(`data-recent="${esc(path)}"`, fileBadge(path), baseName(path), codeStudioDesktopPath(parentPath(path)), '')).join('')}</div>` : ''}
        </div></div>`;
        editor.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', bind(() => runCommand(button.dataset.command))));
        editor.querySelectorAll('[data-recent]').forEach(button => button.addEventListener('click', bind(() => openFile(button.dataset.recent).catch(bind(showOperationError)))));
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

    // A tab that holds a workspace file. The others (Git diff, commit, settings ...) carry a kind.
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

    // The colours of the code come from the --cs-syn-* tokens, so one style serves every theme.
    function codeMirrorHighlightExtensions(cm) {
        return cm.syntaxHighlighting ? [cm.syntaxHighlighting(studioHighlight(cm))] : [];
    }

    // Syntax colours plus dark flag: the only editor extensions that depend on the colour scheme. Each view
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
        const mounted = mountEditorExtensions(cm, tab);
        const extensions = [
            blame.of(gitBlameExtensions(cm, tab)),
            cm.lintGutter && cm.lintGutter(),
            cm.lineNumbers && cm.lineNumbers(),
            cm.codeFolding && cm.codeFolding(),
            cm.foldGutter && cm.foldGutter({ markerDOM: foldMarker }),
            mounted.extensions,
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
            cm.rectangularSelection && cm.rectangularSelection(),
            cm.crosshairCursor && cm.crosshairCursor(),
            cm.highlightSelectionMatches && cm.highlightSelectionMatches(),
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
                { key: 'F5', run: bind(() => { runCommand('run-entry'); return true; }) }
            ].filter(Boolean)),
            cm.EditorView.domEventHandlers({ focus: bind((_event, view) => {
                tab.focusedView = view;
                emit('editor-focus', { tab, view });
            }) }),
            cm.EditorView.theme({
                '&': { fontSize: 'var(--cs-code-size)', backgroundColor: 'transparent', color: 'var(--cs-syn-plain)' },
                '&.cm-focused': { outline: 'none' },
                '.cm-scroller': { fontFamily: 'var(--cs-code-font)', lineHeight: 'var(--cs-code-line)' },
                '.cm-content': { caretColor: 'var(--cs-accent)' },
                '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--cs-faint)', border: '0' },
                '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--cs-text)' },
                '.cm-activeLine': { backgroundColor: 'var(--cs-current-line)' },
                '&.cm-focused .cm-matchingBracket, .cm-matchingBracket': { backgroundColor: 'var(--cs-selection)', outline: '1px solid var(--cs-line-2)' },
                '.cm-selectionBackground': { background: 'var(--cs-selection) !important' },
                '&.cm-focused .cm-selectionBackground': { background: 'var(--cs-selection-strong) !important' },
                '.cm-cursor': { borderLeftColor: 'var(--cs-accent)', borderLeftWidth: '2px' }
            }),
            link ? cm.EditorView.updateListener.of(bind(update => syncLinkedView(link, update))) : null,
            cm.EditorView.updateListener.of(bind(update => {
                if (update.selectionSet) emit('selection', { tab, view: update.view });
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
        mounted.attach(view);
        view.csPolicy = policy;
        view.csBlame = blame;
        view.csLsp = lspCompartment;
        view.csLspActive = lspInitial.length > 0;
        view.csLight = light;
        watchEditorScheme();
        return view;
    }

    function foldMarker(open) {
        const mark = document.createElement('span');
        mark.className = 'cs-fold-mark';
        mark.dataset.open = String(open);
        mark.innerHTML = csIcon(open ? 'chevron-down' : 'chevron-right', 12);
        return mark;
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
        textarea.addEventListener('focus', bind(() => {
            tab.focusedView = view;
            emit('editor-focus', { tab, view });
        }));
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
            emit('file-change', { tab, path: tab.path });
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
        unmountEditorKind(tab);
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
        root.style.setProperty('--cs-code-size', clampEditorFontSize(state.editorFontSize) + 'px');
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

    // The editors in the middle: which tab is mounted where, the CodeMirror views with their extensions, and the text field
    // that takes their place when CodeMirror cannot be loaded. The text of a tab and its file are in document-files.js.

    function renderEditor() {
        const editor = shellPart('[data-editor]');
        if (!editor) return;
        const tab = activeTab();
        if (startPageStays(editor, tab)) return;
        pruneClosedSplitPane(); // A closed secondary tab ends the split
        state.openTabs.forEach(openTab => destroyTabView(openTab));
        editor.classList.remove('code-studio-split', 'split-right', 'split-down');
        editor.replaceChildren();
        showOpening(false);
        editor.oncontextmenu = null;
        editor.onwheel = null;
        if (!tab) {
            renderEmptyEditor(editor);
            highlightActiveTreeRow();
            syncFindWidget();
            return;
        }
        if (state.splitMode) {
            renderSplitPanes(editor, tab);
        } else {
            mountTabEditor(editor, tab);
        }
        editor.oncontextmenu = bind(event => {
            if (event.target.closest('.cs-kind, .cs-problem-page, .cs-doc-notice') || !isSourceTab(activeTab())) return; // Such an editor brings its own menu.
            event.preventDefault();
            showCodeActionMenu(event);
        });
        editor.onwheel = bind(event => {
            if (!(event.ctrlKey || event.metaKey) || event.target.closest('.cs-kind')) return;
            event.preventDefault();
            adjustEditorZoom(event.deltaY < 0 ? 1 : -1);
        });
        highlightActiveTreeRow();
        syncFindWidget();
    }

    // One tab in one place: the text editor for a file, the registered part for everything else.
    function mountTabEditor(host, tab) {
        if (!isSourceTab(tab)) {
            mountEditorKind(editorKindHost(host), tab);
            return;
        }
        tab.hosts = [host];
        if (tab.problem) {
            const page = mountProblemPage(host, tab);
            tab.kindHandle = { focus: page.focus, dispose: page.destroy };
            return;
        }
        tab.view = createEditorView(host, tab, null);
        tab.views = [tab.view];
        renderTabNotice(tab);
        editorsMounted(tab);
    }

    // The editors of a tab are ready: whoever shows something in them (marks, rows between the lines) can bring it up to date.
    function editorsMounted(tab) {
        if (!editorViewsOf(tab).length) return;
        shareEditorMarks(tab);
        emit('editor-mount', { tab });
    }

    function editorKindHost(host) {
        const box = document.createElement('div');
        box.className = 'cs-kind';
        host.append(box);
        return box;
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

    // The open list of suggestions belongs to typing: whatever else somebody does ends it.
    function closeSuggestions() {
        const view = state.cmModule && focusedEditorView(activeTab());
        if (view && view.dom && state.cmModule.completionStatus(view.state)) state.cmModule.closeCompletion(view);
    }
    on('command', closeSuggestions);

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
                if (transaction.docChanged) other.dispatch({ changes: transaction.changes, effects: linkedMarkEffects(transaction) });
            });
        } finally {
            link.syncing = false;
        }
    }

    // The signs of the outline in front of the suggestions: one glance says function, type or value.
    const COMPLETION_SIGNS = {
        function: ['function'], method: ['function'], class: ['class'], interface: ['type'], type: ['type'], enum: ['type'], variable: ['variable'],
        constant: ['variable', 'c'], property: ['variable', 'p'], namespace: ['module', '{}'], keyword: ['keyword', 'k'], text: ['text', 'a'], snippet: ['keyword', '…']
    };

    function completionSign(completion) {
        const [kind, sign] = COMPLETION_SIGNS[String(completion.type || '').split(' ')[0]] || ['text'];
        const element = document.createElement('span');
        element.className = 'cs-outline-sign cs-completion-sign';
        element.dataset.kind = kind;
        element.setAttribute('aria-hidden', 'true');
        element.textContent = sign || outlineSymbolSign(kind);
        return element;
    }

    const COMPLETION_INFO = { width: 380, least: 200, height: 64, gap: 4 };

    // Where the description of a suggestion goes: beside the list, as narrow as that has to be. Without room there it goes to
    // the end of the list that is away from the caret, and nowhere when that has none either: the line being written stays free.
    function placeCompletionInfo(_view, list, option, info, space, tooltip) {
        const { width, least, height, gap } = COMPLETION_INFO;
        const right = space.right - list.right - gap;
        const left = list.left - space.left - gap;
        const wide = Math.min(width, info.right - info.left);
        const beside = right >= Math.min(least, wide) ? 'right' : left >= Math.min(least, wide) ? 'left' : '';
        const zoom = (list.right - list.left) / tooltip.offsetWidth || 1;
        const px = value => Math.round(value / zoom) + 'px';
        if (beside) {
            const room = Math.min(width, beside === 'right' ? right : left);
            // A narrower text gets longer by as much.
            const tall = (info.bottom - info.top) * Math.max(1, (info.right - info.left) / room);
            const top = Math.max(space.top, Math.min(option.top, space.bottom - tall)) - list.top;
            return { style: `top: ${px(top)}; max-width: ${px(room)}`, class: 'cm-completionInfo-' + beside };
        }
        const above = tooltip.classList.contains('cm-tooltip-above');
        const room = (above ? list.top - space.top : space.bottom - list.bottom) - gap;
        const style = `${above ? 'bottom' : 'top'}: calc(100% + ${gap}px); left: 0; right: 0; width: auto; margin: 0; max-width: none; max-height: ${px(room)}`;
        return { style: room < height ? style + '; visibility: hidden' : style, class: '' };
    }

    function createCodeMirrorEditor(container, tab, link, index, snapshot) {
        const cm = state.cmModule;
        if (!cm || !cm.EditorState || !cm.EditorView) return createTextareaEditor(container, tab, link);
        const light = usesLightEditorTheme();
        // Indentation, tab size and word wrap follow the editor settings live (view.csSettings).
        const settingsCompartment = new cm.Compartment();
        const indent = new cm.Compartment();
        const scheme = new cm.Compartment();
        const policy = new cm.Compartment();
        // Blame gutter of git-history.js, switched per view without rebuilding the editor.
        const blame = new cm.Compartment();
        // The LSP extensions of lsp.js (view.csLsp). The settings switch, the read-only policy and the
        // session state swap them on the open editor.
        const lspCompartment = new cm.Compartment();
        const lspInitial = lspEditorExtensions(cm, tab);
        const mounted = mountEditorExtensions(cm, tab);
        const extensions = [
            blame.of(gitBlameExtensions(cm, tab)),
            // Mixed line ends stay in the text, see splitDiskText. Everything else is one line end for the editor.
            tab.mixed ? cm.EditorState.lineSeparator.of('\n') : null,
            cm.EditorState.phrases && cm.EditorState.phrases.of(editorPhrases()),
            cm.EditorView.contentAttributes && cm.EditorView.contentAttributes.of(() => ({ 'aria-label': signName(baseName(tab.path)) })),
            cm.lintGutter && cm.lintGutter(),
            gutterLane(cm, tab, 'signs'),
            cm.lineNumbers && gutterNumbers(cm, tab),
            gutterLane(cm, tab, 'bar'),
            cm.codeFolding && cm.codeFolding(),
            cm.foldGutter && cm.foldGutter({ markerDOM: foldMarker }),
            cm.foldService && cm.syntaxTree && cm.foldService.of((editorState, from, to) => foldGoBody(cm, editorState, from, to)),
            mounted.extensions,
            cm.highlightActiveLineGutter && cm.highlightActiveLineGutter(),
            cm.highlightSpecialChars && specialCharMarks(cm),
            cm.tooltips && cm.tooltips({ parent: editorTooltipLayer(), position: 'fixed', tooltipSpace: bind(editorTooltipSpace) }),
            wrapIndentExtension(cm),
            cm.drawSelection && cm.drawSelection(),
            cm.dropCursor && cm.dropCursor(),
            cm.highlightActiveLine && cm.highlightActiveLine(),
            cm.EditorState.allowMultipleSelections && cm.EditorState.allowMultipleSelections.of(true),
            indent.of(tabIndentExtensions(cm, tab)),
            settingsCompartment.of(editorSettingsExtensions(cm)),
            scheme.of(codeMirrorSchemeExtensions(cm)),
            policy.of(editorPolicyExtensions(cm)),
            cm.closeBrackets && cm.closeBrackets(),
            cm.autocompletion && cm.autocompletion({ icons: false, addToOptions: [{ render: completionSign, position: 20 }], positionInfo: placeCompletionInfo }),
            cm.linter && cm.linter(),
            cm.rectangularSelection && cm.rectangularSelection(),
            cm.crosshairCursor && cm.crosshairCursor(),
            cm.highlightSelectionMatches && cm.highlightSelectionMatches(),
            cm.bracketMatching && cm.bracketMatching(),
            cm.indentOnInput && cm.indentOnInput(),
            languageExtension(cm, tab.language),
            lspCompartment.of(lspInitial),
            // Everything that is a command of the studio has its keys in shortcuts.js and never gets here.
            cm.keymap && cm.keymap.of([
                // While the list is open, Tab takes its entry as Enter does.
                ...(cm.completionKeymap || []).filter(binding => binding.key === 'Enter').map(({ run }) => ({ key: 'Tab', run })),
                cm.indentWithTab,
                ...(cm.closeBracketsKeymap || []),
                ...(cm.defaultKeymap || []).filter(binding => binding.key !== 'Mod-i'), // Free for asking Aura at the caret.
                // Ctrl+Shift+[ folds, Ctrl+Shift+] unfolds.
                ...(cm.foldKeymap || []),
                // Only the two keys that select more: everything else would open the search panel of CodeMirror beside find.js.
                ...(cm.searchKeymap || []).filter(binding => binding.key === 'Mod-d' || binding.key === 'Mod-Shift-l'),
                ...(cm.historyKeymap || []).map(binding => index ? { ...binding,
                    run: () => binding.run(tab.view),
                    shift: binding.shift ? () => binding.shift(tab.view) : undefined
                } : binding),
                ...(cm.completionKeymap || []),
                // The studio owns the problems panel and the problem navigation, so the
                // lint panel shortcut and F8 of CodeMirror are not bound.
                ...(cm.lintKeymap || []).filter(binding => binding.key !== 'Mod-Shift-m' && binding.key !== 'F8')
            ].filter(Boolean)),
            cm.EditorView.domEventHandlers({ focus: bind((_event, view) => {
                tab.focusedView = view;
                emit('editor-focus', { tab, view });
            }) }),
            cm.EditorView.theme({
                // Everything else is in code-studio-editor.css; these two have to win against the theme of CodeMirror.
                '.cm-selectionBackground': { background: 'var(--cs-selection) !important' },
                '&.cm-focused .cm-selectionBackground': { background: 'var(--cs-selection-strong) !important' }
            }),
            link ? cm.EditorView.updateListener.of(bind(update => syncLinkedView(link, update))) : null,
            cm.EditorView.updateListener.of(bind(update => {
                if (update.selectionSet) emit('selection', { tab, view: update.view });
                if (!update.docChanged) {
                    if (update.selectionSet) drawEditorState();
                } else if (!index) { // The second view of a file only follows.
                    noteTabChange(tab, update.changes, update.state.doc);
                    update.transactions.forEach(transaction => tellMovedMarks(tab, transaction));
                }
            }))
        ].filter(Boolean);
        const kept = snapshot && snapshot.state && DOC.sameText(snapshot.state.doc, tab.text) ? snapshot.state : null;
        const editorState = kept || newEditorState(cm, tab, index);
        const view = new cm.EditorView({
            state: editorState.update({ effects: editorConfigOf(cm, tab, index).reconfigure(extensions) }).state,
            parent: container
        });
        if (!index) shareTabDocument(tab, view.state.doc);
        view.csSettings = settingsCompartment;
        view.csIndent = indent;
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

    // The state of an editor outlives its view, see destroyTabView(). It starts with a history, the marks and the place for
    // all other extensions, which come with the view; tab-doc.js also makes one for a tab without a view.
    function newEditorState(cm, tab, index) {
        const configuration = editorConfigOf(cm, tab, index).of(tab.mixed ? cm.EditorState.lineSeparator.of('\n') : []);
        return cm.EditorState.create({ doc: tab.text, extensions: [index ? [] : cm.history(), editorMarkExtensions(cm), configuration] });
    }

    function editorConfigOf(cm, tab, index) {
        const name = index ? 'secondaryEditorConfig' : 'editorConfig';
        return tab[name] || (tab[name] = new cm.Compartment());
    }

    // The tab and its editor hold the same document. Two documents that share their parts are compared at once, also in a
    // long file.
    function shareTabDocument(tab, doc) {
        const same = !tab.modified;
        tab.text = doc;
        if (same) tab.saved = doc;
        else if (typeof tab.saved === 'string') tab.saved = state.cmModule.Text.of(tab.saved.split('\n'));
    }

    // What follows from every change of a text, in an editor or behind it.
    function noteTabChange(tab, changes, doc) {
        mapTabLocations(tab, changes);
        noteTabText(tab, doc, changes);
        scheduleAutoSave(tab);
        drawEditorState(tab);
    }

    // CodeMirror knows only some of the signs that nobody sees (hidden-signs.js).
    function specialCharMarks(cm) { return cm.highlightSpecialChars({ render: specialCharMark, addSpecialChars: window.CodeStudioHiddenSigns.pattern }); }

    // A line end that differs from the others of its file, instead of a red mark in every line. Everything else keeps the mark
    // of CodeMirror.
    function specialCharMark(code, description, placeholder) {
        const mark = document.createElement('span');
        mark.title = description || '';
        mark.setAttribute('aria-label', description || '');
        mark.className = code === 13 ? 'cs-cr-mark' : 'cm-specialChar';
        mark.textContent = code === 13 ? 'CR' : placeholder;
        return mark;
    }

    // Lists and hints of the editors live in a layer over the window: near the end of a file they are not cut off.
    function editorTooltipLayer() {
        const instance = state;
        if (!instance.tooltipLayer) {
            const layer = instance.tooltipLayer = document.createElement('div');
            layer.className = 'cs-editor-tips';
            document.body.append(layer);
            addDisposer(instance, () => layer.remove());
        }
        return instance.tooltipLayer;
    }

    // The part of the screen they may use: like menus, not at the edge and not below the keyboard of a phone. The bar at a selection
    // keeps its place, so they go to the other side of the line.
    function editorTooltipSpace(view) {
        const { offsetLeft: left, offsetTop: top, width, height } = window.visualViewport || { offsetLeft: 0, offsetTop: 0, width: window.innerWidth, height: window.innerHeight };
        const space = { left: left + OVERLAY_MARGIN, top: top + OVERLAY_MARGIN, right: left + width - OVERLAY_MARGIN, bottom: top + height - OVERLAY_MARGIN };
        return { ...space, ...besideSelectionBar(view, space) };
    }

    // What CodeMirror itself shows or says to a screen reader.
    function editorPhrases() {
        return {
            'folded code': tr('codeStudio.foldedLines', 'Folded lines'), 'Folded lines': tr('codeStudio.foldedLines', 'Folded lines'),
            'Unfolded lines': tr('codeStudio.unfoldedLines', 'Unfolded lines'), to: tr('codeStudio.linesTo', 'to'), unfold: commandTitle('unfold'),
            Completions: tr('codeStudio.completions', 'Suggestions'), 'Selection deleted': tr('codeStudio.selectionDeleted', 'Selection deleted')
        };
    }

    // The Go grammar looks for the braces of a struct and an interface one level too high and never folds them.
    function foldGoBody(cm, editorState, from, to) {
        let node = cm.syntaxTree(editorState).resolveInner(to, -1);
        while (node && node.name !== 'StructBody' && node.name !== 'InterfaceBody') node = node.from < from ? null : node.parent;
        return node && node.from >= from && node.to > to + 1 ? { from: node.from + 1, to: node.to - 1 } : null;
    }

    function foldMarker(open) {
        const mark = document.createElement('span');
        mark.className = 'cs-fold-mark';
        mark.dataset.open = String(open);
        mark.title = commandTitle(open ? 'fold' : 'unfold');
        mark.innerHTML = csIcon(open ? 'chevron-down' : 'chevron-right', 12);
        return mark;
    }

    function editorPolicyExtensions(cm) {
        // A text that cannot be edited takes no focus of its own, and without it no key reaches the editor.
        const reading = canWrite() || !cm.EditorView.contentAttributes ? [] : cm.EditorView.contentAttributes.of({ tabindex: '0' });
        return [cm.EditorState.readOnly.of(!canWrite()), cm.EditorView.editable.of(canWrite()), reading];
    }

    // The textarea fallback highlights with highlight.js, which knows JavaScript and
    // TypeScript but not the JSX and TSX dialects as separate names.
    const HLJS_LANGUAGES = { jsx: 'javascript', tsx: 'typescript' };

    function highlightLanguage(language) {
        return HLJS_LANGUAGES[language] || language;
    }

    function createTextareaEditor(container, tab, link) {
        if (tab.mixed) {
            // A text field cannot keep a "\r"; the file gets the line end it has most often when it is saved.
            const text = DOC.plainText(tab.content);
            tab.eol = text.eol;
            tab.mixed = false;
            tab.text = text.text;
            if (!tab.modified) tab.saved = tab.text;
        }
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
            drawEditorState(tab);
        });
        textarea.addEventListener('input', updatePreview);
        textarea.addEventListener('keyup', bind(() => drawEditorState()));
        textarea.addEventListener('click', bind(() => drawEditorState()));
        textarea.addEventListener('keydown', bind(event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                saveCurrentFile();
            }
            if (event.key === 'Tab' && canWrite()) {
                event.preventDefault();
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const unit = indentUnitOf(tab);
                textarea.value = textarea.value.slice(0, start) + unit + textarea.value.slice(end);
                textarea.selectionStart = textarea.selectionEnd = start + unit.length;
                updatePreview();
            }
        }));
        updatePreview();
        return view;
    }

    // CodeMirror commands the palette and the shortcut sheet offer (folding, multi-cursor, lines).
    const EDITOR_COMMANDS = ['undo', 'redo', 'foldCode', 'unfoldCode', 'selectNextOccurrence', 'moveLineUp', 'moveLineDown', 'copyLineUp', 'copyLineDown', 'toggleComment', 'deleteLine'];

    function runEditorCommand(name) {
        const tab = activeTab();
        if (!isSourceTab(tab) && tabOffers('editor')) return tab.kindHandle.call('editor', false, name);
        const view = focusedEditorView(tab);
        const cm = state.cmModule;
        if (!isSourceTab(tab) || !view || !view.state || !cm || !EDITOR_COMMANDS.includes(name) || typeof cm[name] !== 'function') return false;
        view.focus();
        return cm[name](name === 'undo' || name === 'redo' ? tab.view : view); // Two panes of one file share the history of the first.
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
        if (discard) releaseTab(tab);
        if (tab.viewLink) tab.viewLink.views = [];
        tab.view = null;
        tab.secondaryView = null;
        tab.focusedView = null;
        tab.views = [];
        tab.hosts = [];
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
        // Both split panes can show different tabs, so every mounted editor is measured.
        measureVisibleEditors();
    }

    function adjustEditorZoom(delta) {
        if (zoomFileView(delta)) return;
        const nextSize = clampEditorFontSize(state.editorFontSize + delta);
        if (nextSize === state.editorFontSize) return;
        state.editorFontSize = nextSize;
        applyEditorZoom();
        saveState();
        renderWindowMenus();
        renderStatus();
    }

    function resetEditorZoom() {
        if (zoomFileView(0)) return;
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

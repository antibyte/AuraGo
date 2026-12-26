    // The text of a library, in a tab that can only be read. Package D4. It has everything that a file of the workspace has while
    // debugging: the line, values, breakpoints. Its text comes from the debugger or from the server, see source() of a program, and
    // it stays in the tab when the program has ended. After a reload of the page such a tab is gone, as its program is.
    //   debugSourceTab(frame) -> tab or null           the open one
    //   openDebugSource(frame, opened) -> Promise(tab) opened(tab) in the moment the tab is there. Where the text cannot be read, the
    //                                                  tab says where the program is, and why nothing can be seen
    //   freshDebugSource(tab, frame)                   another program can have another version of the library
    //   frameOfLibrary(frame)                          the same for a place that has only a path, such as that of a breakpoint
    // The tab is { kind: 'debug-source', key, path, title, text, why, frame, ofRun, preview }. why: { code, text } instead of a text.

    const DEBUG_SOURCE_PARTS = ['breakpoint-row', 'debug-exception', 'debug-line', 'debug-values', 'debug-hover', 'breakpoint-problems', 'sticky-scroll', 'indent-guides', 'bracket-colors', 'tag-pairs', 'minimap',
        'scroll-marks', 'find-marks', 'long-lines', 'edge-marks', 'expand-selection'];

    const debugRunOf = program => (program ? `${program.id} ${program.startedAt || 0}` : '');

    // Text that only the debugger has can have a name that looks like a path, and it is the same in every run.
    function debugSourceKey({ source, session, name }) {
        const path = source && (source.path || source.name) || '';
        return path || (source && source.sourceReference ? `${debugRunOf(debugProgram())} ${session} ${source.sourceReference}` : `function ${name}`);
    }

    function debugSourceTab(frame) {
        const key = debugSourceKey(frame);
        return state.openTabs.find(tab => tab.kind === 'debug-source' && tab.key === key) || null;
    }

    const frameOfLibrary = frame => (!frame || !frame.path || breakpointFileIsHere(frame.path) ? frame : { name: '', ...frame, path: '', source: { path: frame.path, name: baseName(frame.path), sourceReference: 0 } });

    async function askDebugSource(frame) {
        const program = debugProgram();
        const hasText = frame.source && (frame.source.path || frame.source.sourceReference);
        if (!hasText || !program || !debugIsOn()) return { why: { code: hasText ? 'over' : 'none', text: '' } };
        const answer = await program.source(frame);
        return answer.ok ? { text: String(answer.value.content).replace(/\r\n?/g, '\n') } : { why: { code: answer.code || answer.why, text: answer.text || '' } };
    }

    async function openDebugSource(frame, opened) {
        const instance = state;
        const request = instance.openRequest = Symbol();
        const ofRun = debugRunOf(debugProgram());
        const { text = null, why = null } = await askDebugSource(frame);
        if (!isLiveInstance(instance) || instance.openRequest !== request || (why && why.code === 'old')) return null;
        return runWithInstance(instance, () => {
            const path = frame.source && frame.source.path || '';
            const title = baseName(path || frame.source && frame.source.name || '') || debugFunctionName(debugProgram() || {}, frame.name) || '?';
            const tab = {
                kind: 'debug-source', key: debugSourceKey(frame), path, title, content: '', text: text || '', saved: text || '', why, frame, ofRun, language: languageForPath(path || title), preview: true,
                takesBreakpoints: !why && path.startsWith('/'), modified: false, mixed: false, view: null, views: []
            };
            takePreviewPlace(tab);
            activateTab(state.openTabs.indexOf(tab));
            opened(tab);
            return tab;
        });
    }

    // What is on the screen stays there until the other text has come. Most of the time it is the same.
    async function freshDebugSource(tab, frame) {
        tab.frame = frame;
        const instance = state;
        const ofRun = debugRunOf(debugProgram());
        if (!debugIsOn() || tab.ofRun === ofRun) return;
        tab.ofRun = ofRun;
        const { text = null, why = null } = await askDebugSource(frame);
        if (!isLiveInstance(instance) || !instance.openTabs.includes(tab) || tab.ofRun !== ofRun) return;
        runWithInstance(instance, () => showDebugSourceText(tab, text, why));
    }

    function showDebugSourceText(tab, text, why) {
        if (why ? !tab.why : text === String(tab.text)) return; // What was read before is worth more than a page without a text.
        Object.assign(tab, { text: text || '', saved: text || '', why, takesBreakpoints: !why && tab.path.startsWith('/'), editorSnapshot: null });
        if (!tabIsShown(tab)) return;
        const inside = debugEditorHasFocus();
        renderEditor();
        if (inside) focusEditor();
        const places = debugPlaces();
        if (places && tabOfDebugFrame(places.frame) === tab) revealFrame(places.frame);
    }

    registerEditorKind('debug-source', { title: tab => debugMark(tab.title), icon: () => 'lock', mount: mountDebugSource });

    function mountDebugSource(host, tab) {
        host.classList.add('cs-library');
        if (tab.why) return mountDebugSourcePage(host, tab);
        host.innerHTML = `<div class="cs-library-head">${csIcon('lock', 14)}<span></span><span class="cs-library-path" dir="ltr"></span></div><div class="cs-library-text"></div>`;
        const [head, body] = host.children;
        head.children[1].textContent = tr('codeStudio.debugLibraryText', 'Library, read only');
        head.children[2].textContent = debugMark(tab.path || tab.title);
        head.children[2].title = debugMark(tab.path || tab.title);
        const view = state.editorType === 'codemirror' && state.cmModule ? debugSourceEditor(body, tab) : debugSourceField(body, tab);
        Object.assign(tab, { view, views: [view], textView: view });
        // The part that shows a tab gets its handle only now, so whoever draws in the text comes a moment later.
        Promise.resolve().then(bind(() => {
            if (tab.view !== view) return;
            shareEditorMarks(tab);
            emit('editor-mount', { tab });
        }));
        return {
            focus: () => (view.textarea || view).focus(),
            dispose() {
                if (tab.view !== view) return;
                const scroll = view.scrollDOM || view.textarea;
                tab.editorSnapshot = { state: view.state || null, selection: null, top: scroll.scrollTop, left: scroll.scrollLeft };
                view.destroy();
                Object.assign(tab, { view: null, views: [], textView: null, focusedView: null });
            }
        };
    }

    function debugSourceEditor(parent, tab) {
        const cm = state.cmModule;
        const [settings, indent, scheme] = [new cm.Compartment(), new cm.Compartment(), new cm.Compartment()];
        const mounted = mountEditorExtensions(cm, tab, DEBUG_SOURCE_PARTS);
        const extensions = [
            cm.EditorState.phrases.of(editorPhrases()),
            cm.EditorView.contentAttributes.of(() => ({ 'aria-label': `${baseName(tab.path || tab.title)}, ${tr('codeStudio.debugLibraryText', 'Library, read only')}`, tabindex: '0' })),
            gutterLane(cm, tab, 'signs'), gutterNumbers(cm, tab), cm.codeFolding(), cm.foldGutter({ markerDOM: foldMarker }),
            cm.foldService.of((editorState, from, to) => foldGoBody(cm, editorState, from, to)),
            mounted.extensions,
            cm.highlightActiveLineGutter(), specialCharMarks(cm), cm.highlightActiveLine(),
            cm.tooltips({ parent: editorTooltipLayer(), position: 'fixed', tooltipSpace: editorTooltipSpace }),
            wrapIndentExtension(cm), cm.drawSelection(), cm.highlightSelectionMatches(), cm.bracketMatching(),
            indent.of(tabIndentExtensions(cm, tab)), settings.of(editorSettingsExtensions(cm)), scheme.of(codeMirrorSchemeExtensions(cm)),
            cm.EditorState.readOnly.of(true), cm.EditorView.editable.of(false),
            languageExtension(cm, tab.language),
            cm.keymap.of([...cm.foldKeymap, ...cm.defaultKeymap.filter(binding => binding.key !== 'Mod-i')]),
            cm.EditorView.domEventHandlers({ focus: bind((_event, view) => {
                tab.focusedView = view;
                emit('editor-focus', { tab, view });
            }) }),
            cm.EditorView.theme({
                '.cm-selectionBackground': { background: 'var(--cs-selection) !important' }, '&.cm-focused .cm-selectionBackground': { background: 'var(--cs-selection-strong) !important' }
            }),
            cm.EditorView.updateListener.of(bind(update => {
                if (!update.selectionSet) return;
                emit('selection', { tab, view: update.view });
                drawEditorState();
            }))
        ];
        const { state: kept, top = 0, left = 0 } = tab.editorSnapshot || {};
        const base = kept || newEditorState(cm, tab, 0);
        const view = new cm.EditorView({ state: base.update({ effects: editorConfigOf(cm, tab, 0).reconfigure(extensions) }).state, parent });
        Object.assign(view, { csSettings: settings, csIndent: indent, csScheme: scheme, csLight: usesLightEditorTheme() });
        mounted.attach(view);
        watchEditorScheme();
        if (kept) view.requestMeasure({ read: () => null, write: () => { view.scrollDOM.scrollTop = top; view.scrollDOM.scrollLeft = left; } });
        return view;
    }

    function debugSourceField(parent, tab) {
        const textarea = document.createElement('textarea');
        Object.assign(textarea, { className: 'code-studio-textarea', value: String(tab.text), readOnly: true, spellcheck: false });
        textarea.setAttribute('aria-label', tab.title);
        parent.append(textarea);
        return { textarea, destroy: () => {}, getValue: () => textarea.value };
    }

    /* ---- Without a text ---- */

    // What the server says of a file it does not give away is enough. That of the debugger is a text of somebody else.
    function debugSourceReason({ code, text }) {
        if (code === 'over') return tr('codeStudio.debugSourceOver', 'Nothing is being debugged any more, so nobody can read it.');
        if (code === 'none') return tr('codeStudio.debugSourceNone', 'The debugger does not know where its text is.');
        if (code === 'silent') return tr('codeStudio.debugNoAnswer', 'No answer');
        return debugMark(text.split('\n')[0]).slice(0, 300);
    }

    function mountDebugSourcePage(host, tab) {
        const page = document.createElement('div');
        page.className = 'cs-empty cs-library-page';
        page.tabIndex = -1;
        page.setAttribute('role', 'group');
        host.append(page);
        let busy = false;
        const draw = () => {
            const { frame, why } = tab;
            const title = tr('codeStudio.debugSourceUnread', 'The source text cannot be read here');
            page.setAttribute('aria-label', title);
            page.innerHTML = `${csIcon('lock', 28)}<div class="cs-empty-title"></div><dl class="cs-library-place"></dl><div class="cs-empty-hint"></div><div class="cs-empty-hint"></div><div class="cs-empty-actions"></div>`;
            const [, heading, place, reason, values, actions] = page.children;
            heading.textContent = title;
            const fact = (name, text, className = '') => {
                if (!text) return;
                place.append(Object.assign(document.createElement('dt'), { textContent: name }), Object.assign(document.createElement('dd'), { textContent: debugMark(String(text)), className }));
            };
            fact(tr('codeStudio.debugFunction', 'Function'), frame.name && debugFunctionName(debugProgram() || {}, frame.name));
            fact(tr('codeStudio.debugFile', 'File'), tab.path || (frame.source && frame.source.name));
            fact(tr('codeStudio.debugLine', 'Line'), frame.line);
            reason.textContent = debugSourceReason(why);
            const places = debugPlaces();
            values.textContent = places && !places.frame.path && debugSourceTab(places.frame) === tab ? tr('codeStudio.debugSourceValues', 'You can see the values on the left.') : '';
            const action = (icon, label, run) => {
                const button = studioButton('cs-btn', run);
                button.innerHTML = `${csIcon(icon, 14)}<span></span>`;
                button.lastChild.textContent = label;
                actions.append(button);
            };
            if (debugIsOn() && !['none', 'debug_source_secret', 'debug_source_binary', 'file_too_large'].includes(why.code)) action('refresh', tr('codeStudio.tryAgain', 'Try again'), again);
        };
        const again = async () => {
            if (busy) return;
            busy = true;
            const instance = state;
            const { text = null, why = null } = await askDebugSource(tab.frame);
            busy = false;
            if (!isLiveInstance(instance) || !instance.openTabs.includes(tab) || !page.isConnected) return;
            runWithInstance(instance, () => {
                if (why) tab.why = why;
                if (why) draw();
                else showDebugSourceText(tab, text, null);
            });
        };
        draw();
        tab.drawPage = draw;
        return { focus: () => (page.querySelector('button') || page).focus({ preventScroll: true }), dispose: () => { tab.drawPage = null; page.remove(); } };
    }

    // The function and the line of a page are those where the program stands now.
    onDebugPlace(places => {
        state.openTabs.forEach(tab => {
            if (!tab.drawPage) return;
            if (places && !places.late && !places.frame.path && debugSourceTab(places.frame) === tab) tab.frame = places.frame;
            tab.drawPage();
        });
    });

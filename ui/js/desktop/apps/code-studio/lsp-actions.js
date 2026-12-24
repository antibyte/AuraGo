    // What the user asks a language server for: the helpers that all of it shares, the light bulb, the keys and the commands.
    // The parts: lsp-references.js, lsp-rename.js, lsp-fixes.js, lsp-targets.js, lsp-hierarchy.js, and lsp-apply.js for the
    // changes that a rename or a quick fix brings. The requests come from lsp.js. Names start with lspAct or LSP_ACT_; the
    // views and the commands are the exceptions.

    const LSP_ACT_TIMEOUT_MS = 15000;
    // Problems published by a language server carry the server's name as their source (lsp.js, spec section 3).
    const LSP_ACT_SOURCES = new Set(['gopls', 'typescript', 'pyright', 'clangd', 'wasbas']);
    const LSP_ACT_SEVERITY = { error: 1, warning: 2, info: 3 };
    const LSP_ACT_INVALID_TEXT = String.fromCharCode(0xfffd);
    const LSP_ACT_PREVIEW_FILES = 60;
    // Caps against a server that sends huge results: references in the panel, quick-fix entries, files and skipped
    // parts in the preview dialog, the label of a server-sent edit, and the pause after a cancelled server edit.
    const LSP_ACT_MAX_REFERENCES = 2000;
    const LSP_ACT_MAX_MENU = 50;
    const LSP_ACT_MAX_DIALOG_FILES = 200;
    const LSP_ACT_MAX_DIALOG_SKIPPED = 50;
    const LSP_ACT_MAX_LABEL = 120;
    const LSP_ACT_REFUSE_MS = 30000;

    // --- Shared helpers ---

    function lspActTabShows(tab, view) {
        return !!tab && !!view && (tab.view === view || tab.secondaryView === view || (tab.views || []).includes(view));
    }

    // The Code Studio window that shows a view. Keymaps, gutters and palette commands may run outside the studio's
    // instance context, so the owner is found through the tabs of every open window.
    function lspActInstanceForView(view) {
        for (const instance of instances.values()) {
            if ((instance.openTabs || []).some(tab => lspActTabShows(tab, view))) return instance;
        }
        return null;
    }

    // Starts an action for a view inside its window's context and returns true when the view belongs to a window.
    // The action is async; a failure ends as a status notice.
    function lspActStart(view, action) {
        const instance = lspActInstanceForView(view);
        if (!instance) return false;
        let pending;
        try {
            pending = runWithInstance(instance, () => action(view));
        } catch (err) {
            pending = Promise.reject(err);
        }
        Promise.resolve(pending).catch(err => {
            if (isLiveInstance(instance)) runWithInstance(instance, () => lspActReportError(err));
        });
        return true;
    }

    // The file tab, path, language and URI of an editor view whose file has a language server.
    function lspActContext(view) {
        if (!view || !view.state || !view.state.doc) return null;
        const tab = state.openTabs.find(item => isSourceTab(item) && lspActTabShows(item, view));
        const language = tab ? CodeStudioLSPProtocol.languageForPath(tab.path) : null;
        return language ? { tab, path: tab.path, language, uri: CodeStudioLSPProtocol.uriForPath(tab.path) } : null;
    }

    function lspActOpenTab(path) {
        return state.openTabs.find(tab => isSourceTab(tab) && !tab.problem && tab.path === path) || null;
    }

    // The view that owns the undo history comes first: a split of one file links its second view to tab.view.
    function lspActLiveView(tab) {
        const views = [tab.view, tab.secondaryView].filter(Boolean);
        return views.find(view => view.state && view.state.doc) || views.find(view => typeof view.setValue === 'function') || null;
    }

    // The document of an open tab as an edit would see it: the live editor, a saved editor state or the plain content.
    function lspActDocKey(tab) {
        const view = lspActLiveView(tab);
        if (view && view.state && view.state.doc) return view.state.doc;
        if (view && typeof view.getValue === 'function') return view.getValue();
        const snapshot = tab.editorSnapshot;
        if (snapshot && snapshot.state && snapshot.state.doc) return snapshot.state.doc;
        return String(tab.content || '');
    }

    function lspActSameDoc(before, now) {
        if (before === now) return true;
        if (before == null || now == null) return false;
        return (typeof before === 'string' || typeof now === 'string') && String(before) === String(now);
    }

    // What every open file looked like when a request went out; an edit for a buffer that changed since is stale.
    function lspActCaptureDocs() {
        return new Map(state.openTabs.filter(isSourceTab).map(tab => [tab, lspActDocKey(tab)]));
    }

    // LSP position to a CodeMirror offset, clamped into the document.
    function lspActOffset(doc, position) {
        const lineIndex = Math.min(Math.max(0, Math.floor(Number(position && position.line) || 0)), doc.lines - 1);
        const line = doc.line(lineIndex + 1);
        return line.from + Math.min(Math.max(0, Math.floor(Number(position && position.character) || 0)), line.length);
    }

    // What a language server says is shown as it is, a failure of AuraGo gets its sentence.
    function lspActErrorText(err) {
        return !err || typeof err === 'string' ? err || '' : errorText(err);
    }

    // The page of a view that waits for a language server.
    function lspActWaitingPage(text) {
        return `<div class="cs-empty" role="status"><span class="cs-loader" aria-hidden="true"></span><div class="cs-empty-hint">${esc(text)}</div></div>`;
    }

    // lspRequest rejects with Error('timeout'); the client's own timer says "Request timed out".
    function lspActIsTimeout(err) {
        const text = lspActErrorText(err);
        return text === 'timeout' || /timed out/i.test(text);
    }

    function lspActReportError(err) {
        flashStatus(lspActIsTimeout(err)
            ? tr('codeStudio.lspTimeout', 'The language server did not answer in time. Try again.')
            : tr('codeStudio.lspRequestFailed', 'Language server error: {{message}}', { message: lspActErrorText(err) }), 5000);
    }

    function lspActClearStatus(target) {
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            if (target.statusTimer) clearTimeout(target.statusTimer);
            target.statusTimer = null;
            target.statusMessage = '';
            renderStatus();
        });
    }

    // The window's client for a language, or null with a notice when its server is not ready.
    async function lspActClient(target, language) {
        let client = null;
        // After ten idle minutes the server sleeps; it wakes up for a request.
        const conn = lspConnectionOf(target, language);
        if (conn && (conn.state === 'ready' || (conn.state === 'off' && conn.client))) {
            try {
                client = await runWithInstance(target, () => lspEnsureClient(language, LSP_ACT_TIMEOUT_MS));
            } catch (_) {
                client = null;
            }
        }
        if (!isLiveInstance(target)) return null;
        if (!client) runWithInstance(target, () => flashStatus(tr('codeStudio.lspNotReady', 'No language server is ready for this file.')));
        return client;
    }

    // Requests with the 15 s budget of references and rename, sent from the window that asks.
    function lspActRequest(target, language, method, params) {
        return runWithInstance(target, () => lspRequest(language, method, params, LSP_ACT_TIMEOUT_MS));
    }

    function lspActReadOnlyText() {
        return tr('codeStudio.lspReadOnly', 'Read-only: code changes are turned off.');
    }

    function lspActMoreText(count) {
        return tr('codeStudio.lspMore', '+{{count}} more', { count });
    }

    function lspActCapText(text, max) {
        const chars = Array.from(String(text || ''));
        return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
    }

    function lspActLabel(path, fallback) {
        if (path) return searchResultLabel(path);
        return String(fallback || '') || tr('codeStudio.problemWorkspace', 'Workspace');
    }

    function lspActSkipMessage(item) {
        const label = lspActLabel(item.path, item.uri);
        if (item.reason === 'outside') return tr('codeStudio.lspSkipOutside', '{{path}}: outside the workspace', { path: label });
        if (item.reason === 'invalid') return tr('codeStudio.lspSkipInvalid', '{{path}}: the server sent an invalid change', { path: label });
        return tr('codeStudio.lspSkipFileOperation', '{{path}}: creating, renaming or deleting files is not supported', { path: label });
    }

    // The server answers 413 for files above its size cap; lsp-edits.js marks rejected edits with editError.
    function lspActFailure(label, err) {
        if (err && err.status === 413) return tr('codeStudio.replaceSkippedTooLarge', '{{path}}: larger than the file size limit, skipped', { path: label });
        if (err && err.editError) return tr('codeStudio.lspFailEdits', '{{path}}: the server sent overlapping or out-of-range changes', { path: label });
        return label + ': ' + lspActErrorText(err);
    }

    // --- Floating boxes at the cursor (rename box and quick-fix menu) ---

    // A place in the text as the anchor of an overlay. It follows the line when the editor scrolls.
    function lspActAnchor(view, pos) {
        const coords = view.coordsAtPos(pos) || view.contentDOM.getBoundingClientRect();
        return { x: coords.left, y: coords.bottom, source: view.domAtPos(pos).node.parentElement || view.contentDOM };
    }

    // --- Lightbulb gutter and the editor hook ---

    let lspActBulbType = null;
    let lspActBulbBase = null;

    // GutterMarker comes from the dynamically imported CodeMirror bundle, so the subclass is built on first use.
    function lspActBulbClass(cm) {
        if (lspActBulbType && lspActBulbBase === cm.GutterMarker) return lspActBulbType;
        lspActBulbBase = cm.GutterMarker;
        lspActBulbType = class LspActBulbMarker extends cm.GutterMarker {
            constructor(severity) {
                super();
                this.severity = severity;
            }

            eq(other) {
                return other instanceof LspActBulbMarker && other.severity === this.severity;
            }

            toDOM() {
                const element = document.createElement('span');
                element.className = 'cs-lsp-bulb';
                element.dataset.severity = this.severity;
                element.title = tr('codeStudio.lspQuickFix', 'Quick Fix…') + ' (' + shortcutText('Ctrl+.') + ')';
                element.innerHTML = csIcon('quick-fix', 12);
                return element;
            }
        };
        return lspActBulbType;
    }

    // Lines with language server problems in the file a view shows and how bad they are, cached per problem list. A view that is not
    // attached to its tab yet (the gutter runs while the editor is built) asks for a few more updates.
    function lspActBulbLines(view, cache) {
        if (!cache.instance || !isLiveInstance(cache.instance)) cache.instance = lspActInstanceForView(view);
        if (!cache.instance) {
            if (!cache.retry && cache.retries < 3) {
                cache.retry = true;
                cache.retries += 1;
                setTimeout(() => {
                    cache.retry = false;
                    if (view.dom.isConnected) {
                        try { view.dispatch({}); } catch (_) {}
                    }
                }, 0);
            }
            return null;
        }
        return runWithInstance(cache.instance, () => {
            const tab = state.openTabs.find(item => isSourceTab(item) && lspActTabShows(item, view));
            if (!tab) return null;
            if (cache.problems !== state.problems || cache.path !== tab.path) {
                cache.problems = state.problems;
                cache.path = tab.path;
                cache.lines = new Map();
                for (const { source, line, severity } of problemsForFile(tab.path)) {
                    if (LSP_ACT_SOURCES.has(source) && cache.lines.get(line) !== 'error') cache.lines.set(line, severity);
                }
            }
            return cache.lines;
        });
    }

    function lspActBulbGutter(cm) {
        if (typeof cm.gutter !== 'function' || typeof cm.GutterMarker !== 'function') return [];
        const Marker = lspActBulbClass(cm);
        const cache = { instance: null, problems: null, path: '', lines: null, retry: false, retries: 0 };
        const severityAt = (view, from) => {
            const lines = lspActBulbLines(view, cache);
            return lines ? lines.get(view.state.doc.lineAt(from).number) || '' : '';
        };
        return [cm.gutter({
            class: 'cs-lsp-bulb-gutter',
            lineMarker: (view, line) => {
                const severity = severityAt(view, line.from);
                return severity ? new Marker(severity) : null;
            },
            lineMarkerChange: update => update.docChanged || update.transactions.length > 0,
            domEventHandlers: {
                mousedown: (view, line, event) => {
                    if (!severityAt(view, line.from)) return false;
                    event.preventDefault();
                    return lspActStart(view, editor => lspActQuickFixes(editor, line.from, true));
                }
            }
        })];
    }

    // lsp.js appends these extensions to every editor whose file has a language server (contract: lspActionExtensionFactories).
    function lspActEditorExtensions(cm) {
        if (!cm || !cm.keymap) return [];
        const keys = cm.keymap.of([
            { key: 'F12', preventDefault: true, run: view => lspActStart(view, editor => lspActGoToTarget(editor, 'definition')) },
            { key: 'Shift-F12', preventDefault: true, run: view => lspActStart(view, lspActFindReferences) },
            { key: 'F2', preventDefault: true, run: view => lspActStart(view, lspActRename) },
            { key: 'Mod-.', preventDefault: true, run: view => lspActStart(view, editor => lspActQuickFixes(editor, editor.state.selection.main.head, false)) }
        ]);
        return [cm.Prec && typeof cm.Prec.high === 'function' ? cm.Prec.high(keys) : keys, lspActBulbGutter(cm)];
    }

    lspActionExtensionFactories.push(lspActEditorExtensions);

    // --- Command palette entries (studioCommandTable in shortcuts.js) ---

    function lspActPaletteAction(action) {
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        if (!view || !lspActContext(view)) {
            flashStatus(tr('codeStudio.lspNotReady', 'No language server is ready for this file.'));
            return;
        }
        view.focus();
        lspActStart(view, action);
    }

    function lspFindReferencesCommand() {
        lspActPaletteAction(lspActFindReferences);
    }

    function lspRenameSymbolCommand() {
        lspActPaletteAction(lspActRename);
    }

    function lspQuickFixCommand() {
        lspActPaletteAction(editor => lspActQuickFixes(editor, editor.state.selection.main.head, false));
    }

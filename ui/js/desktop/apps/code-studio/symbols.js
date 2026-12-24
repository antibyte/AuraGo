    // The symbols of a tab. Everybody who shows some asks symbolsOfTab(tab): the outline, the breadcrumbs, the palette, the rows
    // above the functions and what comes later. The answer is there at once:
    //
    //   the symbols of the language server as long as they fit the text. An edit moves them with their lines until the server has
    //   read the text again, which it is asked to do once nobody has typed for SYMBOL_PAUSE_MS;
    //   otherwise what the scan of the outline finds: without a server, while it starts, when it fails or takes too long.
    //
    // The event "symbols" { tab } says that the server has answered, or that the scan has taken over again. The list is kept
    // while nothing changes, so its entries can be compared. The shape of an entry stands in symbols-model.js.

    const SYMBOL_MODEL = window.CodeStudioSymbolsModel;
    const SYMBOL_PAUSE_MS = 300;
    const SYMBOL_TIMEOUT_MS = 6000;
    // More edits than this between two answers are not followed one by one.
    const SYMBOL_EDITS = 2000;

    function symbolsOfTab(tab) {
        return serverSymbols(tab) || scannedSymbols(tab);
    }

    // The scan reads the whole text, so one result serves until the text changes.
    function scannedSymbols(tab) {
        const known = tab.symbolScan;
        if (known && known.revision === (tab.revision || 0) && known.path === tab.path) return known.symbols;
        const lines = editorValue(tab).split('\n');
        const symbols = SYMBOL_MODEL.completeScan(scanDocumentSymbols(tab), { language: LSP_PROTOCOL ? LSP_PROTOCOL.languageForPath(tab.path) : '', lineText: line => lines[line - 1] });
        tab.symbolScan = { revision: tab.revision || 0, path: tab.path, symbols };
        return symbols;
    }

    // tab.serverSymbols: { path, client, doc, symbols, edits, changed, failed }. doc is the text that the symbols fit once the
    // edits have moved them.
    function serverSymbols(tab) {
        const known = tab.serverSymbols;
        const doc = known && known.path === tab.path ? tabDoc(tab) : null;
        if (!doc) return null;
        if (known.edits.length) {
            const moved = known.edits.reduce((marks, edit) => MARKS.moveMarks(marks, MARKS.lineSteps(edit.changes, edit.doc)).marks, known.symbols);
            const kept = moved === known.symbols ? moved : SYMBOL_MODEL.afterEdit(known.symbols, moved, line => known.doc.line(line).text);
            Object.assign(known, { symbols: kept || [], edits: [], changed: true, failed: known.failed || !kept });
        }
        if (known.doc !== doc) {
            // An editor that was built again holds the same text in another object.
            if (!known.doc.eq(doc)) known.failed = known.changed = true;
            else known.doc = doc;
        }
        return known.changed && (known.failed || lspClientState(LSP_PROTOCOL.languageForPath(tab.path)) !== 'ready') ? null : known.symbols;
    }

    registerEditorExtension('symbols', {
        create: (tab, cm) => cm.EditorView.updateListener.of(update => {
            const known = tab.serverSymbols;
            if (!known || !update.docChanged || update.view !== tab.view) return;
            const { doc } = update.startState;
            if (known.doc !== doc || known.edits.length > SYMBOL_EDITS) known.failed = known.changed = true;
            else known.edits.push({ changes: update.changes, doc });
            known.doc = update.state.doc;
        })
    });

    /* ---- Asking the server ---- */

    function symbolLanguage(tab) {
        const language = isSourceTab(tab) && !tab.problem && LSP_PROTOCOL ? LSP_PROTOCOL.languageForPath(tab.path) : null;
        return language && lspSupports(language, 'documentSymbolProvider') ? language : '';
    }

    function cancelSymbols(tab) {
        clearTimeout(tab.symbolTimer);
        if (tab.symbolAsk) tab.symbolAsk.abort();
        tab.symbolAsk = null;
    }

    // Only for a text that is on screen. Behind the scenes the symbols can wait until somebody looks at them.
    function wantSymbols(tab, delay = 0) {
        cancelSymbols(tab);
        if (!tabIsShown(tab) || !symbolLanguage(tab)) return;
        if (delay) tab.symbolTimer = setTimeout(bind(() => askSymbols(tab)), delay);
        else askSymbols(tab);
    }

    async function askSymbols(tab) {
        const instance = state;
        const { path } = tab;
        const language = symbolLanguage(tab);
        const doc = tabDoc(tab);
        const { client } = lspConnectionOf(instance, language) || {};
        const known = tab.serverSymbols;
        if (!language || !doc) return;
        if (known && known.path === path && known.client === client && !known.changed && !known.edits.length && (known.doc === doc || known.doc.eq(doc))) return;
        const ask = tab.symbolAsk = new AbortController();
        let answer = null;
        let failure = null;
        try {
            answer = await lspRequest(language, 'textDocument/documentSymbol', { textDocument: { uri: LSP_PROTOCOL.uriForPath(path) } }, { timeoutMs: SYMBOL_TIMEOUT_MS, signal: ask.signal });
        } catch (err) {
            failure = err;
        }
        // Another question, another text, another file or no tab any more: this answer belongs to nobody.
        if (tab.symbolAsk !== ask || !isLiveInstance(instance)) return;
        tab.symbolAsk = null;
        runWithInstance(instance, () => {
            if (!state.openTabs.includes(tab) || tab.path !== path) return;
            if (failure) {
                // Nobody asked for this, so nobody hears of it. The scan goes on, and the next edit asks again.
                const old = tab.serverSymbols;
                if (failure.name === 'AbortError' || !old || !(old.changed || old.edits.length)) return;
                old.failed = old.changed = true;
            } else {
                if (tabDoc(tab) !== doc) return;
                tab.serverSymbols = {
                    path, client, doc, edits: [], changed: false, failed: false,
                    symbols: SYMBOL_MODEL.symbolsFromAnswer(answer, { language, lineText: line => (line <= doc.lines ? doc.line(line).text : '') }).filter(symbol => symbol.line <= doc.lines)
                        .map(symbol => Object.assign(symbol, { toLine: Math.max(symbol.line, symbol.endLine) }))
                };
            }
            emit('symbols', { tab });
        });
    }

    on('editor-mount', ({ tab }) => wantSymbols(tab));
    on('file-change', ({ tab }) => wantSymbols(tab, SYMBOL_PAUSE_MS));
    on('lsp', () => state.openTabs.filter(tab => isSourceTab(tab) && tabIsShown(tab)).forEach(tab => {
        const known = tab.serverSymbols;
        if (symbolLanguage(tab)) {
            if (!tab.symbolAsk) wantSymbols(tab);
        } else if (known && known.changed && !known.failed) {
            known.failed = true;
            emit('symbols', { tab });
        }
    }));

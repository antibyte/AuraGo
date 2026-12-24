    // From a name to what stands behind it: its definition (F12, Ctrl+Click), the code that implements it and its type. One
    // target jumps, several open a list at the cursor.

    const PLACES_MODEL = window.CodeStudioPlacesModel;

    const LSP_TARGETS = {
        definition: {
            method: 'textDocument/definition', command: 'lsp-definition',
            none: name => tr('codeStudio.lspDefinitionNone', 'No definition of {{name}} found', { name }),
            outside: name => tr('codeStudio.lspDefinitionOutside', '{{name}} comes from a library outside the workspace', { name })
        },
        implementation: {
            method: 'textDocument/implementation', command: 'lsp-implementation',
            none: name => tr('codeStudio.lspImplementationNone', 'Nothing implements {{name}}', { name }),
            outside: name => tr('codeStudio.lspImplementationOutside', 'Only a library outside the workspace implements {{name}}', { name })
        },
        type: {
            method: 'textDocument/typeDefinition', command: 'lsp-type-definition',
            none: name => tr('codeStudio.lspTypeDefinitionNone', 'No type of {{name}} found', { name }),
            outside: name => tr('codeStudio.lspTypeDefinitionOutside', 'The type of {{name}} comes from a library outside the workspace', { name })
        }
    };

    // The word at the cursor: { name, position }, or null with a notice.
    function lspActSymbolAt(view, offset) {
        const { doc } = view.state;
        const at = offset === undefined ? view.state.selection.main.head : offset;
        const word = view.state.wordAt(at);
        if (!word) {
            flashStatus(tr('codeStudio.lspNoSymbol', 'There is no symbol at the cursor.'));
            return null;
        }
        return { name: doc.sliceString(word.from, word.to), position: CodeStudioLSPProtocol.offsetToPosition(doc, at) };
    }

    // gopls answers with an error where nothing stands that it knows, the others with an empty list.
    function lspActNothingThere(err) {
        return !!err && (err.code === 0 || /no (?:identifier|package|object)|not found/i.test(lspActErrorText(err)));
    }

    // The word follows the text while the server thinks: an answer for an older text would lead to a wrong line.
    async function lspActGoToTarget(view, kind) {
        const target = state;
        const ctx = lspActContext(view);
        const symbol = ctx && lspActSymbolAt(view);
        if (!symbol) return;
        const { method, none, outside: text } = LSP_TARGETS[kind];
        const client = await lspActClient(target, ctx.language);
        if (!client) return;
        const { doc } = view.state;
        let answer = null;
        try {
            answer = await lspActRequest(target, ctx.language, method, { textDocument: { uri: ctx.uri }, position: symbol.position });
        } catch (err) {
            if (!lspActNothingThere(err)) throw err;
        }
        if (!isLiveInstance(target) || view.state.doc !== doc || !view.dom.isConnected) return;
        const { targets, outside } = PLACES_MODEL.targetsFromAnswer(answer, uri => CodeStudioLSPProtocol.pathForUri(uri));
        const here = ({ path, line }) => path === ctx.path && line === symbol.position.line;
        const others = targets.length > 1 ? targets.filter(place => !here(place)) : targets;
        if (!others.length) {
            runWithInstance(target, () => flashStatus((outside ? text : none)(symbol.name), 4000));
            return;
        }
        if (others.length > 1) return runWithInstance(target, () => lspActChoosePlace(view, others, commandLabel(LSP_TARGETS[kind].command)));
        if (here(others[0])) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspTargetHere', 'The cursor is already there.')));
            return;
        }
        return runWithInstance(target, () => lspActOpenLocation(others[0].path, others[0].line, others[0].character));
    }

    // A list of places at the cursor, each with its line of code. places: [{ path, line, character }]
    async function lspActChoosePlace(view, places, label, anchor) {
        const target = state;
        const shown = places.slice(0, LSP_ACT_MAX_MENU);
        const groups = Array.from(new Set(shown.map(place => place.path)), path => ({
            path, items: shown.filter(place => place.path === path).map(place => ({ ...place, endLine: place.line, endCharacter: place.character, preview: null }))
        }));
        const { doc } = view ? view.state : {};
        await lspActFillPreviews(target, groups);
        if (!isLiveInstance(target) || (view && (!view.dom.isConnected || view.state.doc !== doc))) return;
        runWithInstance(target, () => {
            const items = groups.flatMap(({ path, items: rows }) => rows.map(({ line, character, preview }) => ({
                label: preview ? (preview.before + preview.match + preview.after).trim() : searchResultLabel(path), hint: `${searchResultLabel(path)}:${line + 1}`, badge: path,
                run: () => lspActOpenLocation(path, line, character)
            })));
            if (places.length > shown.length) items.push({ type: 'separator' }, { label: lspActMoreText(places.length - shown.length), disabled: true });
            openMenu(anchor || lspActAnchor(view, view.state.selection.main.head), items, { className: 'cs-lsp-places', label, enter: true, returnFocus: view ? view.contentDOM : undefined });
        });
    }

    /* ---- Commands ---- */

    // Why the language server of the open file cannot do something now, '' when it can. One that sleeps wakes up for it.
    function lspWhyNot(provider) {
        const tab = activeTab();
        const language = isSourceTab(tab) && !tab.problem && LSP_PROTOCOL ? LSP_PROTOCOL.languageForPath(tab.path) : '';
        if (!language) return tr('codeStudio.lspNoneForFile', 'There is no language server for this kind of file');
        if (!editorSettings().codeIntelligence) return tr('codeStudio.lspSwitchedOff', 'Code intelligence is switched off in the settings');
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        const conn = lspConnectionOf(state, language);
        const now = lspClientState(language);
        if (now === 'ready') return lspSupports(language, provider) ? '' : tr('codeStudio.lspCannot', '{{server}} cannot do this', { server: LSP_SERVER_NAMES[language] });
        if (now === 'off' && conn && conn.client) return '';
        return tr('codeStudio.lspStatus', '{{server}}: {{state}}', { server: LSP_SERVER_NAMES[language], state: lspStateText(now, conn) });
    }

    const lspGoCommand = kind => lspActPaletteAction(view => lspActGoToTarget(view, kind));

    registerStudioCommands('go', [
        ['lsp-definition', () => tr('codeStudio.lspDefinition', 'Go to Definition'), {
            icon: 'definition', shortcut: 'F12', scope: 'editor', needsFile: true, when: () => !lspWhyNot('definitionProvider'), why: () => lspWhyNot('definitionProvider'), run: () => lspGoCommand('definition')
        }],
        ['lsp-implementation', () => tr('codeStudio.lspImplementation', 'Go to Implementation'), {
            icon: 'implementation', shortcut: 'Ctrl+F12', scope: 'text', needsFile: true, when: () => !lspWhyNot('implementationProvider'), why: () => lspWhyNot('implementationProvider'), run: () => lspGoCommand('implementation')
        }],
        ['lsp-type-definition', () => tr('codeStudio.lspTypeDefinition', 'Go to Type Definition'), {
            icon: 'type-definition', needsFile: true, when: () => !lspWhyNot('typeDefinitionProvider'), why: () => lspWhyNot('typeDefinitionProvider'), run: () => lspGoCommand('type')
        }]
    ]);

    // For the menu of the code. A click beside the selection means the word below the mouse.
    function lspContextItems(event) {
        const tab = activeTab();
        const view = isSourceTab(tab) ? editorViewsOf(tab).find(item => item.dom.contains(event.target)) : null;
        const ids = ['lsp-definition', 'lsp-implementation', 'lsp-type-definition', 'lsp-references', 'lsp-call-hierarchy'].filter(id => (id === 'lsp-references' ? !lspWhyNot('referencesProvider') : commandAvailable(id)));
        if (!view || !ids.length) return [];
        const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (at !== null && !view.state.selection.ranges.some(({ from, to }) => from <= at && to >= at)) view.dispatch({ selection: { anchor: at } });
        tab.focusedView = view;
        return [...ids.map(id => ({ id, label: commandLabel(id), icon: commandTable.get(id).icon, shortcut: commandTable.get(id).shortcut, action: bind(() => runCommand(id)) })), { separator: true }];
    }

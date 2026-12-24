    // A selection that grows with the structure of the code and shrinks again: the word, what is in the quotes or brackets,
    // these with their signs, the expression, the statement, the block, the whole file. Every caret grows on its own.

    const EXPAND_MODEL = window.CodeStudioExpandModel;
    const EXPAND_TEXT = 20000; // characters around the selection that are read where there is no syntax tree
    const EXPAND_KEYS = { more: 'Shift-Alt-ArrowRight', less: 'Shift-Alt-ArrowLeft' };
    const EXPAND_KEYS_MAC = { more: 'Cmd-Ctrl-Shift-ArrowRight', less: 'Cmd-Ctrl-Shift-ArrowLeft' };

    const grownSelections = new WeakMap(); // by editor: { now, before: [selections] }

    function growRange(cm, editorState, range) {
        const { doc } = editorState;
        const { from, to } = range;
        const word = from === to ? editorState.wordAt(range.head) : null;
        if (word) return word;
        const text = { offset: Math.max(0, from - EXPAND_TEXT), from, to };
        text.text = doc.sliceString(text.offset, Math.min(doc.length, to + EXPAND_TEXT));
        const candidates = [EXPAND_MODEL.lineRange(text) || [0, doc.length], [0, doc.length]];
        const wide = editorState.wordAt(from);
        if (wide && wide.to >= to) candidates.push([wide.from, wide.to]);
        const tree = cm.syntaxTree(editorState);
        if (tree.length) {
            // Both sides: the caret between "(" and "a" belongs to both.
            for (const side of from === to ? [1, -1] : [1]) {
                for (let node = tree.resolveInner(from, side); node; node = node.parent) {
                    if (node.to < to) continue;
                    // The block of a Python statement begins with its colon.
                    const from = node.name === 'Body' && node.firstChild && node.firstChild.name === ':' && node.firstChild.nextSibling ? node.firstChild.nextSibling.from : node.from;
                    candidates.push([from, node.to]);
                    // Only the text of small pieces is read for quotes; brackets are nodes of their own.
                    const { firstChild, lastChild } = node;
                    const inner = firstChild && lastChild && firstChild.to <= lastChild.from && 1 === firstChild.to - firstChild.from && 1 === lastChild.to - lastChild.from;
                    if (inner || (!firstChild && node.to - node.from < EXPAND_TEXT) || /String/.test(node.name)) {
                        const inside = EXPAND_MODEL.insideOf(doc.sliceString(node.from, node.to), 0, node.to - node.from);
                        if (inside) candidates.push(inside.map(place => place + node.from));
                    }
                }
            }
        } else candidates.push(...EXPAND_MODEL.textRanges(text));
        const next = EXPAND_MODEL.nextRange([from, to], candidates);
        return next ? cm.EditorSelection.range(next[0], next[1]) : range;
    }

    function expandSelection(cm, view) {
        const { selection } = view.state;
        const next = cm.EditorSelection.create(selection.ranges.map(range => growRange(cm, view.state, range)), selection.mainIndex);
        if (next.eq(selection)) return true;
        const grown = grownSelections.get(view);
        const before = grown && grown.now.eq(selection) ? grown.before : [];
        view.dispatch({ selection: next, userEvent: 'select' }); // Without scrolling: the start of a long function may be far away.
        grownSelections.set(view, { now: view.state.selection, before: [...before, selection] });
        return true;
    }

    function shrinkSelection(view) {
        const grown = grownSelections.get(view);
        if (!grown || !grown.before.length || !grown.now.eq(view.state.selection)) return true;
        const back = grown.before[grown.before.length - 1];
        view.dispatch({ selection: back, scrollIntoView: true, userEvent: 'select' });
        grownSelections.set(view, { now: view.state.selection, before: grown.before.slice(0, -1) });
        return true;
    }

    const expandKeys = onceForEditor(cm => cm.Prec.high(cm.keymap.of([
        { key: EXPAND_KEYS.more, mac: EXPAND_KEYS_MAC.more, preventDefault: true, run: view => expandSelection(cm, view) },
        { key: EXPAND_KEYS.less, mac: EXPAND_KEYS_MAC.less, preventDefault: true, run: view => shrinkSelection(view) }
    ])));

    // The selection of an earlier text says nothing about this one.
    registerEditorExtension('expand-selection', {
        create: (_tab, cm) => [expandKeys(cm), cm.EditorView.updateListener.of(update => { if (update.docChanged) grownSelections.delete(update.view); })]
    });

    function runInFocusedEditor(run) {
        const view = focusedEditorView(activeTab());
        if (!view || !view.state || !state.cmModule) return;
        view.focus();
        run(view);
    }

    registerStudioCommands('edit', [
        ['expand-selection', () => tr('codeStudio.expandSelection', 'Expand selection'), {
            icon: 'expand-selection', shortcut: 'Shift+Alt+Right', mac: 'Ctrl+Control+Shift+Right', scope: 'editor', needsFile: true, words: ['grow selection', 'smart select', 'auswahl vergrößern'],
            run: () => runInFocusedEditor(view => expandSelection(state.cmModule, view))
        }],
        ['shrink-selection', () => tr('codeStudio.shrinkSelection', 'Shrink selection'), {
            icon: 'shrink-selection', shortcut: 'Shift+Alt+Left', mac: 'Ctrl+Control+Shift+Left', scope: 'editor', needsFile: true, words: ['smart select', 'auswahl zurück'],
            run: () => runInFocusedEditor(view => shrinkSelection(view))
        }]
    ]);

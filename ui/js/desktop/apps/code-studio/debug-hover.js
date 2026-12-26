    // The value under the pointer while the program stands still. Package D4. debug-names-model.js says whether reading the text
    // there changes nothing: f(), x = 1 and a + b ask nobody. Of the names that are left only those that mean the same at the stop:
    // the i of another function has another value. What the Debug view has loaded is shown without a question.
    //   debugValueAt(tab, view, pos, side) -> Promise({ from, to, name, item }) or null
    //   debugHoverCard(found, changed) -> { element, dispose() }     the value as a tree, and a button that watches it
    //
    // Whether a question of the debugger may run code of the program is up to the debugger. js-debug refuses it, Delve reads the
    // memory. debugpy runs properties and __repr__ of Python, as it does for the variables of the view.

    const DEBUG_HOVER_MS = 300;

    // The debugger answers with a sentence when there is nothing of that name. That is no reason to say anything.
    async function debugValueAt(tab, view, pos, side = 0) {
        const places = debugPlaces();
        if (!places || places.late || tabOfDebugFrame(places.frame) !== tab || !view.state) return null;
        const { doc, selection } = view.state;
        if (isHugeText(doc)) return null;
        const at = debugStopPlace(tab, view, places);
        const tree = debugSyntaxAt(view, doc.lineAt(pos).to);
        if (!tree || !at.tree || !at.line) return null;
        const { main } = selection;
        const found = DEBUG_NAMES.readOnlyAt({ tree, doc, pos, side, selection: main.empty ? null : { from: main.from, to: main.to } });
        if (!found || !DEBUG_NAMES.isSameVariable({ tree, doc, language: at.language, name: found.parts[0].name, a: found.from, b: at.place.pos })) return null;
        const instance = state;
        const { program, stops, frame } = places;
        const sheet = debugSheet(program);
        const known = debugValuesAreHere(sheet, places).values ? DEBUG_INLINE.knownValue(sheet.values, found.parts) : null;
        const answer = known ? { ok: true, value: known.item } : await program.evaluate(found.text, { context: 'hover', frame });
        const now = isLiveInstance(instance) ? runWithInstance(instance, debugPlaces) : null;
        if (!answer.ok || !now || now.late || now.program !== program || now.stops !== stops || now.frame !== frame || view.state.doc !== doc) return null;
        return { ...found, name: found.text, item: answer.value, program };
    }

    function debugHoverCard({ name, item, program }, changed) {
        const element = document.createElement('div');
        element.className = 'cs-debug-hover';
        const body = document.createElement('div');
        body.className = 'cs-debug-hover-value';
        const watch = studioButton('cs-iconbtn', () => addWatch(name));
        watch.innerHTML = csIcon('watch', 15);
        watch.title = tr('codeStudio.debugWatchThis', 'Watch');
        watch.setAttribute('aria-label', watch.title);
        element.append(body, watch);
        const tree = renderVariableTree(body, item, { program, name, open: true, scroller: body, label: debugMark(name), changed });
        return { element, focus: tree.focus, dispose: tree.dispose };
    }

    const debugHoverParts = onceForEditor(cm => ({ hide: cm.StateEffect.define() }));

    registerEditorExtension('debug-hover', {
        order: 8,
        create(tab, cm) {
            const { hide } = debugHoverParts(cm);
            const card = bind((found, view) => {
                const { element, dispose } = debugHoverCard(found, () => view.requestMeasure()); // Another height moves it.
                debugPlaceDesk().hovers = true;
                return { dom: element, destroy: dispose };
            });
            const show = bind((view, pos, side) => debugValueAt(tab, view, pos, side).then(found => found && { pos: found.from, end: found.to, above: true, create: own => card(found, own) }));
            return [
                // Above what the language server says of the same name.
                cm.Prec.high(cm.hoverTooltip(show, { hoverTime: DEBUG_HOVER_MS, hideOnChange: true, hideOn: transaction => transaction.effects.some(effect => effect.is(hide)) })),
                // A finger has no hover. The caret goes there as always, and the value stands beside it.
                cm.EditorView.domEventHandlers({ click: bind((event, view) => {
                    if (event.pointerType === 'touch' && debugPlaces()) showDebugValueAt(tab, view, view.posAtCoords({ x: event.clientX, y: event.clientY }), { focus: false });
                    return false;
                }) })
            ];
        }
    });

    async function showDebugValueAt(tab, view, pos, options = {}) {
        if (pos === null) return false;
        const instance = state;
        const found = await debugValueAt(tab, view, pos);
        return !!found && isLiveInstance(instance) && runWithInstance(instance, () => openDebugValue(tab, view, found, options));
    }

    function openDebugValue(tab, view, found, options) {
        if (!editorViewsOf(tab).includes(view)) return false;
        const { left, bottom } = view.coordsAtPos(found.from) || {};
        if (left === undefined) return false;
        let card = null;
        let handle = null;
        handle = openPopover({ x: left, y: bottom + 2 }, () => {
            card = debugHoverCard(found, () => { if (handle) handle.reposition(); });
            return card.element;
        }, { label: debugMark(found.name), className: 'cs-debug-hover-box', focus: false, onClose: () => card && card.dispose() });
        if (handle && options.focus !== false) card.focus();
        debugPlaceDesk().hoverCard = handle;
        return true;
    }

    registerStudioCommands('debug', [
        ['debug-value-here', () => tr('codeStudio.debugValueHere', 'Show the value at the cursor'), {
            icon: 'variables', words: ['inspect value', 'hover value', 'evaluate selection', 'wert anzeigen', 'variable anzeigen'],
            why: () => debugWaitText() || tr('codeStudio.debugValueElsewhere', 'The program is paused in another file'), when: () => !!debugPlaces() && !debugPlaces().late && activeTab() === tabOfDebugFrame(debugPlaces().frame),
            async run() {
                const tab = activeTab();
                const view = focusedEditorView(tab);
                const say = bind(flashStatus);
                const shown = view && view.state && await showDebugValueAt(tab, view, view.state.selection.main.head);
                if (!shown) say(tr('codeStudio.debugNoValueHere', 'No value can be read here'));
            }
        }]
    ]);

    // One step further it would be the value of before.
    onDebugPlace(() => {
        const desk = debugPlaceDesk();
        if (desk.hoverCard) desk.hoverCard.close();
        if (desk.hovers) state.openTabs.filter(tabIsShown).flatMap(editorViewsOf).forEach(view => view.dispatch({ effects: debugHoverParts().hide.of(null) }));
        desk.hoverCard = desk.hovers = null;
    });

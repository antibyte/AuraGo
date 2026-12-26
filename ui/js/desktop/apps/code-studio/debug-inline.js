    // Values behind the code while the program stands still. Package D4. Nothing here ever asks the debugger: what the Debug view has
    // loaded is all there is, so with that view closed there are none. debug-names-model.js finds the names in the text,
    // debug-inline-model.js decides which value stands where, and the rules for secrets are those of the view.
    //   debugValueRows() -> [row]          for the settings, see settingsSections(). The setting is `debugValues`, at first on
    //   debugValuesArrived(sheet)          the rows of the view were drawn, see drawDebugTree()
    //   debugSyntaxAt(view, pos) -> tree or null       the syntax tree up to there, or null while it is still being read
    //   debugValuesAreShown(ms) -> bool    a held key can go on: the values of this stop, ms ago, stand there, or it is not worth the wait
    //   shownDebugValue(node) -> { text, type, covered, changed }     as it may be shown in the code: a value somebody has
    //                                      uncovered in the view stays covered here
    //
    // One step changes the values twice or three times, as they come in. Until those of the new stop are here the old ones stay,
    // and after 200 ms they are pale (data-debug-late of debug-line.js while it runs, data-debug-old when it stands somewhere else).

    const DEBUG_NAMES = window.CodeStudioDebugNamesModel;
    const DEBUG_INLINE = window.CodeStudioDebugInlineModel;
    const DEBUG_VALUES_LINE = 200;      // no values behind longer lines
    const DEBUG_VALUES_ROOM = 72;       // pixels; with less there is nothing to read
    const DEBUG_VALUES_GAP = 22;
    const DEBUG_SYNTAX_MS = 12;         // at once, for a tree that is not read so far
    const DEBUG_SYNTAX_EVERY = 30;
    const DEBUG_SYNTAX_TRIES = 150;
    const DEBUG_EDITED_MS = 200;
    const DEBUG_HELD_MS = 60;           // a held key does not wait longer for them. Over a slow line it would crawl
    const DEBUG_WHOLE_MS = 250;         // so long the values of the last stop stay while only some of the new ones are here

    /* ---- In the editor ---- */

    const debugValueParts = onceForEditor(cm => {
        const show = cm.StateEffect.define(); // [{ line, values, room }]

        class DebugValuesWidget extends cm.WidgetType {
            constructor(values, room) {
                super();
                Object.assign(this, { values, room, look: JSON.stringify(values) });
            }

            eq(other) { return other.look === this.look; }

            // Without a size of its own it never moves the text nor breaks its line.
            toDOM() {
                const place = document.createElement('span');
                place.className = 'cs-debug-values';
                place.setAttribute('aria-hidden', 'true'); // The same values are in the view, where they can be read one by one.
                const box = document.createElement('span');
                fitDebugValues(place, box, this.room);
                this.values.forEach(({ label, text, changed, title }) => {
                    const pill = document.createElement('span');
                    pill.className = 'cs-debug-value';
                    pill.classList.toggle('is-changed', changed);
                    pill.title = title;
                    pill.append(Object.assign(document.createElement('span'), { textContent: `${label} = ` }), text);
                    box.append(pill);
                });
                place.append(box);
                return place;
            }

            ignoreEvent() { return true; }
        }

        const lineLook = cm.Decoration.line({ class: 'has-debug-values' });
        const drawn = (lines, doc) => cm.Decoration.set(lines.filter(({ line }) => line <= doc.lines).flatMap(({ line, values, room }) => {
            const { from, to } = doc.line(line);
            return [lineLook.range(from), cm.Decoration.widget({ widget: new DebugValuesWidget(values, room), side: 1 }).range(to)];
        }));
        const field = cm.StateField.define({
            create: () => cm.Decoration.none,
            update(value, transaction) {
                let next = transaction.docChanged ? value.map(transaction.changes) : value;
                transaction.effects.forEach(effect => { if (effect.is(show)) next = drawn(effect.value, transaction.newDoc); });
                return next;
            },
            provide: own => cm.EditorView.decorations.from(own)
        });
        return { show, field };
    });

    function fitDebugValues(place, box, room) {
        place.classList.toggle('is-away', room === 0);
        box.style.maxWidth = room > 0 ? room + 'px' : '';
    }

    registerSwitchedExtension('debug-values', 'debugValues', {
        order: 92,
        create: (tab, cm) => [
            debugValueParts(cm).field,
            cm.EditorView.updateListener.of(bind(update => {
                if (!debugPlaces()) return;
                if (update.docChanged) drawDebugValuesSoon(DEBUG_EDITED_MS);
                else if (editorMoved(update) || update.viewportChanged) measureDebugValues(update.view);
            }))
        ]
    });

    // The lines on the page have a real end; for the others it is known from the number of their letters.
    function measureDebugValues(view) {
        const field = view.state.field(debugValueParts().field, false);
        if (!field || !field.size) return;
        view.requestMeasure({
            key: 'debug-values',
            read: () => {
                const { right } = visibleCode(view, true);
                return Array.from(view.contentDOM.querySelectorAll('.cs-debug-values'), place => [place, debugValuesRoom(view, (right - place.getBoundingClientRect().left) / view.scaleX)]);
            },
            write: rooms => rooms.forEach(([place, room]) => fitDebugValues(place, place.firstElementChild, room))
        });
    }

    // 0: hide them. -1: as wide as they are, the page can be moved to them.
    function debugValuesRoom(view, left) {
        const room = Math.floor(left - DEBUG_VALUES_GAP - 8);
        return room >= DEBUG_VALUES_ROOM ? room : view.lineWrapping ? 0 : -1;
    }

    /* ---- Which values ---- */

    const NO_EYE = { uncovered: new Set() };

    function shownDebugValue(node) {
        const { text, covered } = DEBUG_VALUES.shownOf(NO_EYE, { ...node, shown: null });
        return { text, covered, type: node.item.shown.type, changed: node.changed, name: node.name };
    }

    // The values of the sheet are those of the chosen frame at this stop, and not those of the step before.
    function debugValuesAreHere(sheet, places) {
        const { program, frame, stops } = places;
        const { values, watch, round, known, place } = sheet;
        const own = [stops, frame.session, frame.thread, frame.index].join(' ') + ' ';
        const here = known === round && round.startsWith(own) && program.stops === stops;
        const isNow = tree => here && tree.stop === stops && tree.place === place;
        return { values: isNow(values), watch: isNow(watch) };
    }

    // The parts of a structure come after it. Drawn one by one they would jump in at every step.
    function debugValuesAreWhole({ values }) {
        return values.roots.every(path => values.nodes.get(path).fresh) && !DEBUG_VALUES.toLoad(values).length && ![...values.nodes.values()].some(node => node.busy);
    }

    // (syntaxTree() can still give the shorter tree of a moment ago when this one is already there.)
    const debugSyntaxAt = (view, pos) => state.cmModule.ensureSyntaxTree(view.state, pos, DEBUG_SYNTAX_MS);

    const debugLanguageOf = program => (program.adapter === 'go' ? 'go' : program.adapter === 'python' ? 'python' : 'js');

    // Where the chosen frame is in the text as it is now: { tree, doc, language, line, place }, place from placeOf() in
    // debug-names-model.js. Its line is 0 without one, and the tree null while the text is still being read.
    function debugStopPlace(tab, view, places) {
        const { doc } = view.state;
        const { program, frame } = places;
        const mark = debugMarkOf(tab, places);
        const line = mark ? mark.line : debugFrameLine(tab, frame).line;
        if (!line || line > doc.lines || isHugeText(doc)) return { line: 0, tree: null };
        const tree = debugSyntaxAt(view, doc.line(line).to);
        const known = tab.debugStopPlace;
        if (!tree || (known && known.doc === doc && known.tree === tree && known.line === line && known.frame === frame)) return tree ? known : { line, tree };
        const about = { tree, doc, language: debugLanguageOf(program), line };
        tab.debugStopPlace = { ...about, frame, uses: null, place: DEBUG_NAMES.placeOf({ ...about, column: mark && mark.edited ? 0 : frame.column, name: frame.name }) };
        return tab.debugStopPlace;
    }

    // null: later, the text is still being read.
    function debugValueLines(tab, view, places, sheet, fresh) {
        const at = debugStopPlace(tab, view, places);
        if (!at.line) return [];
        if (!at.tree) return null;
        const { doc, line: stop } = at;
        const uses = at.uses || (at.uses = DEBUG_NAMES.usesUpTo(at));
        const find = parts => { const node = DEBUG_INLINE.knownValue(sheet.values, parts); return node && shownDebugValue(node); };
        const watches = !fresh.watch ? [] : sheet.watch.roots.map(path => sheet.watch.nodes.get(path)).filter(node => node.item && node.fresh && !node.note).map(node => ({ ...shownDebugValue(node), name: node.name }));
        const { room } = inlineRoom(view, minimapWidth(view));
        return DEBUG_INLINE.placeValues({ uses, stop, find, watches }).filter(own => doc.line(own.line).length <= DEBUG_VALUES_LINE).map(own => ({
            line: own.line, room: debugValuesRoom(view, room - lettersWide(doc.line(own.line).text, view.state.tabSize) * view.defaultCharacterWidth),
            values: own.values.map(({ label, text, changed, from }) => ({
                label: debugMark(label), text: debugMark(text), changed, title: `${debugMark(label + (from.type ? `: ${from.type}` : ''))}\n${debugMark(from.text.slice(0, DEBUG_TITLE))}`
            }))
        }));
    }

    // In columns: a tab goes to the next stop, and the letters of Chinese or Japanese are twice as wide.
    function lettersWide(text, tabSize) {
        let columns = 0;
        for (const letter of text) columns += letter === '\t' ? tabSize - columns % tabSize : /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]|\p{Extended_Pictographic}/u.test(letter) ? 2 : 1;
        return columns;
    }

    function drawDebugValues() {
        const desk = debugPlaceDesk();
        cancelAnimationFrame(desk.valuesFrame);
        clearTimeout(desk.valuesTimer);
        desk.valuesFrame = desk.valuesTimer = 0;
        const parts = debugValueParts();
        const { places } = desk;
        if (!parts) return;
        const tab = places && editorSettings().debugValues ? tabOfDebugFrame(places.frame) : null;
        if (desk.valuesTab && desk.valuesTab !== tab) putDebugValues(desk.valuesTab, []);
        desk.valuesTab = tab;
        const [view] = tab ? editorViewsOf(tab) : [];
        if (!view || places.late) return;
        const sheet = debugSheet(places.program);
        const fresh = debugValuesAreHere(sheet, places);
        if (!fresh.values) {
            // They are on their way as long as the view asks for them. Without it those of the last stop would stay for ever.
            if (desk.valuesOf !== places && !debugValuesCome()) putDebugValues(tab, []);
            return;
        }
        if (desk.valuesOf !== places && !debugValuesAreWhole(sheet)) {
            if (desk.valuesWait !== places) Object.assign(desk, { valuesWait: places, valuesSince: performance.now() });
            const wait = desk.valuesSince + DEBUG_WHOLE_MS - performance.now();
            if (wait > 0) {
                drawDebugValuesSoon(wait);
                return;
            }
        }
        const lines = debugValueLines(tab, view, places, sheet, fresh);
        if (!lines) {
            if (desk.valuesRead !== places) Object.assign(desk, { valuesRead: places, valuesTries: 0 });
            if (desk.valuesTries++ < DEBUG_SYNTAX_TRIES) drawDebugValuesSoon(DEBUG_SYNTAX_EVERY); // A text without a language has no tree at all.
            return;
        }
        desk.valuesOf = places;
        markOldDebugValues(false);
        putDebugValues(tab, lines);
    }

    const debugValuesCome = () => editorSettings().debugValues && debugViewIsShown() && sectionIsOpen('debug-variables');

    function debugValuesAreShown(ms) {
        const { valuesOf, places } = debugPlaceDesk();
        return valuesOf === places || ms > DEBUG_HELD_MS || !debugValuesCome();
    }

    // Whoever sees a value beside the gold line takes it for one of that line.
    function markOldDebugValues(old) {
        const desk = debugPlaceDesk();
        const root = studioRoot();
        if (old && desk.valuesOld) return;
        clearTimeout(desk.valuesOld);
        desk.valuesOld = old ? setTimeout(bind(() => root.toggleAttribute('data-debug-old', true)), DEBUG_RUNS_MS) : 0;
        if (!old && root) root.removeAttribute('data-debug-old');
    }

    function putDebugValues(tab, lines) {
        const { show, field } = debugValueParts();
        const look = JSON.stringify(lines);
        editorViewsOf(tab).forEach(view => {
            const now = view.state.field(field, false);
            if (!now || (!lines.length && !now.size) || (view.csDebugValues && view.csDebugValues.look === look && view.csDebugValues.drawn === now)) return;
            view.dispatch({ effects: show.of(lines) });
            view.csDebugValues = { look, drawn: view.state.field(field) };
            measureDebugValues(view);
        });
        // A tab behind the others keeps its state, and with it what stood in it.
        const rest = !tab.view && tab.editorSnapshot && tab.editorSnapshot.state;
        if (rest && rest.field(field, false) && rest.field(field).size) tab.editorSnapshot.state = rest.update({ effects: show.of([]) }).state;
    }

    function drawDebugValuesSoon(wait = 0) {
        if (!debugPlaces()) return;
        const desk = debugPlaceDesk();
        if (wait) {
            clearTimeout(desk.valuesTimer);
            desk.valuesTimer = setTimeout(bind(drawDebugValues), wait);
        } else if (!desk.valuesFrame) desk.valuesFrame = requestAnimationFrame(bind(drawDebugValues));
    }

    // In the same frame as the rows of the view: both show the step at once.
    function debugValuesArrived() {
        if (debugPlaces()) drawDebugValues();
    }

    onDebugPlace(places => {
        const desk = debugPlaceDesk();
        const parts = debugValueParts();
        if (!parts) return;
        if (!places) {
            if (desk.valuesTab) putDebugValues(desk.valuesTab, []);
            desk.valuesTab = desk.valuesOf = null;
            markOldDebugValues(false);
        } else if (!places.late) {
            markOldDebugValues(true);
            drawDebugValuesSoon();
        }
    });
    on('editor-mount', ({ tab }) => { if (debugPlaces() && tab === tabOfDebugFrame(debugPlaces().frame)) drawDebugValuesSoon(); });
    on('settings', ({ source }) => { if (source === 'editor') drawDebugValuesSoon(); });

    /* ---- Settings ---- */

    function debugValueRows() {
        return [settingRow('debugValues', {
            label: tr('codeStudio.settingsDebugValues', 'Show values in the code'),
            hint: tr('codeStudio.settingsDebugValuesHint', 'While a program is paused, what its variables hold stands behind the lines. The values are those that the Debug view has loaded.'),
            words: ['debugger', 'debuggen', 'variables', 'variablen', 'inline values', 'werte']
        }, switchSetting())];
    }

    registerStudioCommands('debug', [
        ['debug-values', () => tr('codeStudio.debugValues', 'Values in the code while debugging'), {
            icon: 'inlay-hints', checked: () => editorSettings().debugValues, run: () => updateEditorSettings({ debugValues: !editorSettings().debugValues })
        }]
    ]);

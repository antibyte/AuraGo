    // Signs beside the line numbers. They are drawn from the marks of a source, see editor-marks.js. Both lanes are always
    // there, so the text does not move when the first sign appears:
    //
    //   signs   left of the number, together with the dots of the problems: breakpoints, tests, findings of a review
    //   bar     right of the number, in front of the folding signs: changes
    //
    //   registerGutterSign('breakpoint', { lane: 'signs', order: 10,          a line shows the sign with the lowest order
    //       sign: (mark, tab) => ({ tone, icon, text, title, kind }) or null, without it a dot (or bar) in the tone of the mark
    //       press({ tab, view, line, mark, event }) { ... },                  a click; mark is null on a line without a sign
    //       menu({ tab, view, line, mark, event }) { ... },                   the right button
    //       offer: tab => 'Set a breakpoint' });                              for empty lines: title of the pale sign at the pointer
    //
    // Everything a sign shows is in its mark: setEditorMarks() with a changed mark draws it again. Looks are in
    // code-studio-marks.css: .cs-gutter-sign[data-sign="breakpoint"][data-kind="log"], data-edited, data-edge="first last".

    const gutterSignTable = new Map();

    function registerGutterSign(source, definition) {
        return registerExtensionPoint(gutterSignTable, 'gutter sign', source, { lane: 'signs', order: 100, ...definition, source }, []);
    }

    const gutterSignClass = onceForEditor(cm => class CodeStudioSign extends cm.GutterMarker {
        constructor(shown) {
            super();
            this.shown = shown;
            this.elementClass = 'has-sign';
            this.look = JSON.stringify(shown);
        }

        eq(other) {
            return other.look === this.look;
        }

        toDOM() {
            const { source, tone, icon, text, title, kind, edited, edge } = this.shown;
            const element = document.createElement('span');
            element.className = 'cs-gutter-sign';
            Object.assign(element.dataset, { sign: source, edge });
            if (tone) element.dataset.csTone = tone;
            if (kind) element.dataset.kind = kind;
            if (edited) element.dataset.edited = '';
            if (title) element.title = title;
            if (icon) element.innerHTML = csIcon(icon, 14);
            if (text) element.textContent = text;
            return element;
        }
    });

    // One lane for one editor, also for one that is no tab: tab is what the functions of a sign get then.
    function gutterLane(cm, tab, lane) {
        const entries = byExtensionOrder(gutterSignTable).filter(entry => entry.lane === lane);
        if (!entries.length && lane !== 'signs') return [];
        const Sign = gutterSignClass(cm);
        const ask = (entry, name, ...args) => callExtension(`${name}() of gutter sign "${entry.source}"`, entry[name], null, ...args);
        const signAt = bind((editorState, line) => {
            for (const entry of entries) {
                for (const mark of MARKS.marksAt(editorMarks(editorState, entry.source), line)) {
                    const look = entry.sign ? ask(entry, 'sign', mark, tab) : {};
                    if (look) return { entry, mark, look };
                }
            }
            return null;
        });
        const lineOf = (view, block) => view.state.doc.lineAt(block.from).number;
        const offering = () => entries.find(entry => ask(entry, 'offer', tab));
        // The sign of the line answers, without a function of its own the one that offers something on every line.
        const answer = name => bind((view, block, event) => {
            const line = lineOf(view, block);
            const found = signAt(view.state, line);
            const own = found && found.entry[name] ? found.entry : null;
            const entry = own || offering();
            if (!entry || !entry[name]) return false;
            event.preventDefault();
            event.stopPropagation();
            ask(entry, name, { tab, view, line, mark: own ? found.mark : null, event });
            return true;
        });
        const elementAt = event => event.target.closest('.cm-gutterElement');
        const withdraw = element => {
            delete element.dataset.offer;
            element.removeAttribute('title');
        };
        return cm.gutter({
            class: `cs-gutter-lane cs-gutter-${lane}`,
            renderEmptyElements: entries.some(entry => entry.offer),
            lineMarker(view, block) {
                const line = lineOf(view, block);
                const found = signAt(view.state, line);
                if (!found) return null;
                const { entry, mark, look } = found;
                const edge = [line === mark.line ? 'first' : '', line === mark.toLine ? 'last' : ''].filter(Boolean).join(' ');
                return new Sign({ source: entry.source, tone: look.tone || mark.tone, icon: look.icon, text: look.text, title: look.title, kind: look.kind, edited: !!mark.edited, edge });
            },
            lineMarkerChange: update => entries.some(({ source }) => editorMarks(update.startState, source) !== editorMarks(update.state, source)),
            domEventHandlers: {
                mousedown(view, _block, event) {
                    event.preventDefault(); // The editor keeps the focus.
                    return true;
                },
                click: answer('press'),
                contextmenu: answer('menu'),
                mouseover: bind((_view, _block, event) => {
                    const element = elementAt(event);
                    if (!element || element.classList.contains('has-sign') || element.dataset.offer) return false;
                    const entry = offering();
                    if (!entry) return false;
                    element.dataset.offer = entry.source;
                    element.title = ask(entry, 'offer', tab);
                    return false;
                }),
                mouseout(_view, _block, event) {
                    const element = elementAt(event);
                    if (element && element.dataset.offer && !element.contains(event.relatedTarget)) withdraw(element);
                    return false;
                }
            }
        });
    }

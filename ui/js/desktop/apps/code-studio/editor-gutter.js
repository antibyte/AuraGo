    // Signs beside the line numbers. They are drawn from the marks of a source, see editor-marks.js. Both lanes are always
    // there, so the text does not move when the first sign appears:
    //
    //   signs   left of the number, together with the dots of the problems: breakpoints, tests, findings of a review
    //   bar     right of the number, in front of the folding signs: changes
    //
    //   registerGutterSign('breakpoint', { lane: 'signs', order: 10,          a line shows the sign with the lowest order
    //       sign: (mark, tab) => ({ tone, icon, text, title, kind }) or null, without it a dot (or bar) in the tone of the mark
    //       press({ tab, view, line, mark, event }) { ... },                  a click; mark is null on a line without a sign
    //       menu({ tab, view, line, mark, event }) { ... },                   the right button, or a long press
    //       offer: tab => 'Set a breakpoint' });                              for empty lines: title of the pale sign at the pointer
    //
    // Everything a sign shows is in its mark: setEditorMarks() with a changed mark draws it again. Looks are in
    // code-studio-marks.css: .cs-gutter-sign[data-sign="breakpoint"][data-kind="log"], data-edited, data-edge="first last".
    // The numbers themselves (gutterNumbers) are the wider target: they open the menu of the signs, and a click takes the line.

    const gutterSignTable = new Map();
    const GUTTER_PRESS_MS = 600; // Android sends its own 'contextmenu' before that, other touch screens send none.
    const GUTTER_PRESS_MOVE = 10;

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

    // What the signs of a lane say about a line, and who of them answers a click there.
    function gutterDesk(tab, lane) {
        const entries = byExtensionOrder(gutterSignTable).filter(entry => entry.lane === lane);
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
        return { entries, ask, signAt, lineOf, offering, answer };
    }

    // The right button and the finger that stays down. openSignMenu(view, block, event) -> bool
    function gutterMenuHandlers(openSignMenu) {
        let press = null; // { x, y, timer, opened } of the finger that is down
        const release = () => {
            if (press) clearTimeout(press.timer);
            press = null;
        };
        return {
            contextmenu: bind((view, block, event) => {
                if (press) Object.assign(press, { opened: true, timer: clearTimeout(press.timer) });
                return openSignMenu(view, block, event);
            }),
            touchstart(_view, _block, { touches, target }) {
                release();
                if (touches.length !== 1) return false;
                const { clientX, clientY } = touches[0];
                press = { x: clientX, y: clientY, opened: false };
                press.timer = setTimeout(() => target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY })), GUTTER_PRESS_MS);
                return false;
            },
            touchmove(_view, _block, { touches }) {
                if (press && !press.opened && Math.hypot(touches[0].clientX - press.x, touches[0].clientY - press.y) > GUTTER_PRESS_MOVE) release();
                return false;
            },
            touchend() {
                const { opened } = press || {};
                release();
                return !!opened; // No click behind it.
            },
            touchcancel() {
                release();
                return false;
            }
        };
    }

    // One lane for one editor, also for one that is no tab: tab is what the functions of a sign get then.
    function gutterLane(cm, tab, lane) {
        const { entries, ask, signAt, lineOf, offering, answer } = gutterDesk(tab, lane);
        if (!entries.length && lane !== 'signs') return [];
        const Sign = gutterSignClass(cm);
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
                ...gutterMenuHandlers(answer('menu')),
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

    function gutterNumbers(cm, tab) {
        return cm.lineNumbers({ domEventHandlers: { mousedown: takeGutterLines, ...gutterMenuHandlers(gutterDesk(tab, 'signs').answer('menu')) } });
    }

    // The line of the number, and the others as long as the button is down. With Shift from where the selection begins.
    function takeGutterLines(view, block, event) {
        if (event.button || event.ctrlKey || event.metaKey || event.altKey) return false;
        const { state: before } = view;
        const from = event.shiftKey ? before.selection.main.anchor : block.from;
        const takeTo = at => {
            const { doc } = view.state;
            const [first, last] = [from, at].map(place => doc.lineAt(Math.min(place, doc.length)));
            const [anchor, head] = last.number < first.number ? [first.to + 1, last.from] : [first.from, last.to + 1];
            view.dispatch({ selection: { anchor: Math.min(anchor, doc.length), head: Math.min(head, doc.length) }, scrollIntoView: at !== block.from, userEvent: 'select.pointer' });
        };
        const { ownerDocument: page } = view.dom;
        const move = ({ buttons, clientY }) => { if (buttons & 1) takeTo(view.lineBlockAtHeight(clientY - view.documentTop).from); else end(); };
        const end = () => {
            page.removeEventListener('mousemove', move);
            page.removeEventListener('mouseup', end);
        };
        page.addEventListener('mousemove', move);
        page.addEventListener('mouseup', end);
        takeTo(block.from);
        view.focus();
        return true;
    }

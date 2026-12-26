    // The card below the line where an exception has stopped the program. Package D4. An exception is often raised in a library.
    // The program is then shown at the first line of the user's own code (see focus in debug-program.js), the card stands there and
    // says where it came from. It goes with the next step, or with its own button.
    // The same card says why the debugger has stopped at a breakpoint whose condition it cannot evaluate: there the program is fine.
    //   debugExceptionWords(stopped, info) -> { type, message, unhandled, trace }     info: what the debugger says when asked, or null
    // What an exception says is a text of the program: only as text, and what looks like a password is covered.

    const DEBUG_EXCEPTION_MS = 250;     // without an answer the card says what the stop itself has said
    const DEBUG_EXCEPTION_TRACE = 4000;
    const DEBUG_EXCEPTION_SETTLES = 800;

    /* ---- Its words ---- */

    // Go: 'panic' and a quoted message. Python: the type and the message, and behind the type sometimes a note for itself. Node:
    // both in one, "TypeError: x is not a function".
    // The kind of the error and what it says, as one text. js-debug says only that there was one, and what it was when it is asked.
    async function debugErrorText(program) {
        const { text, description, thread, session } = program.stopped;
        const answer = text ? { ok: false } : await program.exception(thread, session);
        const { id = '', message = '', description: words = '' } = answer.ok ? answer.value : {};
        return id || message || words || DEBUG_BOOK.errorWords({ text, description });
    }

    function debugExceptionWords(stopped, info) {
        const { mode = '', message = '', trace = '' } = info || {};
        const [description, text, id, type] = [stopped.description, stopped.text, info && info.id, info && info.type].map(words => String(words || '').replace(/ +\(note: full exception trace [^)]*\)?$/, ''));
        let kind = type || id || (/^\S+$/.test(text) && description !== text ? text : description);
        let words = message || (info && info.description !== kind ? info.description : '') || (text !== kind ? text : '') || (description !== kind ? description : '');
        const both = /^((?:[\w$.]*(?:Error|Exception|Warning)|Error)): ([\s\S]*)$/.exec(kind);
        if (both) [, kind, words] = both;
        const quoted = /^"((?:[^"\\]|\\.)*)"$/.exec(words.trim());
        if (quoted) words = quoted[1].replace(/\\(["\\])/g, '$1');
        const cover = value => DEBUG_VALUES.coverText(String(value));
        return { type: debugMark(cover(kind.split('\n')[0])).slice(0, 120), message: cover(words.trim()).slice(0, 2000), unhandled: /unhandled/i.test(mode), trace: DEBUG_VALUES.coverText(trace).slice(0, DEBUG_EXCEPTION_TRACE) };
    }

    function failedConditionWords({ text }) {
        return { type: tr('codeStudio.debugConditionBroken', 'The condition cannot be evaluated'), message: DEBUG_VALUES.coverText(text).slice(0, 2000), unhandled: false, trace: '', isCondition: true };
    }

    // Whose condition it is: Delve does not say it, but it stands at its line. One of a function stands at the beginning of that.
    function breakpointOfStop({ program, frame }) {
        const line = frame.path ? debugLineOnScreen(frame.path, frame.line, program) : 0;
        const item = frame.path && breakpointsOf(frame.path).find(own => own.condition && own.line === line);
        const failed = own => own.condition && (program.breakpoint(own.id) || {}).fails;
        return item ? { path: frame.path, item } : { path: '', item: debugStore().functions.find(failed) || null };
    }

    function editConditionOfStop(own) {
        const { path, item } = breakpointOfStop(own);
        const { element } = own;
        if (!item) return;
        // The row for the condition stands below the same line.
        takeDebugExceptionOut(own, false);
        own.closed = true;
        if (path) editBreakpoint(path, item.line, 'condition');
        else editBreakpointFunction(item.id, shellPart('[data-breadcrumbs]') || element);
    }

    // The last function of the runtime of Go says nothing: it is the one that ends the program.
    function debugRaisedIn({ program, stop, frame }) {
        if (stop.index === frame.index || (program.adapter === 'go' && /^runtime\./.test(stop.name))) return '';
        const place = debugPlace(stop);
        const name = debugFunctionName(program, stop.name);
        return tr('codeStudio.debugRaisedIn', 'Raised in {{name}}', { name: debugMark(place ? `${name} (${place})` : name) });
    }

    /* ---- When there is one ---- */

    onDebugPlace(places => {
        const desk = debugPlaceDesk();
        const { exception } = desk;
        if (exception && places && !places.late && places.program === exception.program && places.stops === exception.stops) return;
        if (exception) removeDebugException(desk);
        if (places && !places.late && ['exception', 'condition'].includes(places.program.stopped.reason)) bringDebugException(desk, places);
    });

    function bringDebugException(desk, places) {
        const { program, lead: frame } = places;
        const { stopped } = program;
        const own = desk.exception = { ...places, frame: places.lead, element: null, words: null, tab: null, view: null, timer: 0 };
        const show = info => {
            clearTimeout(own.timer);
            if (desk.exception !== own) return;
            own.words = stopped.reason === 'condition' ? failedConditionWords(stopped) : debugExceptionWords(stopped, info);
            const isNew = !own.element;
            fillDebugException(own);
            showDebugException(own);
            if (isNew) sayInStudio(`${own.words.type}. ${signText(own.words.message)}`);
        };
        if (stopped.reason === 'condition') {
            show(null);
            return;
        }
        own.timer = setTimeout(bind(() => show(null)), DEBUG_EXCEPTION_MS);
        if (program.can.exceptionInfo) program.exception(frame.thread, frame.session).then(bind(answer => show(answer.ok ? answer.value : null)));
    }

    function removeDebugException(desk) {
        const { exception: own } = desk;
        desk.exception = null;
        clearTimeout(own.timer);
        takeDebugExceptionOut(own, own.element && own.element.contains(document.activeElement));
    }

    function takeDebugExceptionOut(own, focus) {
        const { view, element } = own;
        own.view = null;
        if (view && view.state && view.state.field && debugExceptionIn(view) && editorViewsOf(own.tab).includes(view)) view.dispatch({ effects: debugExceptionParts().set.of(null) });
        else if (element && element.isConnected) {
            const other = editorViewsOf(own.tab || {})[0];
            if (other && other.scrollDOM) keepDebugTextInPlace(other, () => element.remove());
            else element.remove();
        }
        if (focus) focusEditor();
    }

    /* ---- Drawing ---- */

    function fillDebugException(own) {
        const { program, frame, words } = own;
        const element = own.element || document.createElement('div');
        own.element = element;
        element.className = words.isCondition ? 'cs-debug-exception is-condition' : 'cs-debug-exception';
        element.setAttribute('role', 'group');
        element.setAttribute('aria-label', words.isCondition ? tr('codeStudio.breakpoint', 'Breakpoint') : tr('codeStudio.debugException', 'Exception'));
        const focused = element.contains(document.activeElement) && document.activeElement.dataset.act;
        element.innerHTML = `<div class="cs-debug-exception-head">${csIcon(words.isCondition ? 'warning' : 'exception', 16)}<strong></strong><span></span></div><p class="cs-debug-exception-text" tabindex="-1"></p><p class="cs-debug-exception-place"></p><div class="cs-debug-exception-actions"></div>`;
        const [head, text, place, actions] = element.children;
        setText(head.children[1], words.type);
        setText(head.children[2], words.isCondition ? tr('codeStudio.debugProgramFine', 'The program itself is fine') : program.adapter === 'go' ? tr('codeStudio.debugCrashesHere', 'The program crashes here') : words.unhandled ? tr('codeStudio.debugUnhandled', 'Nothing catches it') : '');
        setSignText(text, words.message); // It can have lines.
        text.hidden = !words.message;
        // Nothing is wrong with a program that asks for something, only nobody can answer it here.
        const asks = !words.isCondition && DEBUG_BOOK.endsInput([words.type, words.message].join(': '));
        const hint = asks ? tr('codeStudio.debugNoInput', 'While it is debugged the program has no input, so reading one fails at once.') : debugRaisedIn(own);
        setText(place, hint);
        place.hidden = !hint;
        const close = studioButton('cs-iconbtn', () => {
            const inside = element.contains(document.activeElement);
            takeDebugExceptionOut(own, inside);
            own.closed = true;
        });
        close.dataset.act = 'close';
        close.innerHTML = csIcon('close', 14);
        close.title = tr('desktop.close', 'Close');
        close.setAttribute('aria-label', close.title);
        head.append(close);
        const action = (id, icon, label, run, off = '') => {
            const button = studioButton('cs-btn is-small', () => { if (!off) run(); });
            button.dataset.act = id;
            button.innerHTML = `${csIcon(icon, 14)}<span></span>`;
            button.lastChild.textContent = label;
            if (off) {
                button.setAttribute('aria-disabled', 'true');
                button.title = off;
            }
            actions.append(button);
        };
        const { available, reason } = aiState('edit');
        if (words.isCondition) {
            if (breakpointOfStop(own).item) action('edit', 'edit', tr('codeStudio.breakpointEditCondition', 'Edit the condition'), () => editConditionOfStop(own));
            action('copy', 'copy', tr('desktop.copy', 'Copy'), () => copyDebugText(words.message));
        } else {
            if (asks && debugRunsInTerminal(program)) action('terminal', 'terminal', tr('codeStudio.debugInTerminal', 'Start in the terminal'), () => runDebuggedInTerminal(program));
            else if (frame.path) action('fix', 'ai-fix', fixText(), () => fixDebugException(own), available ? canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : reason);
            action('explain', 'spark', tr('codeStudio.debugExplain', 'Explain this stop'), () => runCommand('debug-explain'), commandReason('debug-explain'));
            action('copy', 'copy', tr('desktop.copy', 'Copy'), () => copyDebugText([[words.type, words.message].filter(Boolean).join(': '), words.trace || debugPlace(frame)].filter(Boolean).join('\n')));
        }
        const again = focused && element.querySelector(`[data-act="${focused}"]`);
        if (again) again.focus({ preventScroll: true });
    }

    // The same way as for an error of the language server: the change stands in the text, to take or to leave.
    function fixDebugException({ frame, words, tab }) {
        const { line } = tab ? debugFrameLine(tab, frame) : frame;
        return fixProblem({ file: frame.path, line: line || frame.line, column: Math.max(1, frame.column), severity: 'error', message: [words.type, signText(words.message)].filter(Boolean).join(': '), source: tr('codeStudio.debugBar', 'Debugger') });
    }

    const debugExceptionParts = onceForEditor(cm => {
        const { Decoration, EditorView, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define(); // { own, at } or null
        class ExceptionCard extends WidgetType {
            constructor(own) {
                super();
                this.own = own;
            }

            eq(other) { return other.own === this.own; }

            get estimatedHeight() { return this.own.height || 110; }

            toDOM() { return this.own.room; }

            ignoreEvent() { return true; }
        }
        const none = { own: null, at: 0, drawn: Decoration.none };
        const draw = (own, at, doc) => {
            const place = rowBelow(doc.lineAt(Math.min(at, doc.length)), doc, 1);
            return { own, at, drawn: Decoration.set([Decoration.widget({ widget: new ExceptionCard(own), block: true, side: place.side }).range(place.at)]) };
        };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                let next = transaction.docChanged && value.own ? draw(value.own, transaction.changes.mapPos(value.at, 1), transaction.newDoc) : value;
                transaction.effects.forEach(effect => { if (effect.is(set)) next = effect.value ? draw(effect.value.own, effect.value.at, transaction.newDoc) : none; });
                return next;
            },
            provide: own => EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, field };
    });

    registerEditorExtension('debug-exception', { order: 9, create: (_tab, cm) => debugExceptionParts(cm).field });

    function debugExceptionIn(view) {
        const value = debugExceptionParts() && view.state.field(debugExceptionParts().field, false);
        return value && value.own ? value.own : null;
    }

    // Below the line. Where there is none, for instance after the file was changed, above the text.
    function showDebugException(own) {
        const tab = tabOfDebugFrame(own.frame);
        if (own.closed || !own.element || !tab || !tabIsShown(tab)) return;
        const { line } = debugFrameLine(tab, own.frame);
        const view = debugViewWith(tab, line);
        own.tab = tab;
        if (line && view && view.state) {
            if (own.view === view && debugExceptionIn(view) === own) {
                view.requestMeasure();
                return;
            }
            if (!own.room) {
                own.room = document.createElement('div');
                own.room.className = 'cs-debug-exception-room';
            }
            own.room.append(own.element);
            own.view = view;
            keepCodeRoom(view);
            view.dispatch({ effects: debugExceptionParts().set.of({ own, at: view.state.doc.line(line).from }) });
            showWholeException(own, line);
            return;
        }
        own.view = null;
        if (own.element.isConnected) return;
        const host = view ? (view.dom || view.textarea).parentNode : shellPart('[data-editor] .cs-library-page');
        if (!host) return;
        const add = () => host.insertBefore(own.element, view ? view.dom || view.textarea : host.firstChild);
        if (view && view.scrollDOM) keepDebugTextInPlace(view, add);
        else add();
    }

    // The line and its card are read together, so both have to be on the page. On a phone the bar takes its row away a moment later.
    function showWholeException(own, line) {
        const { view } = own;
        moveToException(own, line);
        const sizes = new ResizeObserver(() => {
            if (own.view === view && Math.abs(view.scrollDOM.scrollTop - own.scrolled) < 2) moveToException(own, line);
        });
        [own.room, view.scrollDOM].forEach(element => sizes.observe(element));
        setTimeout(() => sizes.disconnect(), DEBUG_EXCEPTION_SETTLES);
    }

    function moveToException(own, line) {
        const { view } = own;
        view.requestMeasure({
            key: 'debug-exception',
            read: () => {
                if (own.view !== view || line > view.state.doc.lines) return null;
                const { from, to } = view.state.doc.line(line);
                own.height = own.room.offsetHeight || own.height;
                return { top: view.lineBlockAt(from).top, bottom: view.lineBlockAt(to).bottom + own.height, now: view.scrollDOM.scrollTop, room: view.scrollDOM.clientHeight, pad: view.documentPadding.top };
            },
            write: place => {
                if (!place) return;
                const { top, bottom, now, room, pad } = place;
                const next = Math.min(Math.max(now, bottom + pad + 12 - room), top + pad - 8 - stickyHeight(view));
                if (next !== now) view.scrollDOM.scrollTop = next;
                own.scrolled = view.scrollDOM.scrollTop;
            }
        });
    }

    on('editor-mount', ({ tab }) => {
        const { exception: own } = debugPlaces() ? debugPlaceDesk() : {};
        if (own && own.words && tab === tabOfDebugFrame(own.frame)) showDebugException(own);
    });

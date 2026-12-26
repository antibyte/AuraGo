    // The line where the program stands, and that of the chosen caller. Package D4. Everything in the editor that belongs to a stop
    // asks here where it is:
    //   debugPlaces() -> { program, stop, lead, frame, stops, late } or null     what is shown now. stop: the frame where the program
    //                         stands. frame: the chosen one, the same without a choice. lead: the one the program has chosen by
    //                         itself; when it stands in a library, that is the line of the user from which it got there.
    //                         After 200 ms of a step late is true: the values are still those of the last stop
    //   debugMarkOf(tab, places) -> mark     that of the chosen frame. It has moved along with the edits
    //   tabOfDebugFrame(frame) -> tab or null     the open tab with its text, also that of a library (debug-source.js)
    //   debugFrameLine(tab, frame) -> { line, unsure }     in the text on the screen, see breakpoint-texts.js. line 0: there is none
    //   debugStopEditor() -> { tab, view, line } or null   the editor on the screen that has the chosen line
    //   revealFrame(frame, { focus })     shows the place of a frame. focus: the caret and the keyboard go there, and "Back" knows the
    //                                     way. Without it nothing moves but the page
    //   debugStepIsShown() -> bool     a held key takes its next step then
    //   onDebugPlace(fn)      fn(places) when any of this is different. In the same moment as the line, so it has to be quick
    //
    // What a stop does by itself: it shows the line. The caret stays, the page moves only when the line is not in its middle part,
    // and a file is only opened when no half of the window has it. Such a tab is a passing one: the next takes its place, and
    // never that of a tab somebody has opened.

    const DEBUG_RUNS_MS = 200;      // most steps are over before; until then nothing changes
    const DEBUG_PATIENCE_MS = 400;  // so long a held key waits for the line of a stop
    const DEBUG_SETTLES_MS = 300;   // so long after another size of the text its lines may still get other heights
    const DEBUG_EDGE = 0.15;        // of the page, above and below, where the line is too near to the edge
    const DEBUG_QUIET_MS = 1500;    // after the last letter before another file may take the place of the one somebody writes in

    const debugPlaceDesks = new WeakMap();
    const debugPlaceListeners = [];

    function onDebugPlace(listener) { debugPlaceListeners.push(listener); }

    // own: tabs the debugger has opened. drawn: tabs with a line. shown: the tab it has brought to the front last. seen: program ->
    // its last stop that was shown.
    function debugPlaceDesk() {
        let desk = debugPlaceDesks.get(state);
        if (!desk) {
            desk = { places: null, timer: 0, wait: 0, own: new WeakSet(), drawn: new Set(), shown: null, seen: new WeakMap(), pending: null, typedAt: -Infinity, commandAt: 0, stoppedAt: 0 };
            debugPlaceDesks.set(state, desk);
            const instance = state;
            const root = studioRoot();
            const typed = event => {
                const writes = event.key.length === 1 ? !event.ctrlKey && !event.metaKey : ['Enter', 'Backspace', 'Delete', 'Process', 'Dead'].includes(event.key);
                if (writes && event.target.closest && event.target.closest('.cm-content, .code-studio-textarea')) desk.typedAt = performance.now();
            };
            root.addEventListener('keydown', typed, true);
            registerDisposer(() => {
                root.removeEventListener('keydown', typed, true);
                clearTimeout(desk.timer);
                clearTimeout(desk.wait);
                debugPlaceDesks.delete(instance);
            });
        }
        return desk;
    }

    const debugPlaces = () => { const desk = debugPlaceDesks.get(state); return desk ? desk.places : null; };

    on('command', ({ id }) => { if (debugPlaceDesks.has(state) && id.startsWith('debug-')) debugPlaceDesk().commandAt = performance.now(); });

    /* ---- What a program says ---- */

    on('debug-state', ({ program, change, quiet }) => {
        if (!program) return;
        const desk = debugPlaceDesk();
        const now = debugProgram();
        if (change === 'end' || (now && desk.places && desk.places.program !== now)) {
            // It is over, or another one has the controls. That one may stand still as well.
            if (desk.places && (desk.places.program === program || desk.places.program !== now)) setDebugPlaces(null);
        }
        if (change === 'stop') desk.stoppedAt = performance.now();
        if (program !== now) return;
        if (change === 'resume') {
            clearTimeout(desk.timer);
            desk.timer = setTimeout(bind(() => debugRunsLonger(program)), DEBUG_RUNS_MS);
        } else if (change === 'state' && !program.stopped && !['running', 'paused'].includes(program.state)) {
            setDebugPlaces(null); // It starts again, or it ends.
        } else if (change === 'focus') {
            useDebugFocus(program, quiet);
        }
    });

    function useDebugFocus(program, quiet) {
        const desk = debugPlaceDesk();
        const { stopped, focus: { frame }, stops } = program;
        if (!stopped || !(frame || stopped.frame)) return; // It goes on, or where it has stopped is a moment away.
        const other = !desk.places || desk.places.program !== program;
        const known = desk.seen.get(program) || {};
        const isNew = known.stops !== stops;
        const lead = isNew ? frame || stopped.frame : known.lead;
        desk.seen.set(program, { stops, lead });
        const next = { program, stop: stopped.frame || frame, lead, frame: frame || stopped.frame, stops, late: false };
        // The page is measured before anything is drawn. Afterwards it would have to be laid out once more.
        const reveal = !quiet && (isNew || other) ? prepareDebugReveal(next.frame) : null;
        setDebugPlaces(next);
        if (reveal) reveal();
    }

    function debugRunsLonger(program) {
        const { places } = debugPlaceDesk();
        if (!places || places.program !== program) return;
        setDebugPlaces(program.stepping || program.stopped ? { ...places, late: true } : null);
    }

    function setDebugPlaces(places) {
        const desk = debugPlaceDesk();
        clearTimeout(desk.timer);
        clearTimeout(desk.wait);
        if (!places && !desk.places) return;
        desk.places = places;
        const root = studioRoot();
        if (root) root.toggleAttribute('data-debug-late', !!places && places.late);
        drawDebugLines();
        debugPlaceListeners.forEach(listener => listener(places));
    }

    // A key that is held can be faster than the answers. The line would stand still until it is let go, and then be somewhere else.
    function debugStepIsShown() {
        const program = debugProgram();
        const { places, stoppedAt } = debugPlaceDesk();
        // A press while a step runs is kept for the next stop. That is right for somebody who presses, not for a key that is held.
        if (!program || !program.stopped) return !program || !program.stepping;
        if (performance.now() - stoppedAt > DEBUG_PATIENCE_MS) return true;
        return !!places && places.program === program && places.stops === program.stops && debugValuesAreShown(performance.now() - stoppedAt);
    }

    /* ---- Where a frame is ---- */

    function tabOfDebugFrame(frame) {
        if (!frame) return null;
        if (!frame.path) return debugSourceTab(frame);
        return state.openTabs.find(tab => isSourceTab(tab) && tab.path === frame.path) || null;
    }

    function debugFrameLine(tab, frame) {
        const { program } = debugPlaces() || { program: debugProgram() };
        if (!frame.path) return { line: frame.line, unsure: false }; // The text of a library comes from the debugger itself.
        return { line: debugLineOnScreen(frame.path, frame.line, program), unsure: debugTextState(frame.path, program) === 'unknown' };
    }

    function debugStopEditor() {
        const places = debugPlaces();
        const tab = places && !places.late ? tabOfDebugFrame(places.frame) : null;
        if (!tab || !tabIsShown(tab)) return null;
        const mark = debugMarkOf(tab, places);
        const view = debugViewWith(tab, mark ? mark.line : 0);
        return view ? { tab, view, line: mark ? mark.line : 0 } : null;
    }

    const isSameFrame = (a, b) => a.index === b.index && a.thread === b.thread && a.session === b.session;
    const debugMarkOf = (tab, { stop, lead, frame }) => debugMarksOf(tab).find(({ id }) => id === (isSameFrame(frame, stop) || isSameFrame(frame, lead) ? 'stop' : 'frame'));
    const debugMarksOf = tab => { const [view] = editorViewsOf(tab); return view ? editorMarks(view.state, 'debug-line') : []; };

    // Of two editors with the same text the one that shows the line already, else the one somebody works in.
    function debugViewWith(tab, line) {
        const views = editorViewsOf(tab);
        const focused = focusedEditorView(tab);
        if (views.length < 2) return views[0] || (focused && focused.textarea ? focused : null);
        const first = views.includes(focused) ? focused : views[0];
        return line ? [first, ...views].find(view => debugLineIsSeen(view, line)) || first : first;
    }

    /* ---- Drawing ---- */

    const debugLineTitle = (kind, frame, unsure) => [
        kind === 'stop' ? isSameFrame(frame, debugPlaces().stop) ? tr('codeStudio.debugStandsHere', 'The program is paused here') : tr('codeStudio.debugStandsBelow', 'The program is paused inside what this line calls') : tr('codeStudio.debugCallsHere', 'The chosen caller: {{name}}', { name: debugMark(debugFunctionName(debugPlaces().program, frame.name)) }),
        unsure ? tr('codeStudio.debugLineUnsure', 'This file was changed since the start, so it may be another line.') : ''
    ].filter(Boolean).join('\n');

    function drawDebugLines() {
        const { drawn } = debugPlaceDesk();
        const places = debugPlaces();
        const tabs = places ? [tabOfDebugFrame(places.stop), tabOfDebugFrame(places.frame)].filter(Boolean) : [];
        new Set([...drawn, ...tabs]).forEach(drawDebugLineIn);
    }

    // The marks follow every edit, see editor-marks.js. That is right as well: the program does not know of it.
    function drawDebugLineIn(tab) {
        const { drawn, places } = debugPlaceDesk();
        const marks = [];
        if (places && !places.late && state.openTabs.includes(tab)) {
            const { lead, frame } = places;
            // Gold is the line of the user, unless somebody looks at the library itself.
            const stop = isSameFrame(frame, lead) ? lead : places.stop;
            const add = (kind, own) => {
                const { line, unsure } = debugFrameLine(tab, own);
                if (line && !marks.some(mark => mark.line === line)) marks.push({ line, id: kind, kind, tone: kind === 'stop' ? 'warning' : undefined, unsure, title: debugLineTitle(kind, own, unsure) });
            };
            if (tabOfDebugFrame(stop) === tab) add('stop', stop);
            if (!isSameFrame(frame, stop) && tabOfDebugFrame(frame) === tab) add('frame', frame);
        }
        if (!marks.length && !drawn.has(tab)) return;
        if (marks.length) drawn.add(tab);
        else drawn.delete(tab);
        setEditorMarks(tab, 'debug-line', marks.sort((a, b) => a.line - b.line));
        drawDebugTextLine(tab, marks[0]);
    }

    // The text field that stands in for the editor has no lines of its own. A colour behind its text scrolls with it.
    function drawDebugTextLine(tab, mark) {
        const { textarea } = tab.view || {};
        if (!textarea) return;
        textarea.classList.toggle('has-stop', !!mark);
        if (!mark) return;
        const { paddingTop, lineHeight } = getComputedStyle(textarea);
        textarea.style.setProperty('--cs-stop-top', parseFloat(paddingTop) + (mark.line - 1) * parseFloat(lineHeight) + 'px');
        textarea.style.setProperty('--cs-stop-height', lineHeight);
    }

    registerEditorExtension('debug-line', {
        order: 95,
        create: (_tab, cm) => {
            const number = kind => new class extends cm.GutterMarker { elementClass = `cs-${kind}-number`; }();
            const numbers = { stop: number('stop'), frame: number('frame'), 'stop unsure': number('unsure cs-stop'), 'frame unsure': number('unsure cs-frame') };
            const line = look => cm.Decoration.line({ class: look });
            const lines = { stop: line('cs-stop-line'), frame: line('cs-frame-line'), 'stop unsure': line('cs-stop-line is-unsure'), 'frame unsure': line('cs-frame-line is-unsure') };
            const look = ({ kind, unsure, edited }) => kind + (unsure || edited ? ' unsure' : '');
            const { field } = editorMarkParts(cm);
            const ranges = (editorState, of, empty) => {
                const marks = editorMarks(editorState, 'debug-line').filter(mark => mark.line <= editorState.doc.lines);
                return marks.length ? of(marks.map(mark => [mark, editorState.doc.line(mark.line).from])) : empty;
            };
            return [
                cm.EditorView.decorations.compute([field], editorState => ranges(editorState, all => cm.Decoration.set(all.map(([mark, from]) => lines[look(mark)].range(from))), cm.Decoration.none)),
                cm.gutterLineClass.compute([field], editorState => ranges(editorState, all => cm.RangeSet.of(all.map(([mark, from]) => numbers[look(mark)].range(from))), cm.RangeSet.empty))
            ];
        }
    });

    // Behind the breakpoints: the dot of the line stays where it is, and a press on the arrow sets one.
    registerGutterSign('debug-line', { lane: 'signs', order: 12, sign: ({ kind, title }) => ({ kind, title, tone: kind === 'stop' ? 'warning' : undefined }) });

    on('editor-mount', ({ tab }) => { if (debugPlaces()) drawDebugLineIn(tab); });
    // A text that was read anew has no marks any more, and its lines may be others.
    on('file-disk', ({ tab }) => { if (debugPlaces()) Promise.resolve().then(bind(() => { if (state.openTabs.includes(tab)) drawDebugLineIn(tab); })); });

    /* ---- Showing it ---- */

    // Where the line is on the page, from 0 at the top to 1 at the bottom of what can be seen.
    function debugLineHeight(view, line) {
        const { doc } = view.state;
        const block = view.lineBlockAt(doc.line(Math.min(line, doc.lines)).from);
        const { top, bottom } = visibleCode(view, true);
        return bottom > top ? (view.documentTop + (block.top + Math.min(block.height, 24) / 2) * view.scaleY - top) / (bottom - top) : -1;
    }

    const debugLineIsSeen = (view, line) => { const at = view.textarea ? 0 : debugLineHeight(view, line); return at > 0 && at < 1; };

    const debugLineIsFolded = (view, at) => { let hidden = false; state.cmModule.foldedRanges(view.state).between(at.from, at.to, (from, to) => { if (from < at.from && to >= at.from) hidden = true; }); return hidden; };

    // Reads now, moves later: the function that is given back shows the line. null when nothing has to move.
    function prepareDebugReveal(frame) {
        const tab = tabOfDebugFrame(frame);
        if (!tab || !tabIsShown(tab) || tab.problem) return () => openDebugFrame(frame, tab);
        const { line } = debugFrameLine(tab, frame);
        const view = line ? debugViewWith(tab, line) : null;
        return view ? prepareDebugScroll(view, line) : null;
    }

    function prepareDebugScroll(view, line, always = false) {
        if (view.textarea) return () => { view.textarea.scrollTop = Math.max(0, (line - 0.5) * parseFloat(getComputedStyle(view.textarea).lineHeight) - view.textarea.clientHeight / 2); };
        const { doc } = view.state;
        const at = doc.line(Math.min(line, doc.lines));
        const folded = debugLineIsFolded(view, at);
        const height = always || folded ? -1 : debugLineHeight(view, line);
        if (height > DEBUG_EDGE && height < 1 - DEBUG_EDGE) return null;
        return () => {
            if (folded) openInlineFolds(view, at);
            view.dispatch({ effects: state.cmModule.EditorView.scrollIntoView(at.from, { y: 'center' }) });
        };
    }

    // Another size of the window, a sidebar or the row of the bar moves the text. Whoever has seen the line goes on seeing it, and its
    // card where there is room for both; whoever has scrolled away from it stays there.
    function keepDebugLineSeen() {
        const desk = debugPlaceDesk();
        const stop = debugStopEditor();
        if (!stop || !stop.line || stop.view.textarea) { desk.sight = null; return; }
        const { view, line } = stop;
        view.requestMeasure({
            key: 'debug-line-seen',
            read: () => {
                if (line > view.state.doc.lines) return null;
                const { exception } = desk;
                const { scrollDOM } = view;
                const block = view.lineBlockAt(view.state.doc.line(line).from);
                const top = block.top + view.documentPadding.top;
                const card = exception && exception.view === view && exception.room ? exception.room.offsetHeight : 0;
                return { top, bottom: top + block.height, card, now: scrollDOM.scrollTop, room: scrollDOM.clientHeight, above: stickyHeight(view), size: scrollDOM.clientWidth + 'x' + scrollDOM.clientHeight };
            },
            write: place => {
                if (!place) return;
                const { top, bottom, card, now, room, above, size } = place;
                const isSeen = end => top >= now + above - 1 && end <= now + room + 1;
                const known = desk.sight && desk.sight.view === view && desk.sight.line === line ? desk.sight : {};
                const sight = desk.sight = { view, line, size, seen: isSeen(bottom), whole: isSeen(bottom + card), until: 0 };
                // CodeMirror measures wrapped lines above it a moment later, and then it is somewhere else again.
                const until = known.size && known.size !== size ? performance.now() + DEBUG_SETTLES_MS : known.until;
                if (!until || performance.now() > until) return;
                Object.assign(sight, { until, seen: known.seen, whole: known.whole });
                const end = known.whole && !isSeen(bottom + card) ? bottom + card : known.seen && !isSeen(bottom) ? bottom : 0;
                if (end) view.scrollDOM.scrollTop = Math.min(Math.max(now, end + 12 - room), top - above - 8);
            }
        });
    }

    const debugEditorHasFocus = () => { const editor = shellPart('[data-editor]'); return !!editor && editor.contains(document.activeElement); };

    // By itself: the file comes to the front. Somebody who writes goes on writing until there is a pause, and then the keyboard
    // goes to no text at all: the next letter would otherwise be in a file that nobody meant.
    function openDebugFrame(frame, tab) {
        const desk = debugPlaceDesk();
        const writes = debugEditorHasFocus();
        const quiet = desk.typedAt > desk.commandAt ? performance.now() - desk.typedAt : Infinity;
        if (writes && quiet < DEBUG_QUIET_MS) {
            const { places } = desk;
            clearTimeout(desk.wait);
            desk.wait = setTimeout(bind(() => { if (desk.places === places) openDebugFrame(frame, tabOfDebugFrame(frame)); }), DEBUG_QUIET_MS - quiet);
            return;
        }
        const wrote = writes && desk.typedAt > desk.commandAt;
        bringDebugFrame(frame, tab, { caret: false, done: () => {
            if (!writes) return;
            const host = shellPart('[data-editor]');
            if (!wrote) focusEditor();
            else if (host) {
                host.tabIndex = -1;
                host.focus({ preventScroll: true });
            }
        } });
    }

    // Opens or activates the tab with the text of the frame. done(tab) in the same moment as the tab is there.
    function bringDebugFrame(place, tab, how) {
        const desk = debugPlaceDesk();
        const key = place.path || debugSourceKey(place);
        // Whoever holds a key is faster than a file: the one that is on its way comes, and shows the line of then.
        if (desk.pending && desk.pending.key === key && state.openRequest === desk.pending.request) {
            Object.assign(desk.pending, { frame: place, how });
            return desk.pending.promise;
        }
        const pending = { key, frame: place, how, request: null, promise: null };
        const ready = own => {
            const { frame, how: { caret, done } } = pending;
            desk.shown = own;
            const { line } = debugFrameLine(own, frame);
            const view = line ? debugViewWith(own, 0) : null;
            if (own.kind) freshDebugSource(own, frame);
            if (view && caret && view.state) placeDebugCaret(view, line, frame.column);
            const scroll = view ? prepareDebugScroll(view, line, true) : null;
            if (scroll) scroll();
            if (done) done(own);
        };
        if (tab && !tab.problem) {
            // On the way through the files "Back" leads to where somebody was before, and not through all of them.
            activateTab(state.openTabs.indexOf(tab), true, how.caret || activeTab() !== desk.shown);
            ready(tab);
            return Promise.resolve(tab);
        }
        state.openTabs.filter(other => other.preview && !desk.own.has(other)).forEach(keepTab);
        const opened = own => {
            const isNew = !tab;
            if (isNew) desk.own.add(own);
            if (isNew) placeDebugCaret(own.view, debugFrameLine(own, pending.frame).line, pending.frame.column);
            ready(own);
        };
        desk.pending = pending;
        pending.promise = (place.path ? openFilePreview(place.path, opened) : openDebugSource(place, opened)).finally(() => { if (desk.pending === pending) desk.pending = null; });
        pending.request = state.openRequest;
        return pending.promise;
    }

    // In a text that the debugger has just opened the caret has no place of its own yet.
    function placeDebugCaret(view, line, column) {
        if (!view || !line) return;
        if (view.textarea) {
            const at = view.textarea.value.split('\n', line - 1).reduce((length, text) => length + text.length + 1, 0);
            view.textarea.setSelectionRange(at, at);
            return;
        }
        const { doc } = view.state;
        const { from, to, text } = doc.line(Math.min(line, doc.lines));
        view.dispatch({ selection: { anchor: column > 1 ? Math.min(to, from + column - 1) : from + text.length - text.trimStart().length } });
    }

    function revealFrame(place, { focus = false } = {}) {
        const frame = frameOfLibrary(place);
        if (!frame) return Promise.resolve(null);
        const desk = debugPlaceDesk();
        clearTimeout(desk.wait);
        const tab = tabOfDebugFrame(frame);
        if (!tab || !tabIsShown(tab) || tab.problem) return bringDebugFrame(frame, tab, { caret: focus, done: () => { if (focus) focusEditor(); } });
        const { line } = debugFrameLine(tab, frame);
        const view = debugViewWith(tab, line);
        if (!view) {
            if (focus && tab.kindHandle) tab.kindHandle.focus();
            return Promise.resolve(tab);
        }
        const scroll = line ? prepareDebugScroll(view, line) : null;
        if (focus) {
            if (state.splitMode && view.dom) focusSplitPane((view.dom.closest('[data-split-pane]') || { dataset: {} }).dataset.splitPane || 'primary');
            rememberTabLocation();
            placeDebugCaret(view, line, frame.column);
        }
        if (scroll) scroll();
        if (focus) (view.textarea || view).focus();
        return Promise.resolve(tab);
    }

    /* ---- Another line next ---- */

    // For the menu beside the line numbers. Only the debugger of Python can do that, and only within the function that runs. What
    // lies between is left out or runs once more, so the words say it before.
    function debugJumpItems(path, line) {
        const program = debugProgram();
        if (!program || program.state !== 'paused' || !program.can.jump) return [];
        return [{ label: tr('codeStudio.debugJumpHere', 'Jump here'), hint: tr('codeStudio.debugJumpHint', 'The lines in between do not run'), icon: 'arrow-right', run: () => jumpToDebugLine(path, line) }];
    }

    async function jumpToDebugLine(path, line) {
        const program = debugProgram();
        const refuse = bind(reason => flashStatus(tr('codeStudio.debugJumpNot', 'It cannot jump to this line: {{reason}}', { reason: debugMark(reason) }), 6000));
        const elsewhere = tr('codeStudio.debugJumpInside', 'only within the function that is running');
        const sent = debugLineAtStart(path, line, program);
        if (!sent) return refuse(runText(BREAKPOINTS.REASONS.changed));
        const answer = await program.jump(path, sent);
        if (!answer.ok && answer.why !== 'old') refuse(answer.text || elsewhere);
    }

    // While a program is debugged there are two texts: the one that it has started with, and the one on the screen. The debugger
    // only knows lines of the first. Everybody who shows one of its lines, or tells it one, asks here and nowhere else:
    //   debugLineOnScreen(path, line, program) -> line    where a line of the program stands in the text on the screen
    //   debugLineAtStart(path, line, program) -> line     the way back
    //                         Both answer 0 when the other text does not have the line: it was deleted, or it is new. Then
    //                         nothing is drawn, and nothing is told. Without a program they mean the one with the controls
    //   debugTextState(path, program)     'same' as it was at the start; 'changed', then the lines are known all the same; or
    //                         'unknown': nobody has seen the text of the start, because the file was opened later and something
    //                         has written it before. Then both give back the line they get, and it may be another one
    //   breakpointLineOnDisk(path, line)  a line on the screen in the text that is saved, for a program that starts now
    // A program gets a new text at every start. It is that of the disk: a tab may have more that is not saved. The edits since then
    // are kept as ChangeSets, so a line is followed and not guessed.

    const DEBUG_STRIP_MS = 300;

    // program -> { files: path -> { base, now, tab, changes, queue, map }, written: [path] or null for any }
    // base: the text of the start. changes, and then queue, lead from there to now, the text of tab. now is null when nobody has
    // seen what led there: then the two texts are compared. map has what follows for the lines.
    const debugTexts = new WeakMap();

    on('debug-state', ({ program, change }) => {
        if (program && change === 'state' && program.state === 'preparing') debugTexts.delete(program); // It starts again.
        if (program && change === 'state' && program.state === 'connecting') {
            const files = state.openTabs.filter(tab => isSourceTab(tab) && !tab.problem).map(tab => [tab.path, debugTextOfTab(tab)]).filter(([, file]) => file);
            debugTexts.set(program, { files: new Map([...breakpointDiskDocs().map(([path, doc]) => [path, debugTextFrom(doc)]), ...files]), written: [] });
        }
        if (['state', 'end'].includes(change)) drawDebugStripsSoon();
    });

    const debugTextFrom = (base, more) => ({ base, now: base, tab: null, changes: state.cmModule.ChangeSet.empty(base.length), queue: [], map: null, ...more });

    // null when there is no text that a debugger could have.
    function debugTextOfTab(tab) {
        const base = debugSavedDoc(tab);
        return base && debugTextFrom(base, { tab, now: tab.modified ? null : base });
    }

    function debugSavedDoc(tab) {
        const cm = state.cmModule;
        if (!cm || !tab.modified) return tabDoc(tab);
        return typeof tab.saved === 'string' ? cm.Text.of(tab.saved.split('\n')) : tab.saved;
    }

    /* ---- Following ---- */

    const debugTextsNow = () => debugPrograms().map(program => debugTexts.get(program)).filter(Boolean);

    on('file-change', ({ tab, changes }) => {
        const texts = debugTextsNow();
        if (!texts.length) return;
        texts.forEach(({ files }) => {
            const file = files.get(tab.path);
            if (!file) return;
            const isNext = changes && file.tab === tab && !!file.now;
            if (isNext) file.queue.push(changes);
            Object.assign(file, { now: isNext ? tabDoc(tab) : null, tab });
            if (file.queue.length > 200) joinDebugChanges(file);
        });
        drawDebugStripsSoon();
    });

    // A file that is opened while the program runs has the text of the start, unless something has written it since then.
    on('editor-mount', ({ tab }) => {
        debugTextsNow().forEach(({ files, written }) => {
            if (files.has(tab.path) || !written || written.some(path => FILE_MOVES.isWithin(tab.path, path))) return;
            const file = debugTextOfTab(tab);
            if (file) files.set(tab.path, file);
        });
        drawDebugStripsSoon();
    });

    on('files-changed', ({ paths }) => debugTextsNow().forEach(texts => { texts.written = paths && texts.written ? [...texts.written, ...paths] : null; }));

    function joinDebugChanges(file) {
        file.changes = file.queue.reduce((all, changes) => all.compose(changes), file.changes);
        file.queue = [];
        file.map = null;
    }

    // What has happened to the lines since the start, null when nobody knows.
    function debugLinesOf(path, program) {
        const texts = program && debugTexts.get(program);
        const file = texts && texts.files.get(path);
        if (!file) return null;
        const tab = state.openTabs.find(other => isSourceTab(other) && !other.problem && other.path === path);
        const doc = (tab ? tabDoc(tab) : breakpointDiskDoc(path)) || file.now || file.base;
        const { ChangeSet } = state.cmModule;
        if (!file.now || (file.now !== doc && !file.now.eq(doc))) {
            Object.assign(file, { changes: ChangeSet.of(file.base === doc ? [] : docChanges(file.base, doc), file.base.length), queue: [], map: null });
        } else if (file.queue.length) joinDebugChanges(file);
        Object.assign(file, { now: doc, tab: tab || null });
        if (!file.map) {
            // Taking everything back makes it the same text again, whatever the edits were.
            const isSame = file.base === doc || file.base.eq(doc);
            if (isSame) file.changes = ChangeSet.empty(doc.length);
            file.map = { isSame, base: file.base, doc, there: isSame ? [] : MARKS.lineSteps(file.changes, file.base), back: isSame ? [] : MARKS.lineSteps(file.changes.invert(file.base), doc) };
        }
        return file.map;
    }

    // 0 for a line that is not there any more. One that was taken out where another one was written looks like an edited line:
    // the text decides.
    function debugLineAfter(steps, line, from, to) {
        const [mark] = MARKS.moveMarks([{ line, toLine: line }], steps).marks;
        if (!mark || line > from.lines) return 0;
        const textOf = (doc, number) => BREAKPOINTS.lineText(doc.line(number).text);
        return !mark.edited || BREAKPOINTS.isSameLine(textOf(from, line), textOf(to, mark.line)) ? mark.line : 0;
    }

    /* ---- Asking ---- */

    function debugLineOnScreen(path, line, program = debugProgram()) {
        const lines = debugLinesOf(path, program);
        return lines && !lines.isSame ? debugLineAfter(lines.there, line, lines.base, lines.doc) : line;
    }

    function debugLineAtStart(path, line, program = debugProgram()) {
        if (program && !debugTexts.has(program)) return breakpointLineOnDisk(path, line); // It is only being prepared.
        const lines = debugLinesOf(path, program);
        return lines && !lines.isSame ? debugLineAfter(lines.back, line, lines.doc, lines.base) : line;
    }

    function debugTextState(path, program = debugProgram()) {
        const lines = debugLinesOf(path, program);
        if (lines) return lines.isSame ? 'same' : 'changed';
        const texts = program && debugTexts.get(program);
        const isOpen = state.openTabs.some(tab => isSourceTab(tab) && !tab.problem && tab.path === path);
        return texts && (isOpen || !texts.written || texts.written.some(other => FILE_MOVES.isWithin(path, other))) ? 'unknown' : 'same';
    }

    function breakpointLineOnDisk(path, line) {
        const tab = state.openTabs.find(other => isSourceTab(other) && !other.problem && other.path === path);
        const doc = tab && tab.modified ? tabDoc(tab) : null;
        const saved = doc && debugSavedDoc(tab);
        if (!saved) return line;
        const known = tab.savedLines;
        if (!known || known.doc !== doc || known.saved !== tab.saved) {
            tab.savedLines = { doc, saved: tab.saved, steps: MARKS.lineSteps(state.cmModule.ChangeSet.of(docChanges(doc, saved), doc.length), doc) };
        }
        return debugLineAfter(tab.savedLines.steps, line, doc, saved);
    }

    /* ---- The strip above a text that is not the one of the program ---- */

    function drawDebugStripsSoon() {
        const desk = breakpointDesk();
        clearTimeout(desk.strips);
        desk.strips = setTimeout(bind(drawDebugStrips), DEBUG_STRIP_MS);
    }

    // Which program has another text of this file. The one with the controls comes first.
    function debugStripOf(tab) {
        const first = debugProgram();
        const programs = activeDebugPrograms().filter(program => BREAKPOINT_FILES[program.adapter].test(tab.path) && debugTexts.has(program));
        const program = [first, ...programs].find(own => programs.includes(own) && debugTextState(tab.path, own) !== 'same');
        return program ? { program, state: debugTextState(tab.path, program) } : null;
    }

    function drawDebugStrips() {
        state.openTabs.filter(tab => isSourceTab(tab) && tabIsShown(tab)).forEach(tab => {
            const views = editorViewsOf(tab);
            const strip = views.length ? debugStripOf(tab) : null;
            views.forEach(view => drawDebugStrip(view, strip));
        });
    }

    function drawDebugStrip(view, strip) {
        const host = view.dom.parentElement;
        if (!host) return;
        const old = host.querySelector(':scope > .cs-debug-strip');
        if (!strip) {
            if (old) keepDebugTextInPlace(view, () => old.remove());
            return;
        }
        const { program, state: now } = strip;
        const look = `${program.id} ${now} ${program.can.restart} ${canWrite()}`;
        if (old && old.dataset.look === look) return;
        const text = now === 'changed' ? tr('codeStudio.debugTextChanged', 'Changed since the start. The debugger runs with the old version.')
            : tr('codeStudio.debugTextUnknown', 'This file was changed since the start. The lines may have moved.');
        const element = document.createElement('div');
        element.className = 'cs-debug-strip';
        element.dataset.look = look;
        element.dataset.state = now;
        element.innerHTML = `<span role="status">${csIcon('info', 14)}<span></span></span>`;
        element.querySelector('[role="status"] > span').textContent = text;
        const button = studioButton('cs-btn is-small', () => restartWithNewText(program, button));
        button.innerHTML = `${csIcon('restart', 14)}<span></span>`;
        button.lastChild.textContent = tr('codeStudio.debugTextRestart', 'Restart');
        button.disabled = !program.can.restart || !canWrite();
        element.append(button);
        const focused = old && old.contains(document.activeElement);
        if (old) old.replaceWith(element);
        else keepDebugTextInPlace(view, () => host.insertBefore(element, view.dom));
        if (focused) button.focus({ preventScroll: true });
    }

    // Whoever presses this wants to debug what is on the screen, so every text that has such a strip is saved before. What cannot
    // be saved says why in its tab, and the program goes on with the old text.
    async function restartWithNewText(program, button) {
        const instance = state;
        const tabs = state.openTabs.filter(tab => isSourceTab(tab) && !tab.problem && BREAKPOINT_FILES[program.adapter].test(tab.path) && debugTextState(tab.path, program) !== 'same');
        button.disabled = true;
        for (const tab of tabs) {
            if ((tab.modified || tab.pendingSave) && !await saveForRun(instance, () => saveTabWithActions(instance, tab), [tab])) {
                button.disabled = false;
                return;
            }
        }
        if (!isLiveInstance(instance)) return;
        runWithInstance(instance, () => {
            if (!activeDebugPrograms().includes(program)) return; // It has ended by itself.
            chooseDebugProgram(program.id);
            runCommand('debug-start');
        });
    }

    // The strip takes room above the text. What somebody is reading stays where it is, unless it is the very top.
    function keepDebugTextInPlace(view, change) {
        const { scrollDOM } = view;
        const { scrollTop } = scrollDOM;
        const before = view.dom.getBoundingClientRect().top;
        change();
        if (scrollTop > 0) scrollDOM.scrollTop = scrollTop + view.dom.getBoundingClientRect().top - before;
    }

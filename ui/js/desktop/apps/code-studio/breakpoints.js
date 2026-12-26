    // Breakpoints: what the store has, at the lines of the text on the screen, and what a debugger gets of it. A breakpoint
    // belongs to a line of code and not to a number. In an open file it is a mark (editor-marks.js), which follows every edit;
    // 200 ms after the last one the store gets the new lines. In a file that nobody watches it is looked for by its text, see
    // breakpoint-files.js. breakpoint-model.js has the rules.
    //   breakpointsOf(path) -> [breakpoint]      see debug-store-model.js; as they are on the screen at this moment
    //   setBreakpoint(path, line, more)          sets one, or gives the one on this line other values. Returns '' or why not
    //   toggleBreakpoint(path, line)             sets one or takes it away
    //   removeBreakpoints(places, text)          [{ path, id }]; text says it in the status bar, beside "Undo"
    //   breakpointItems(path, line, id)          the menu of a line. id: the breakpoint it is about, '' for none
    //   breakpointStanding(path, item) -> { look, reason, detail, line }     what is true of it now, see standingOf() in
    //                                            breakpoint-model.js; line is one of the screen
    //   breakpointSign(item, look) -> { kind, text }      for an element .cs-gutter-sign[data-sign="breakpoint"]
    //   breakpointTitle(item, reason, detail, line)    in words, one line each; breakpointWords(item, reason, line) for a screen
    //                                       reader. line: where the debugger has put it, 0 for its own line
    //   adapterOfBreakpoint(path) -> 'go' | 'python' | 'node' | ''     '' where no breakpoint can be set
    //   tabTakesBreakpoints(tab)                 a file of the workspace, or a tab with a text from somewhere else whose view has
    //                                            the marks and the lane for signs: { path, view, takesBreakpoints: true }. Once it
    //                                            is there, drawBreakpointsSoon() shows them
    //   breakpointAbilities(adapter)             canDo() of dap-adapters.js as the debugger has last said it itself
    //   adapterBreakpoints(adapter, program) -> { files: [{ path, breakpoints }], functions, exceptions }     only for
    //                                            debug-program.js: all that are on and fit the language, in the form of
    //                                            dap-breakpoints.js, in lines of the text that the program has. Without a
    //                                            program in those of the disk: for a start
    // The marks have the sources 'breakpoint' (where it belongs) and 'breakpoint-moved' (where the debugger has put it while
    // the program runs). Their fields are only what the sign shows.

    const BREAKPOINTS = window.CodeStudioBreakpointModel;
    const BREAKPOINT_FILES = { go: /\.go$/i, python: /\.pyw?$/i, node: /\.(?:[cm]?[jt]s|[jt]sx|vue|svelte|astro)$/i };
    const BREAKPOINT_WRITE_MS = 200;
    const BREAKPOINT_CUT_MS = 120000;      // a line that was cut and is pasted again keeps its breakpoint
    const BREAKPOINT_UNDO_MS = 8000;

    // known: what an edit has taken away, by id: undo brings it back. waiting: tabs whose marks the store does not have yet.
    const breakpointDesks = new WeakMap();

    function breakpointDesk() {
        let desk = breakpointDesks.get(state);
        if (!desk) {
            desk = { workspaceId: state.workspaceId, known: new Map(), tabs: new WeakMap(), waiting: new Set(), timer: 0, strips: 0, drawing: false, undo: null, once: null, unkept: false };
            breakpointDesks.set(state, desk);
            const instance = state;
            registerDisposer(() => clearBreakpointDesk(instance));
        }
        return desk;
    }

    function clearBreakpointDesk(instance) {
        const desk = breakpointDesks.get(instance);
        if (desk) [desk.timer, desk.strips, desk.undo && desk.undo.timer].forEach(clearTimeout);
        breakpointDesks.delete(instance);
    }

    on('workspace', () => {
        if (breakpointDesk().workspaceId !== state.workspaceId) clearBreakpointDesk(state);
        drawBreakpointsSoon();
    });

    function adapterOfBreakpoint(path) { return Object.keys(BREAKPOINT_FILES).find(adapter => BREAKPOINT_FILES[adapter].test(path)) || ''; }

    function tabTakesBreakpoints(tab) { return !!tab && (isSourceTab(tab) || !!tab.takesBreakpoints) && !!adapterOfBreakpoint(tab.path); }

    // Another window can have another text of the same file. What counts here is the line that this window shows.
    function breakpointsOf(path) {
        writeBreakpoints();
        const items = debugStore().files[path] || [];
        if (!items.length) return items;
        const tab = breakpointTabOf(path);
        const lines = tab ? new Map(editorMarks(breakpointEditor(tab), 'breakpoint').map(({ id, line }) => [id, line])) : breakpointLinesOnDisk(path, items);
        return items.map(item => ((lines.get(item.id) || item.line) === item.line ? item : { ...item, line: lines.get(item.id) }));
    }

    /* ---- The marks of one tab ---- */

    // A tab behind the others has the state of its editor. null without one: the text field has no marks.
    function breakpointEditor(tab) {
        const [view] = editorViewsOf(tab);
        const rest = !view && tab.editorSnapshot;
        return view ? view.state : rest && rest.state && rest.state.doc ? rest.state : null;
    }

    // doc: the text the marks stand in. gone: ids that an edit has taken away and the store still has. astray: id -> text of the
    // line it stands on instead of its own. cut: those that were taken away, for a paste. ranges: what was written in this
    // moment, as places in the text.
    function breakpointTab(tab) {
        const { tabs } = breakpointDesk();
        if (!tabs.has(tab)) tabs.set(tab, { doc: null, lines: 0, gone: new Set(), astray: new Map(), cut: [], ranges: [], disk: false, settling: false });
        return tabs.get(tab);
    }

    const breakpointLineAt = (doc, place) => doc.lineAt(Math.min(place, doc.length)).number;

    // Brings the marks of a tab in line with the store. One that has a mark keeps its line: that is where its code is in this
    // text, also when another window has another text of the file.
    function placeBreakpoints(tab) {
        const editorState = breakpointEditor(tab);
        if (!editorState || !tabTakesBreakpoints(tab)) return;
        const items = debugStore().files[tab.path] || [];
        const marks = editorMarks(editorState, 'breakpoint');
        if (!items.length && !marks.length) return;
        const { doc } = editorState;
        const { known } = breakpointDesk();
        const record = breakpointTab(tab);
        const byId = new Map(items.map(item => [item.id, item]));
        const lines = new Map(marks.filter(mark => byId.has(mark.id) || known.has(mark.id)).map(mark => [mark.id, mark.line]));
        const fresh = items.filter(item => !lines.has(item.id) && !record.gone.has(item.id));
        record.doc = doc;
        BREAKPOINTS.reanchor(fresh, { lines: doc.lines, textOf: line => doc.line(line).text }, new Set(lines.values())).forEach(({ line, found }, id) => {
            const { line: before, text } = byId.get(id);
            if (line > doc.lines) return; // It waits in the store for the text to grow again.
            const now = BREAKPOINTS.lineText(doc.line(line).text);
            lines.set(id, line);
            if (!found) record.astray.set(id, now);
            if (line !== before || (found && text !== now)) writeBreakpointsSoon(tab);
        });
        showBreakpointMarks(tab, lines, marks);
    }

    // lines: id -> line. The marks that are there stay the same objects as far as nothing about them is different.
    function showBreakpointMarks(tab, lines, marks) {
        const items = new Map((debugStore().files[tab.path] || []).map(item => [item.id, item]));
        const edited = new Map(marks.map(mark => [mark.id, !!mark.edited]));
        const moved = [];
        const shown = [...lines].map(([id, line]) => {
            const item = items.get(id) || breakpointDesk().known.get(id);
            const { look, reason, detail, line: other } = breakpointStanding(tab.path, { ...item, line });
            const sign = { id, ...breakpointSign(item, look), tone: ['on', 'waiting'].includes(look) ? 'danger' : undefined, title: breakpointTitle(item, reason, detail) };
            if (other) moved.push({ ...sign, line: other });
            return { ...sign, line, tone: other ? undefined : sign.tone, elsewhere: !!other, edited: edited.get(id) };
        });
        setEditorMarks(tab, 'breakpoint', shown);
        setEditorMarks(tab, 'breakpoint-moved', moved);
    }

    // The store, a program and the settings change several times in one moment.
    function drawBreakpointsSoon() {
        const desk = breakpointDesk();
        if (desk.drawing) return;
        desk.drawing = true;
        Promise.resolve().then(bind(() => {
            if (breakpointDesk() !== desk) return;
            desk.drawing = false;
            state.openTabs.filter(tabTakesBreakpoints).forEach(placeBreakpoints);
        }));
    }

    on('editor-mount', ({ tab }) => {
        if (!adapterOfBreakpoint(tab.path)) return;
        const record = breakpointTab(tab);
        const { doc } = breakpointEditor(tab);
        if (record.doc && !record.doc.eq(doc)) Object.assign(record, { gone: new Set(), astray: new Map(), cut: [], ranges: [] }); // Another text has taken its place.
        placeBreakpoints(tab);
    });
    on('debug-state', ({ change }) => { if (['store', 'breakpoints', 'state', 'end'].includes(change)) drawBreakpointsSoon(); });

    /* ---- Following the text ---- */

    on('file-change', ({ tab, changes }) => {
        const { tabs } = breakpointDesk();
        if (!tabs.has(tab) && !(debugStore().files[tab.path] || []).length) return;
        const record = breakpointTab(tab);
        const editorState = breakpointEditor(tab);
        if (!editorState || !changes) { // A text field, or a text that has replaced the one before.
            writeBreakpointsSoon(tab);
            return;
        }
        record.before = record.doc;
        record.changes = changes;
        record.doc = editorState.doc;
        if (record.ranges.length) record.ranges = record.ranges.map(range => range.map(place => changes.mapPos(place)));
        record.cut.forEach(entry => { entry.place = changes.mapPos(entry.place); });
        // Typing in one line writes no line anew.
        const written = [];
        let whole = 0;
        changes.iterChanges((_from, _to, from, to, text) => {
            written.push([from, to]);
            whole += text.lines > 1 ? 2 : 1;
        }, true);
        if (whole > 1) {
            record.ranges.push(...written);
            settleBreakpointsSoon(tab);
        }
        writeBreakpointsSoon(tab);
    });

    // Comes right behind the change, for each of its transactions.
    on('editor-marks', ({ tab, source, marks, lost }) => {
        if (source !== 'breakpoint') return;
        const record = breakpointTab(tab);
        const { known } = breakpointDesk();
        const items = new Map((debugStore().files[tab.path] || []).map(item => [item.id, item]));
        marks.forEach(({ id }) => { if (record.gone.delete(id) && items.has(id)) known.delete(id); }); // An undo was faster than the store.
        if (marks.some(({ id }) => !items.has(id) && !known.has(id))) drawBreakpointsSoon(); // Removed since then, so undo brings nothing back.
        if (!lost.length) return;
        const { before, changes } = record;
        lost.forEach(({ id, line }) => {
            const item = items.get(id) || known.get(id);
            if (!item || !before) return;
            const own = before.line(Math.min(line, before.lines));
            const words = BREAKPOINTS.lineText(own.text);
            const text = record.astray.get(id) === words ? item.text : words;
            known.set(id, { ...item, line, text });
            record.gone.add(id);
            record.cut = [...record.cut.filter(entry => entry.id !== id), { id, place: changes.mapPos(own.from), time: performance.now() }];
        });
        settleBreakpointsSoon(tab);
    });

    on('file-disk', ({ tab }) => { if (breakpointDesk().tabs.has(tab)) breakpointTab(tab).disk = breakpointTab(tab).settling; });

    // An editor cannot get other marks while it is changing.
    function settleBreakpointsSoon(tab) {
        const record = breakpointTab(tab);
        if (record.settling) return;
        record.settling = true;
        Promise.resolve().then(bind(() => {
            const { disk } = record;
            Object.assign(record, { settling: false, disk: false });
            if (state.openTabs.includes(tab) && breakpointEditor(tab)) settleBreakpoints(tab, record, disk);
            record.ranges = [];
        }));
    }

    // A line that was taken out and written again in the same moment takes its breakpoint along: the neighbour of a line that is
    // moved with Alt+Up, lines that are sorted, a text that Aura, a formatter or the disk has written. disk: what is not found
    // stays at its number and keeps looking for its text: the next branch may have it again.
    function settleBreakpoints(tab, record, disk) {
        const { doc } = breakpointEditor(tab);
        const { known } = breakpointDesk();
        const marks = editorMarks(breakpointEditor(tab), 'breakpoint');
        const items = new Map((debugStore().files[tab.path] || []).map(item => [item.id, item]));
        const textAt = line => BREAKPOINTS.lineText(doc.line(line).text);
        const textOf = id => (known.get(id) || items.get(id) || { text: '' }).text;
        const ranges = record.ranges.map(range => range.map(place => breakpointLineAt(doc, place)));
        const lines = new Map(marks.map(mark => [mark.id, mark.line]));
        const now = performance.now();
        record.cut = record.cut.filter(({ id, time }) => !lines.has(id) && known.has(id) && now - time < BREAKPOINT_CUT_MS);
        const strange = marks.filter(({ id, line }) => textOf(id) && textAt(line) !== textOf(id) && (record.astray.has(id) || ranges.some(([first, last]) => line >= first && line <= last)));
        const parted = [...record.cut.map(({ id, place }) => ({ id, text: textOf(id), was: breakpointLineAt(doc, place) })), ...strange.map(({ id, line }) => ({ id, text: textOf(id), was: line }))];
        const waiting = new Set(strange.map(({ id }) => id));
        const taken = new Set(marks.filter(({ id }) => !waiting.has(id)).map(({ line }) => line));
        const claimed = BREAKPOINTS.claimLines(parted, { ranges, textOf: line => doc.line(line).text, taken });
        claimed.forEach((line, id) => {
            lines.set(id, line);
            record.astray.delete(id);
        });
        if (disk) parted.filter(({ id }) => !claimed.has(id)).forEach(({ id, text, was }) => {
            const others = new Set([...lines].filter(([other]) => other !== id).map(([, line]) => line));
            const line = lines.has(id) ? was : BREAKPOINTS.freeLine(was, doc.lines, others);
            if (line > doc.lines) return;
            lines.set(id, line);
            if (!BREAKPOINTS.isSameLine(text, textAt(line))) record.astray.set(id, textAt(line));
        });
        lines.forEach((_line, id) => record.gone.delete(id));
        if (claimed.size || lines.size > marks.length) showBreakpointMarks(tab, lines, marks);
        writeBreakpointsSoon(tab);
    }

    function writeBreakpointsSoon(tab) {
        const desk = breakpointDesk();
        desk.waiting.add(tab);
        clearTimeout(desk.timer);
        desk.timer = setTimeout(bind(writeBreakpoints), BREAKPOINT_WRITE_MS);
    }

    // The lines of the marks go into the store. Whoever asks for breakpoints does not have to wait for the pause.
    function writeBreakpoints() {
        const desk = breakpointDesks.get(state);
        if (!desk || !desk.waiting.size) return;
        const tabs = [...desk.waiting].filter(tab => state.openTabs.includes(tab));
        clearTimeout(desk.timer);
        desk.waiting.clear();
        const changed = new Map();
        tabs.forEach(tab => {
            const items = debugStore().files[tab.path] || [];
            const next = breakpointEditor(tab) ? followBreakpointMarks(tab, items) : findBreakpointLines(tab, items);
            if (next !== items) changed.set(tab.path, next);
        });
        if (!changed.size) return;
        changeDebugStore(store => { changed.forEach((items, path) => { store.files[path] = items; }); });
        const stored = debugStore().files;
        changed.forEach((_items, path) => (stored[path] || []).forEach(({ id }) => desk.known.delete(id)));
    }

    function followBreakpointMarks(tab, items) {
        const { known } = breakpointDesk();
        const record = breakpointTab(tab);
        const editorState = breakpointEditor(tab);
        const { doc } = editorState;
        const next = BREAKPOINTS.followed(items, {
            marks: editorMarks(editorState, 'breakpoint'), gone: record.gone, astray: record.astray, known: id => known.get(id) || null, textOf: line => doc.line(line).text
        });
        // One whose line was joined with that of another one: its mark is still there.
        const kept = new Set(next.map(({ id }) => id));
        items.filter(({ id }) => !kept.has(id) && !known.has(id)).forEach(item => known.set(item.id, item));
        record.gone.clear();
        return next;
    }

    // The text field that stands in for the editor has no marks. As long as no line comes or goes, a line is the same one.
    function findBreakpointLines(tab, items) {
        const record = breakpointTab(tab);
        const rows = String(tab.content).split('\n');
        const isSame = record.lines === rows.length;
        record.lines = rows.length;
        const places = isSame ? new Map() : BREAKPOINTS.reanchor(items, { lines: rows.length, textOf: line => rows[line - 1] });
        const next = items.map(item => {
            const { line, found } = places.get(item.id) || { line: item.line, found: true };
            const text = found && line <= rows.length ? BREAKPOINTS.lineText(rows[line - 1]) : item.text;
            return line === item.line && text === item.text ? item : { ...item, line, text };
        });
        return next.every((item, i) => item === items[i]) ? items : next.sort((a, b) => a.line - b.line);
    }

    /* ---- What is true of it now ---- */

    const breakpointCans = new Map(); // adapter -> what the last program could do

    function breakpointAbilities(adapter) { return breakpointCans.get(adapter) || DAP_ADAPTERS.canDo(adapter); }

    on('debug-state', ({ program, change }) => { if (program && change === 'state' && ['running', 'paused'].includes(program.state)) breakpointCans.set(program.adapter, program.can); });

    function breakpointStanding(path, item) {
        const { muted } = debugStore();
        const programs = activeDebugPrograms().map(program => {
            const fits = !path || BREAKPOINT_FILES[program.adapter].test(path);
            return { fits, sent: !path ? 1 : fits ? debugLineAtStart(path, item.line, program) : 0, mark: program.breakpoint(item.id), can: program.can, program };
        });
        const standing = BREAKPOINTS.standingOf(item, { muted, programs, ...(path ? breakpointFileState(path, item) : null) });
        if (!standing.line || !path) return { ...standing, line: 0 };
        // The debugger speaks of the text that it has.
        const { program } = programs.find(({ fits, mark }) => fits && mark && mark.line === standing.line);
        const line = debugLineOnScreen(path, standing.line, program);
        return { ...standing, line: line === item.line ? 0 : line };
    }

    // text: the count itself where it fits into the sign.
    function breakpointSign(item, look) {
        const form = BREAKPOINTS.formOf(item);
        const count = form === 'count' ? /\d+/.exec(item.hit) : null;
        return { kind: [form, { on: '', waiting: '' }[look] ?? look].filter(Boolean).join(' '), text: count ? (count[0].length < 3 ? count[0] : '#') : undefined };
    }

    // The parts of what it does, each with its name.
    function breakpointFacts({ condition, hit, log }) {
        return [
            condition && tr('codeStudio.breakpointIf', 'Condition: {{text}}', { text: condition }), hit && tr('codeStudio.breakpointHits', 'Count: {{text}}', { text: hit }),
            log && tr('codeStudio.breakpointLogs', 'Log text: {{text}}', { text: log })
        ].filter(Boolean);
    }

    const breakpointKind = item => (item.log ? tr('codeStudio.logpoint', 'Log point') : tr('codeStudio.breakpoint', 'Breakpoint'));

    // For the pointer: the number stands beside it.
    function breakpointTitle(item, reason, detail, line = 0) {
        return [breakpointKind(item), ...breakpointFacts(item), line && breakpointMovedText(line), reason && runText(reason), detail && DEBUG_VALUES.coverText(detail)].filter(Boolean).join('\n');
    }

    function breakpointMovedText(line) { return tr('codeStudio.breakpointMoved', 'The debugger stops in line {{line}}.', { line }); }

    function breakpointWords(item, reason, line = 0) {
        const place = item.name ? tr('codeStudio.breakpointOfFunction', 'function {{name}}', { name: item.name }) : tr('codeStudio.breakpointLine', 'line {{line}}', { line: item.line });
        return [breakpointKind(item), place, ...breakpointFacts(item), line && breakpointMovedText(line).replace(/[.。।]$/, ''), reason ? runText(reason).replace(/[.。।]$/, '') : tr('codeStudio.breakpointActive', 'active')].join(', ');
    }

    /* ---- What the debugger gets ---- */

    function adapterBreakpoints(adapter, program = null) {
        writeBreakpoints(); // Somebody may have typed a moment ago.
        const { files, functions, exceptions, muted } = debugStore();
        const wanted = items => (muted ? [] : items.filter(item => item.enabled));
        const once = breakpointOnce(program);
        const paths = Object.keys(files).filter(path => BREAKPOINT_FILES[adapter].test(path));
        if (once && !paths.includes(once.path)) paths.push(once.path);
        const lines = paths.map(path => {
            const items = wanted(breakpointsOf(path));
            const own = once && once.path === path ? [...items.filter(item => item.line !== once.line), { id: once.id, line: once.line, condition: '', hit: '', log: '' }] : items;
            return { path, breakpoints: breakpointsAtStart(path, own, program).map(({ id, line, condition, hit, log }) => ({ id, line, condition, hitCondition: hit, logMessage: log })) };
        });
        return {
            files: lines, functions: wanted(functions).map(({ id, name, condition, hit }) => ({ id, name, condition, hitCondition: hit })), exceptions: exceptions[adapter] || null
        };
    }

    // Lines that the program does not have are left out: on the same number stands something else there.
    function breakpointsAtStart(path, items, program) {
        const taken = new Set();
        return items.map(item => ({ ...item, line: program ? debugLineAtStart(path, item.line, program) : breakpointLineOnDisk(path, item.line) })).filter(({ line }) => line > 0 && !taken.has(line) && !!taken.add(line)).sort((a, b) => a.line - b.line);
    }

    // The changed lines of a file: which they are, and the bar beside their numbers. Everybody who speaks of "one change" asks
    // here: the bar, the look at the old lines (change-peek.js), staging and the diff editor.
    //
    //   tabChanges(tab)          the changes as they are at this moment, see changesOf() in change-model.js; always the same
    //                            array while neither the text nor Git has changed
    //   changeAt(tab, line)      the one at a line (from one), null without
    //   changeDiffConfig(cm)     { override } for Chunk.build(), MergeView and unifiedMergeView(): the diff of all of them
    //
    // A key costs nothing here: the edits are only remembered. In the next frame the chunks beside them are compared again; the
    // rest of the text is not read. Where that takes longer (a file that differs in thousands of places) the marks move with
    // their lines, and the comparison waits for a pause.

    const CHANGE_QUICK_MS = 4;        // what may be done in every frame while somebody types
    const CHANGE_PAUSE_MS = [150, 1000];
    const NO_CHANGES = Object.freeze([]);

    const changeParts = onceForEditor(cm => {
        const Change = cm.diff('a', 'b')[0].constructor; // Chunk.build() needs objects of this class, which has no other name.
        const refine = (a, b) => cm.diff(a, b, { scanLimit: 500, timeout: 20 });
        return { diff: { override: (a, b) => CHANGES.changeRanges(a, b, { refine }).map(range => new Change(...range)) } };
    });

    function changeDiffConfig(cm) {
        return changeParts(cm).diff;
    }

    // Mixed line ends stay in the text of the editor. Compared is without them, line for line the same.
    function comparedText(cm, tab, doc) {
        return tab.mixed ? cm.Text.of(doc.toString().replace(/\r\n/g, '\n').split('\n')) : doc;
    }

    function docLines(doc, from, to) {
        const lines = [];
        if (from < to) for (const cursor = doc.iterLines(from + 1, to + 1); !cursor.next().done;) lines.push(cursor.value);
        return lines;
    }

    function sameDocLines(a, a0, a1, b, b0, b1) {
        if (a1 - a0 !== b1 - b0) return false;
        for (let line = 0; line < a1 - a0; line += 1) if (a.line(a0 + line + 1).text !== b.line(b0 + line + 1).text) return false;
        return true;
    }

    function tabChanges(tab) {
        const base = tab.gitBase;
        const cm = state.cmModule;
        const doc = base && base.state === 'ready' ? tabDoc(tab) : null;
        if (!doc || !cm || isHugeText(doc) || isHugeText(base.head.doc)) {
            tab.changes = null;
            return NO_CHANGES;
        }
        const old = tab.changes;
        if (old && old.doc === doc && old.base === base) return old.list;
        const started = performance.now();
        const text = comparedText(cm, tab, doc);
        // edits lead from old.doc to old.last. When that is the text of now, only what is beside them is compared again.
        const follow = !!old && !tab.mixed && old.last === doc && !!old.edits;
        const chunksOf = (side, chunks, before) => (follow && before === side
            ? cm.Chunk.updateB(chunks, side.doc, text, old.edits, changeDiffConfig(cm))
            : old && old.doc === doc && before === side ? chunks : cm.Chunk.build(side.doc, text, changeDiffConfig(cm)));
        const headChunks = chunksOf(base.head, old && old.headChunks, old && old.base.head);
        const indexChunks = base.index === base.head ? null : chunksOf(base.index, old && old.indexChunks, old && old.base.index);
        const hunks = (chunks, side) => chunks.map(chunk => CHANGES.hunkOfChunk(chunk, side.doc, text)).filter(Boolean);
        const list = CHANGES.changesOf({
            head: hunks(headChunks, base.head), index: indexChunks && hunks(indexChunks, base.index), lines: text.lines, created: base.head.missing,
            sameText: (a0, a1, i0, i1) => sameDocLines(base.head.doc, a0, a1, base.index.doc, i0, i1)
        });
        tab.changes = { base, doc, last: doc, edits: null, headChunks, indexChunks, list, cost: performance.now() - started };
        return list;
    }

    function changeAt(tab, line) {
        const list = tabChanges(tab);
        return list.length ? CHANGES.changeAtLine(list, line - 1, tabDoc(tab).lines) : null;
    }

    function changeMarksOn() {
        return editorSettings().changeMarks;
    }

    // Brings the marks up to date, and everything that stands on them.
    function showTabChanges(tab) {
        cancelAnimationFrame(tab.changeFrame);
        clearTimeout(tab.changeTimer);
        tab.changeFrame = tab.changeTimer = 0;
        const [view] = editorViewsOf(tab);
        if (!view) return;
        const list = changeMarksOn() || tab.blameOn || blameLineOn() ? tabChanges(tab) : NO_CHANGES;
        const marks = changeMarksOn() ? list.flatMap(change => change.marks.map(mark => ({ ...mark, went: change.kind === 'del' ? (change.base === 'head' ? change.a1 - change.a0 : change.i1 - change.i0) : 0 }))) : NO_CHANGES;
        // A mark that only counts as edited because somebody typed in its line is still the right one.
        const shown = editorMarks(view.state, 'change');
        const same = shown.length === marks.length && marks.every((mark, index) => ['line', 'toLine', 'tone', 'staged', 'below', 'went'].every(name => shown[index][name] === mark[name]));
        if (!same) {
            setEditorMarks(tab, 'change', marks);
            showChangePlaces(tab, marks);
        }
        syncChangePeek(tab);
        blameLinesMoved(tab);
    }

    // The scroll bar has the places of all of them, a block of lines as one bar. They move with the text by themselves.
    function showChangePlaces(tab, marks) {
        editorViewsOf(tab).forEach(view => {
            const { doc } = view.state;
            ['add', 'mod', 'del'].forEach(tone => {
                const places = [];
                marks.forEach(mark => {
                    if (mark.tone !== tone) return;
                    for (let line = mark.line; line <= Math.min(mark.toLine || mark.line, doc.lines); line += 1) places.push(doc.line(line).from);
                });
                setScrollMarks(view, `change-${tone}`, places);
            });
        });
    }

    function scheduleTabChanges(tab) {
        if (!tab.gitBase || tab.gitBase.state !== 'ready' || !editorViewsOf(tab).length) return;
        const cost = tab.changes ? tab.changes.cost : 0;
        const show = bind(() => { if (state.openTabs.includes(tab)) showTabChanges(tab); });
        if (cost <= CHANGE_QUICK_MS) {
            if (!tab.changeFrame) tab.changeFrame = requestAnimationFrame(show);
            return;
        }
        clearTimeout(tab.changeTimer);
        tab.changeTimer = setTimeout(show, Math.min(CHANGE_PAUSE_MS[1], Math.max(CHANGE_PAUSE_MS[0], cost * 6)));
    }

    // Only the first editor of a tab tells: the second one follows it.
    registerEditorExtension('changes', {
        create: (tab, cm) => cm.EditorView.updateListener.of(bind(update => {
            const { changes } = tab;
            if (update.geometryChanged && update.view.csCodeRoom) keepCodeRoom(update.view);
            if (update.startState.readOnly !== update.state.readOnly) setTimeout(bind(() => syncChangePeek(tab)), 0);
            if (!update.docChanged || !changes || update.view !== tab.view) return;
            const known = changes.last === update.startState.doc;
            changes.edits = !known ? null : changes.edits ? changes.edits.composeDesc(update.changes.desc) : update.changes.desc;
            changes.last = known ? update.state.doc : null;
        }))
    });

    on('file-change', ({ tab }) => scheduleTabChanges(tab));
    on('editor-mount', ({ tab }) => showTabChanges(tab));
    on('settings', ({ source }) => {
        if (source !== 'editor') return;
        state.openTabs.forEach(tab => {
            if (!editorViewsOf(tab).length) return;
            showTabChanges(tab);
        });
    });

    // What stands between the lines (the card of a change, the row of a conflict) stays in sight while long lines are moved
    // sideways. The style needs to know for that where the code begins and how much of its width can be seen.
    const NARROW_ROOM = 440; // pixels; the card of a change does not fit into one row there

    function keepCodeRoom(view) {
        view.csCodeRoom = true;
        view.requestMeasure({
            key: 'code-room',
            read: () => {
                const { scrollDOM, contentDOM } = view;
                const left = Math.round(contentDOM.getBoundingClientRect().left - scrollDOM.getBoundingClientRect().left + scrollDOM.scrollLeft);
                return [left + 'px', Math.max(0, scrollDOM.clientWidth - left) + 'px'];
            },
            write: ([left, room]) => {
                const { style, dataset } = view.scrollDOM;
                const size = parseInt(room, 10) < NARROW_ROOM ? 'narrow' : '';
                if ((dataset.codeRoom || '') !== size) dataset.codeRoom = size;
                if (style.getPropertyValue('--cs-code-left') !== left) style.setProperty('--cs-code-left', left);
                if (style.getPropertyValue('--cs-code-room') !== room) style.setProperty('--cs-code-room', room);
            }
        });
    }

    /* ---- The bar ---- */

    // What the colour says, in words.
    function changeMarkTitle({ tone, staged, line, toLine, went }) {
        const count = went || toLine - line + 1;
        const text = tone === 'add' ? countedText('codeStudio.changeAdded', ['1 new line', '1 new line', '{{count}} new lines'], count)
            : tone === 'del' ? countedText('codeStudio.changeDeleted', ['1 line deleted here', '1 line deleted here', '{{count}} lines deleted here'], count)
                : countedText('codeStudio.changeModified', ['1 changed line', '1 changed line', '{{count}} changed lines'], count);
        return staged ? tr('codeStudio.changeIsStaged', '{{text}}, staged', { text }) : text;
    }

    registerGutterSign('change', {
        lane: 'bar', order: 10,
        sign: mark => ({ kind: [mark.staged ? 'staged' : '', mark.below ? 'below' : ''].filter(Boolean).join(' '), title: changeMarkTitle(mark) }),
        press: ({ tab, view, line }) => toggleChangePeek(tab, view, line),
        menu: ({ tab, view, line, event }) => openChangeMenu(tab, view, line, event)
    });

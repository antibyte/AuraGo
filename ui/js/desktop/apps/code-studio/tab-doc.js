    // The text of a file tab, whether an editor shows it or not. Call these inside the window of the tab (runWithInstance).
    //
    //   tabDoc(tab)                                               the document (Text of CodeMirror), null without one
    //   applyTabChanges(tab, changes, 'input.ai')                 one step of undo; false when nothing changed
    //   applyTabText(tab, next)                                   takes over another text, the caret and the marks stay
    //   undoTab(tab), redoTab(tab)                                also for a tab in the background
    //   updateEditorStates(tab, editorState => spec or null)      effects for every editor of the tab, shown or resting
    //
    // applyTabChanges() is the only way a part of the studio changes the text of a tab: formatting, replacing in files, language
    // servers, conflicts, Aura and the version on disk all go through it. So everything that follows from a change happens for
    // each of them, whether the tab is on screen or not: the marks move, the tab is unsaved, its draft is written, auto save runs.
    // changes are those of CodeMirror: { from, to, insert }, an array of them, or a ChangeSet. Nothing here asks whether the
    // desktop is read-only: whoever changes a text in the name of the user asks canWrite() first. The tab counts as modified
    // afterwards; who knows that the text is the one on disk sets tab.saved = tab.text and calls updateTabModified(tab).

    function tabDoc(tab) {
        const cm = state.cmModule;
        if (!isSourceTab(tab) || tab.problem || !cm) return null;
        if (tab.view && tab.view.state && tab.view.state.doc) return tab.view.state.doc;
        if (typeof tab.text !== 'string') return tab.text;
        const doc = cm.Text.of(tab.text.split('\n'));
        // The text field reads strings. Everybody else can share the document from now on.
        if (state.editorType === 'codemirror') shareTabDocument(tab, doc);
        return doc;
    }

    // annotations go along, for a bridge that has to know its own changes again. joined: true leaves it to CodeMirror which
    // changes are one step of undo, as while typing.
    function applyTabChanges(tab, changes, userEvent = 'input', { annotations = [], joined = false } = {}) {
        if (!isSourceTab(tab) || tab.problem || !changes) return false;
        const cm = state.cmModule;
        if (!cm || state.editorType !== 'codemirror' || (tab.view && tab.view.textarea)) return changePlainTab(tab, changes);
        const spec = { changes, userEvent, annotations: joined ? annotations : [cm.isolateHistory.of('full'), ...annotations] };
        const transaction = (tab.view ? tab.view.state : restingState(cm, tab)).update(spec);
        if (!transaction.docChanged) return false;
        dispatchTab(tab, transaction);
        return true;
    }

    // Only the lines that differ change, so the folds and everything drawn at a line stay where they belong.
    function applyTabText(tab, next, userEvent = 'input.sync') {
        return next !== editorValue(tab) && applyTabChanges(tab, textChanges(tab, next), userEvent);
    }

    function undoTab(tab) {
        return runTabHistory(tab, 'undo');
    }

    function redoTab(tab) {
        return runTabHistory(tab, 'redo');
    }

    // Two editors of one file share the history of the first.
    function runTabHistory(tab, name) {
        const cm = state.cmModule;
        if (!isSourceTab(tab) || !cm || !canWrite()) return false;
        if (tab.view) return !!tab.view.state && cm[name](tab.view);
        const rest = tab.editorSnapshot && tab.editorSnapshot.state;
        if (!rest || !DOC.sameText(rest.doc, tab.text)) return false;
        return cm[name]({ state: rest, dispatch: transaction => dispatchTab(tab, transaction) });
    }

    // Behind the scenes a tab keeps the state of its editor. A tab that never had an editor gets one with a history, which its
    // editor takes over later.
    function restingState(cm, tab) {
        const rest = tab.editorSnapshot && tab.editorSnapshot.state;
        if (rest && rest.doc && DOC.sameText(rest.doc, tab.text)) return rest;
        const fresh = newEditorState(cm, tab, 0);
        shareTabDocument(tab, fresh.doc);
        return fresh;
    }

    function dispatchTab(tab, transaction) {
        if (tab.view) {
            tab.view.dispatch(transaction);
            return;
        }
        tab.editorSnapshot = Object.assign({ selection: null, top: 0, left: 0 }, tab.editorSnapshot, { state: transaction.state });
        if (!transaction.docChanged) return;
        noteTabChange(tab, transaction.changes, transaction.newDoc);
        tellMovedMarks(tab, transaction);
    }

    // The text field has no transactions: the whole text is written, and undo of the browser starts over.
    function changePlainTab(tab, changes) {
        const before = editorValue(tab);
        const list = (Array.isArray(changes) ? changes : [changes]).filter(change => change && Number.isFinite(change.from))
            .sort((a, b) => b.from - a.from);
        const after = list.reduce((text, { from, to = from, insert = '' }) => text.slice(0, from) + insert + text.slice(to), before);
        if (after === before) return false;
        if (tab.view && tab.view.textarea) tab.view.setValue(after);
        else {
            tab.editorSnapshot = tab.secondaryEditorSnapshot = null;
            updateTabContent(tab, after);
            scheduleAutoSave(tab);
            drawEditorState(tab);
        }
        return true;
    }

    // The changes that turn the text of the tab into another one ("\n" between the lines).
    function textChanges(tab, text) {
        const before = tabDoc(tab);
        if (!before) return editorValue(tab) === text ? [] : [differingPart(editorValue(tab), text)];
        return docChanges(before, state.cmModule.Text.of(String(text).split('\n')));
    }

    // The same for two documents: line by line, and inside of a line only the part that differs.
    function docChanges(before, after) {
        const cm = state.cmModule;
        const changes = [];
        for (const chunk of cm.Chunk.build(before, after, { scanLimit: 500, timeout: 200 })) {
            // A part at the end of the text has no line break behind it: the one in front of it belongs to it then.
            const atEnd = chunk.toA > before.length || chunk.toB > after.length;
            const from = atEnd ? Math.max(0, chunk.fromA - 1) : chunk.fromA;
            const newFrom = atEnd ? Math.max(0, chunk.fromB - 1) : chunk.fromB;
            const old = before.sliceString(from, Math.min(chunk.toA, before.length)).split('\n');
            const next = after.sliceString(newFrom, Math.min(chunk.toB, after.length)).split('\n');
            if (old.length !== next.length) {
                changes.push({ from, to: Math.min(chunk.toA, before.length), insert: next.join('\n') });
                continue;
            }
            let at = from;
            old.forEach((line, index) => {
                const part = differingPart(line, next[index]);
                if (line !== next[index]) changes.push({ from: at + part.from, to: at + part.to, insert: part.insert });
                at += line.length + 1;
            });
        }
        // The library loses a line break when an empty line comes or goes behind an empty first line.
        return cm.ChangeSet.of(changes, before.length).apply(before).eq(after) ? changes : [differingPart(before.toString(), after.toString())];
    }

    function differingPart(before, after) {
        let from = 0;
        const least = Math.min(before.length, after.length);
        while (from < least && before.charCodeAt(from) === after.charCodeAt(from)) from += 1;
        let tail = 0;
        while (tail < least - from && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail += 1;
        return { from, to: before.length - tail, insert: after.slice(from, after.length - tail) };
    }

    // Returns how many states were reached. A spec holds effects only; a text is changed with applyTabChanges(). Not while an
    // editor of the tab is updating (in update() of an extension): CodeMirror does not allow that.
    function updateEditorStates(tab, specOf) {
        let reached = 0;
        const views = editorViewsOf(tab);
        views.forEach(view => {
            const spec = specOf(view.state);
            if (!spec) return;
            view.dispatch(spec);
            reached += 1;
        });
        if (!views.length) ['editorSnapshot', 'secondaryEditorSnapshot'].forEach(name => {
            const rest = tab && tab[name];
            const spec = rest && rest.state && rest.state.doc ? specOf(rest.state) : null;
            if (!spec) return;
            tab[name] = Object.assign({}, rest, { state: rest.state.update(spec).state });
            reached += 1;
        });
        return reached;
    }

    // The editors of a tab that are CodeMirror, the one with the history first.
    function editorViewsOf(tab) {
        return tab ? [tab.view, tab.secondaryView].filter(view => view && view.state && view.state.doc) : [];
    }

    // Marks at the lines of a text: changes, search matches, problems, conflicts, breakpoints, findings of a review, failed
    // tests. This file only keeps them at their lines; editor-gutter.js, the minimap and the scroll bar draw them.
    //
    //   setEditorMarks(tab, 'breakpoint', [{ line: 12, tone: 'danger', id: 'b7' }])   all marks of this source, [] for none
    //   editorMarks(view.state).breakpoint            as they are now, sorted; the same array until one of them changes
    //   MARKS.marksAt(marks, line)                    those that cover a line
    //   on('editor-marks', ({ tab, source, marks, lost }) => ...)     an edit has moved, changed or deleted some of them
    //   on('editor-mount', ({ tab }) => setEditorMarks(tab, ...))     a tab that never had an editor cannot keep marks
    //   setEditorMarks(tab, 'review', [{ line, toLine, tone: 'ai', id }])           the findings of a review, only these are teal
    //
    // A mark is { line, toLine, tone, ... }, from one, toLine included and the same as line when it is missing. More fields are
    // welcome and stay. edited: true appears when the text of its lines is not the one it was set for. Undo brings back the
    // marks that went with a deleted line: those with an id always, others unless their source was set again in between.
    // All editors of a tab have the same marks. The text field that stands in for CodeMirror has none.

    const MARKS = window.CodeStudioMarksModel;
    const NO_MARKS = Object.freeze([]);

    // What is too much for work that looks at a whole text. Ask isHugeText(doc) before change marks, lenses, guides and the
    // like; a line longer than lineLength gets no guides, swatches and hints, and the minimap reads its first shownColumns.
    const EDITOR_LIMITS = Object.freeze({ lines: 50000, length: 2 * 1024 * 1024, lineLength: 2000, shownColumns: 120, marks: 20000 });

    function isHugeText(doc) {
        return !!doc && (doc.lines > EDITOR_LIMITS.lines || doc.length > EDITOR_LIMITS.length);
    }

    let editorMarkCount = 0;

    // The value of the field: marks and sets by source, sets numbers the calls of setEditorMarks(). lost has the marks that
    // the last edit has taken away.
    const editorMarkParts = onceForEditor(cm => {
        const { StateEffect, StateField } = cm;
        const set = StateEffect.define();
        const all = StateEffect.define();
        // Marks that come back stand at places in the text: other edits may have moved their lines since.
        const back = StateEffect.define({
            map: (value, changes) => ({ ...value, places: value.places.map(place => ({ ...place, from: changes.mapPos(place.from, 1), to: changes.mapPos(place.to, 1) })) })
        });
        const field = StateField.define({
            create: () => ({ marks: {}, sets: {}, lost: {} }),
            update(value, transaction) {
                let next = transaction.docChanged ? moveEditorMarks(value, transaction) : value;
                for (const effect of transaction.effects) {
                    if (effect.is(set)) {
                        const { source, marks, number } = effect.value;
                        next = { marks: { ...next.marks, [source]: marks }, sets: { ...next.sets, [source]: number }, lost: next.lost };
                    } else if (effect.is(back)) next = returnEditorMarks(next, effect.value, transaction.newDoc);
                    else if (effect.is(all)) next = effect.value;
                }
                return next;
            }
        });
        const undo = cm.invertedEffects.of(transaction => {
            const value = transaction.docChanged && transaction.startState.field(field, false);
            return value ? marksToReturn(value, transaction).map(entry => back.of(entry)) : [];
        });
        return { set, all, back, field, extensions: [field, undo] };
    });

    // For every state of an editor that shall have marks, also for one outside of the tabs such as a comparison.
    function editorMarkExtensions(cm) {
        return editorMarkParts(cm).extensions;
    }

    const movedEditorMarks = new WeakMap();

    // The same value when the edit has left every mark alone. The history asks for the same transaction as the field.
    function moveEditorMarks(value, transaction) {
        if (movedEditorMarks.has(transaction)) return movedEditorMarks.get(transaction);
        const sources = Object.keys(value.marks).filter(source => value.marks[source].length);
        const steps = sources.length ? MARKS.lineSteps(transaction.changes, transaction.startState.doc) : [];
        const marks = {};
        const lost = {};
        sources.forEach(source => {
            const moved = MARKS.moveMarks(value.marks[source], steps);
            if (moved.marks === value.marks[source]) return;
            marks[source] = moved.marks;
            if (moved.lost.length) lost[source] = moved.lost;
        });
        const isSame = !Object.keys(marks).length;
        const next = isSame && !Object.keys(value.lost).length ? value : { marks: isSame ? value.marks : { ...value.marks, ...marks }, sets: value.sets, lost };
        movedEditorMarks.set(transaction, next);
        return next;
    }

    // The marks that do not get back to where they are now when only the text of the edit is taken back. That can also be one
    // that the edit has left alone: a new line in front of an empty one is written behind its mark and taken away before it.
    function marksToReturn(value, transaction) {
        const sources = Object.keys(value.marks).filter(source => value.marks[source].length);
        if (!sources.length) return [];
        const { doc } = transaction.startState;
        const steps = MARKS.lineSteps(transaction.changes, doc);
        const next = moveEditorMarks(value, transaction);
        let stepsBack = null;
        return sources.map(source => {
            const beside = MARKS.marksBeside(value.marks[source], steps);
            if (!beside.length) return null;
            stepsBack = stepsBack || MARKS.lineSteps(transaction.changes.invert(doc), transaction.newDoc);
            const keys = new Set(beside.map(mark => mark.key));
            const moved = next.marks[source].filter(mark => keys.has(mark.key));
            const undone = new Map(MARKS.moveMarks(moved, stepsBack).marks.map(mark => [mark.key, mark]));
            const left = new Set(moved.map(mark => mark.key));
            const places = beside.filter(mark => {
                const again = undone.get(mark.key);
                return !again || again.line !== mark.line || again.toLine !== mark.toLine || !!again.edited !== !!mark.edited;
            }).map(mark => ({ mark, lost: !left.has(mark.key), from: doc.line(mark.line).from, to: doc.line(mark.toLine).from }));
            return places.length ? { source, number: value.sets[source], places } : null;
        }).filter(Boolean);
    }

    function returnEditorMarks(value, { source, number, places }, doc) {
        const waiting = new Map(places.map(place => [place.mark.key, place]));
        const put = (mark, place) => {
            const line = doc.lineAt(Math.min(place.from, doc.length)).number;
            return { ...mark, line, toLine: Math.max(line, doc.lineAt(Math.min(place.to, doc.length)).number), edited: !!place.mark.edited };
        };
        const marks = (value.marks[source] || NO_MARKS).map(mark => {
            const place = waiting.get(mark.key);
            waiting.delete(mark.key);
            return place ? put(mark, place) : mark;
        });
        waiting.forEach(place => {
            if (place.lost && (place.mark.id !== undefined || value.sets[source] === number)) marks.push(put(place.mark, place));
        });
        marks.sort((a, b) => a.line - b.line);
        return { ...value, marks: { ...value.marks, [source]: marks } };
    }

    function tabOfEditor(view) {
        return state.openTabs.find(tab => editorViewsOf(tab).includes(view)) || null;
    }

    // target: a tab, or an editor, which stands for its tab. Returns false when there is no editor that could keep the marks.
    // Not while an editor is updating, see updateEditorStates().
    function setEditorMarks(target, source, marks) {
        const parts = editorMarkParts();
        if (!parts || !target) return false;
        let found = false;
        let clean = null;
        const specOf = editorState => {
            const value = editorState.field(parts.field, false);
            if (!value) return null;
            found = true;
            clean = clean || keyedMarks(MARKS.cleanMarks(marks, editorState.doc.lines, EDITOR_LIMITS.marks));
            return sameMarks(value.marks[source] || NO_MARKS, clean) ? null : { effects: parts.set.of({ source, marks: clean, number: editorMarkCount }) };
        };
        const tab = target.dispatch ? tabOfEditor(target) : target;
        if (tab) updateEditorStates(tab, specOf);
        else {
            const spec = specOf(target.state);
            if (spec) target.dispatch(spec);
        }
        return found;
    }

    // key tells the marks of one source apart while they move. Marks that came from editorMarks() keep theirs.
    function keyedMarks(marks) {
        const used = new Set();
        marks.forEach(mark => {
            mark.key = mark.id !== undefined ? 'id ' + mark.id : mark.key;
            if (!mark.key || used.has(mark.key)) mark.key = editorMarkCount += 1;
            used.add(mark.key);
        });
        editorMarkCount += 1;
        return marks;
    }

    // Setting the same marks again changes nothing: whoever hears of a lost mark and stores the rest does not lose the undo.
    function sameMarks(old, next) {
        const fields = mark => Object.keys(mark).filter(name => name !== 'key' && mark[name] !== undefined && mark[name] !== false);
        return old.length === next.length && old.every((mark, index) => {
            const names = fields(mark);
            return names.length === fields(next[index]).length && names.every(name => Object.is(mark[name], next[index][name]));
        });
    }

    // By source, or the marks of one source. The object is the same until a mark changes.
    function editorMarks(editorState, source) {
        const parts = editorMarkParts();
        const value = parts && editorState ? editorState.field(parts.field, false) : null;
        if (source) return value && value.marks[source] || NO_MARKS;
        return value ? value.marks : {};
    }

    // A second editor beside the first begins with the marks of the first.
    function shareEditorMarks(tab) {
        const parts = editorMarkParts();
        const [first, second] = editorViewsOf(tab);
        if (!parts || !second) return;
        const value = first.state.field(parts.field, false);
        if (value && value.marks !== editorMarks(second.state)) second.dispatch({ effects: parts.all.of(value) });
    }

    // For the change that a second editor copies: it has no history of its own, what undo brings back comes with it.
    function linkedMarkEffects(transaction) {
        const parts = editorMarkParts();
        return parts ? transaction.effects.filter(effect => effect.is(parts.back) || effect.is(parts.set)) : [];
    }

    // The event 'editor-marks' for one transaction of the first editor of a tab, or of a tab in the background.
    function tellMovedMarks(tab, transaction) {
        const parts = editorMarkParts();
        if (!parts || !transaction.docChanged) return;
        const before = transaction.startState.field(parts.field, false);
        const after = transaction.state.field(parts.field, false);
        if (!before || !after || before.marks === after.marks) return;
        Object.keys(after.marks).filter(source => after.marks[source] !== before.marks[source]).forEach(source => {
            const there = new Set(after.marks[source].map(mark => mark.key)); // Undo can bring one back that its own edit takes away.
            emit('editor-marks', { tab, source, marks: after.marks[source], lost: (after.lost[source] || NO_MARKS).filter(mark => !there.has(mark.key)) });
        });
    }

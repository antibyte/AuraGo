    // The matches of the find bar inside the editor: all of them, the current one, and the lines the search is limited to. The
    // marks move with the text until the search has run again.

    const findParts = { cm: null };

    function findMarkParts(cm) {
        if (findParts.cm === cm) return findParts;
        const { Decoration, EditorView, StateEffect, StateField } = cm;
        const effect = StateEffect.define();
        const nothing = { all: Decoration.none, current: Decoration.none, lines: Decoration.none, part: null };
        const field = StateField.define({
            create: () => nothing,
            update(value, transaction) {
                let next = value;
                const { changes } = transaction;
                if (transaction.docChanged && value !== nothing) {
                    next = {
                        all: value.all.map(changes), current: value.current.map(changes), lines: value.lines.map(changes),
                        part: value.part && { from: changes.mapPos(value.part.from, -1), to: changes.mapPos(value.part.to, 1) }
                    };
                }
                for (const item of transaction.effects) if (item.is(effect)) next = item.value ? { ...next, ...item.value } : nothing;
                return next;
            },
            // The current match first: its mark lies around the plain one.
            provide: own => ['current', 'all', 'lines'].map(name => EditorView.decorations.from(own, value => value[name]))
        });
        return Object.assign(findParts, {
            cm, effect, field,
            match: Decoration.mark({ class: 'cs-find-match' }), current: Decoration.mark({ class: 'cs-find-current' }), line: Decoration.line({ class: 'cs-find-part' })
        });
    }

    registerEditorExtension('find-marks', { create: (_tab, cm) => findMarkParts(cm).field });

    // changes: { matches, current: match or null, part: { from, to } or null }; what is missing stays. null takes all marks away.
    function showFindMarks(view, changes) {
        const parts = findMarkParts(state.cmModule);
        const { Decoration } = state.cmModule;
        const { doc } = view.state;
        if (!view.state.field(parts.field, false)) return;
        const value = changes && {};
        if (changes && changes.matches) value.all = Decoration.set(changes.matches.filter(match => match.to > match.from).map(match => parts.match.range(match.from, match.to)));
        if (changes && changes.current !== undefined) {
            const { current } = changes;
            value.current = current && current.to > current.from ? Decoration.set([parts.current.range(current.from, current.to)]) : Decoration.none;
        }
        if (changes && changes.part !== undefined) {
            const { part } = changes;
            const lines = [];
            if (part) for (let line = doc.lineAt(part.from); ; line = doc.line(line.number + 1)) {
                lines.push(parts.line.range(line.from));
                if (line.to >= part.to || line.number === doc.lines) break;
            }
            Object.assign(value, { part, lines: Decoration.set(lines) });
        }
        view.dispatch({ effects: parts.effect.of(value) });
        if (!changes || changes.matches) setEditorMarks(view, 'search', changes ? MAP_MODEL.lineMarks(matchLines(doc, changes.matches), 'find') : []);
        if (!changes || changes.current !== undefined) setEditorMarks(view, 'search-current', changes && changes.current ? [{ line: doc.lineAt(changes.current.from).number, tone: 'current' }] : []);
    }

    // Takes the marks away from all files, also from those in the background: their editors come back as they were left.
    // except: the editor that is searched from now on.
    function clearFindMarks(except) {
        const parts = findMarkParts(state.cmModule);
        state.openTabs.forEach(({ diff }) => { if (diff && diff.surface && diff.surface.editors.b !== except) clearDiffFind(diff); });
        state.openTabs.filter(isSourceTab).forEach(tab => {
            const kept = except ? except.state : null;
            updateEditorStates(tab, editorState => {
                const value = editorState === kept ? null : editorState.field(parts.field, false);
                return value && (value.part || value.all.size || value.current.size) ? { effects: parts.effect.of(null) } : null;
            });
            if (!editorViewsOf(tab).includes(except)) ['search', 'search-current'].forEach(source => setEditorMarks(tab, source, []));
        });
    }

    // The lines with a match. Only one match of each line is looked up.
    function matchLines(doc, matches) {
        const lines = [];
        let end = -1;
        for (const { from } of matches) {
            if (from <= end) continue;
            const line = doc.lineAt(from);
            lines.push(line.number);
            end = line.to;
        }
        return lines;
    }

    // The part of the file the search is limited to, as it is after all changes since.
    function findPartOf(view) {
        const value = view.state && findParts.field ? view.state.field(findParts.field, false) : null;
        return value ? value.part : null;
    }

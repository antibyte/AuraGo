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
        if (!changes) setScrollMarks(view, 'find', []);
        else if (changes.matches) setScrollMarks(view, 'find', changes.matches.map(match => match.from));
        if (!changes || changes.current !== undefined) setScrollMarks(view, 'find-current', changes && changes.current ? [changes.current.from] : []);
    }

    // The part of the file the search is limited to, as it is after all changes since.
    function findPartOf(view) {
        const value = view.state && findParts.field ? view.state.field(findParts.field, false) : null;
        return value ? value.part : null;
    }

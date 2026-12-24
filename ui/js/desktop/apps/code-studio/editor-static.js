    // Coloured code without an editor: minimap, sticky lines, the old lines of a change.
    //
    //   highlightLines(cm, view.state, from, to)      [{ from, to, role }] of an editor, as far as its text is parsed already
    //   highlightText(cm, text, 'go')                 the same for a text that is in no editor; [] for an unknown language
    //   renderStaticLine(text, spans, start)          <div class="cs-code-line">, start is where the line begins in the spans
    //
    // Roles are keyword, function, type, string, number, comment, punct and plain: class cs-syn-<role>, colour --cs-syn-<role>.
    // What lies between two spans is plain. For a canvas resolveColor('--cs-syn-keyword') gives the colour of the theme.

    const STATIC_TEXT_LIMIT = 200000; // more is shown without colours, it would hold up the page

    const syntaxRoleTagger = onceForEditor(cm => cm.tagHighlighter(studioSyntaxRoles(cm.tags).map(({ role, tags }) => ({ tag: tags, class: role }))));

    function syntaxSpans(cm, tree, from, to) {
        const spans = [];
        cm.highlightTree(tree, syntaxRoleTagger(cm), (start, end, roles) => {
            const role = roles.split(' ').pop();
            const last = spans[spans.length - 1];
            if (last && last.to === start && last.role === role) last.to = end;
            else spans.push({ from: start, to: end, role });
        }, from, to);
        return spans;
    }

    function highlightLines(cm, editorState, from = 0, to = editorState.doc.length) {
        return syntaxSpans(cm, cm.syntaxTree(editorState), from, to);
    }

    function highlightText(cm, text, language) {
        const support = text.length <= STATIC_TEXT_LIMIT ? languageExtension(cm, language)[0] : null;
        if (!support) return [];
        return syntaxSpans(cm, (support.language || support).parser.parse(text), 0, text.length);
    }

    function renderStaticLine(text, spans = [], start = 0) {
        const line = document.createElement('div');
        line.className = 'cs-code-line';
        let at = 0;
        for (const span of spans) {
            const from = Math.max(at, span.from - start);
            const to = Math.min(text.length, span.to - start);
            if (to <= from) continue;
            if (from > at) line.append(text.slice(at, from));
            const part = document.createElement('span');
            part.className = 'cs-syn-' + span.role;
            part.textContent = text.slice(from, to);
            line.append(part);
            at = to;
        }
        line.append(text.slice(at) || (at ? '' : '\u200b'));
        return line;
    }

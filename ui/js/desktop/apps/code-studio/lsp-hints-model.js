// The hints between the letters, without a browser: what the servers answer in one shape, which of them are wanted, and
// which stay when somebody types beside them. Tested against the recorded answers (lsp-hints-model.test.cjs).
//
//   { line, character, kind: 'type' | 'parameter', text, title }      line begins at 1, character at 0, as in the answer
//
// gopls sends a list of parts and says whether there is a gap in front of it, TypeScript and clangd write a colon in front of
// a type, and clangd 14 has words for the kinds. Here a type has no colon, and the style sheet draws the gaps.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioHintsModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const TYPE = 1;
    const LONGEST_TEXT = 32;
    const LONGEST_LINE = 2000; // Longer lines are data, not code.
    const MARGIN_LINES = 50;
    // A number, a text, a truth value or nothing at all: what does not say itself what it is.
    const PLAIN_VALUE = /^(?:[-+]?\.?\d|[A-Za-z]{0,2}["'`]|(?:true|false|null|nil|undefined|None|True|False|nullptr|NaN)\b)/;

    const FUNCTION_VALUE = /^\s*=\s*(?:async\b\s*)?(?:function\b|<|\(|[\w$]+\s*=>)/;

    function hintsFromAnswer(answer, { lines, lineText }) {
        return (Array.isArray(answer) ? answer : []).map(hint => {
            const place = hint && hint.position;
            const label = hint && (Array.isArray(hint.label) ? hint.label.map(part => String(part && part.value || '')).join('') : String(hint.label || ''));
            const kind = hint && (hint.kind === TYPE || hint.kind === 'type') ? 'type' : 'parameter';
            const full = (label || '').replace(/\s+/g, ' ').trim().replace(kind === 'type' ? /^: ?/ : /^:$/, '');
            const line = place ? place.line + 1 : 0;
            if (!full || !(line >= 1 && line <= lines)) return null;
            const row = lineText(line);
            if (row.length > LONGEST_LINE || !(place.character >= 0 && place.character <= row.length)) return null;
            const letters = Array.from(full);
            const cut = letters.length > LONGEST_TEXT;
            return { line, character: place.character, kind, text: cut ? letters.slice(0, LONGEST_TEXT - 1).join('').trimEnd() + '…' + (full.endsWith(':') ? ':' : '') : full, title: cut ? full : '' };
        }).filter(Boolean).sort((a, b) => a.line - b.line || a.character - b.character || (a.kind === b.kind ? 0 : a.kind === 'type' ? -1 : 1));
    }

    // settings: { parameterHints: 'all' | 'values' | 'off', typeHints: bool }. The type of a constant that is a function would
    // only say the line once more.
    function wantedHints(hints, { parameterHints, typeHints }, lineText) {
        return hints.filter(hint => {
            const rest = () => lineText(hint.line).slice(hint.character);
            if (hint.kind === 'type') return typeHints && !((hint.title || hint.text).includes('=>') && FUNCTION_VALUE.test(rest()));
            return parameterHints === 'all' || (parameterHints === 'values' && PLAIN_VALUE.test(rest()));
        });
    }

    // Does a hint stay while something is typed right beside it? removed and inserted are the texts, end says whether the change
    // ends at the hint or begins there. A type follows its name while the name is typed; the name of a parameter stays in
    // front of its value. Anything else, a comma or the end of the line, makes another sentence of it.
    function keepsHint(kind, { removed, inserted, end }) {
        const word = text => /^[\p{L}\p{N}_$]*$/u.test(text);
        if (kind === 'type') return end && word(removed) && word(inserted);
        return end ? !removed && !inserted : !removed && /^[\p{L}\p{N}_$"'`.&*[{-]/u.test(inserted);
    }

    // The lines to ask about: those on screen with some above and below, without what is known already. known is a list of
    // [first, last]. null when there is nothing to ask.
    function rangeToAsk(first, last, lines, known) {
        let from = Math.max(1, first - MARGIN_LINES);
        let to = Math.min(lines, last + MARGIN_LINES);
        const covers = (a, b) => known.some(([start, end]) => start <= a && end >= b);
        // While what is on screen is known, a little scrolling asks for nothing.
        if (covers(Math.max(1, first - MARGIN_LINES / 5), Math.min(lines, last + MARGIN_LINES / 5))) return null;
        known.forEach(([start, end]) => {
            if (start <= from && end >= from) from = end + 1;
            if (start <= to && end >= to) to = start - 1;
        });
        return from <= to ? [from, to] : null;
    }

    // Puts a range to those that are known, neighbours become one.
    function addRange(known, range) {
        const all = known.concat([range]).sort((a, b) => a[0] - b[0]);
        return all.reduce((list, [start, end]) => {
            const last = list[list.length - 1];
            if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
            else list.push([start, end]);
            return list;
        }, []);
    }

    return { hintsFromAnswer, wantedHints, keepsHint, rangeToAsk, addRange };
});

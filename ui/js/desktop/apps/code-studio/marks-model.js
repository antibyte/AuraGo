// Where the lines of a text go when it is edited. Everything that belongs to a line (marks, signs, rows between the lines) is
// kept with the number of its line, not with an offset: typing inside a line then changes nothing at all.
//
//   const steps = lineSteps(transaction.changes, oldDocument);
//   const { marks, lost } = moveMarks(marks, steps);      the same array when nothing moved
//
// A mark is { line, toLine, ... }, both from one and both included. Every other field is kept. These rules hold:
//   - It goes with the text of its line: Enter at the start of the line pushes it down, Enter at the end does not.
//   - It goes away with its lines. Lines that are replaced by others keep their place counted from the first of them.
//   - edited: true says that the text of its lines is not the one it was set for.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioMarksModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    // What each change of a transaction does to the lines, from the first to the last change. changes and doc are a ChangeSet
    // and the document before it.
    function lineSteps(changes, doc) {
        const steps = [];
        changes.iterChanges((from, to, _newFrom, _newTo, inserted) => {
            const head = doc.lineAt(from);
            const tail = to <= head.to ? head : doc.lineAt(to);
            const added = inserted.lines - 1;
            steps.push({
                first: head.number, last: tail.number, added,
                // Nothing is left of the first line in front of the change, nothing of the last one behind it.
                atStart: from === head.from, atEnd: to === tail.to,
                // The last line keeps all of its text.
                lastWhole: to === tail.from,
                firstEmpty: head.length === 0,
                adds: inserted.length > 0,
                // The text of the line in front, or behind, is the same as before: the change begins or ends beside it, with a
                // line break or with nothing.
                sameFirst: from === head.to && inserted.line(1).length === 0 && (added > 0 || to === tail.to),
                sameLast: to === tail.from && inserted.line(inserted.lines).length === 0 && (added > 0 || from === head.from)
            });
        }, false);
        return steps;
    }

    function changesLines(step) {
        return step.added > 0 || step.last > step.first;
    }

    // Where one line goes, null when it is gone.
    function moveLine(step, line) {
        const { first, last, added } = step;
        if (line < first) return line;
        if (line > last) return line + added - (last - first);
        const bottom = first + added;
        if (first === last) return step.atStart && !step.atEnd ? bottom : first;
        if (line === last && keepsRest(step)) return bottom;
        if (line === first && (!step.atStart || (step.firstEmpty && !step.lastWhole))) return first;
        return step.adds && line <= lastNewLine(step) ? line : null;
    }

    // The last line that came with the change and does not hold the rest of the last old line.
    function lastNewLine(step) {
        return step.first + step.added - (keepsRest(step) ? 1 : 0);
    }

    // Something of the last old line is still there, behind the change.
    function keepsRest(step) {
        return step.lastWhole || !step.atEnd;
    }

    // The end of a mark over several lines. A line that is split at its end stays the last one.
    function moveEnd(step, line) {
        if (step.first === step.last && line === step.first) return step.sameFirst ? line : line + step.added;
        return moveLine(step, line);
    }

    function moveRange(step, line, toLine) {
        if (toLine < step.first) return [line, toLine];
        if (line === toLine) {
            const place = moveLine(step, line);
            return place === null ? null : [place, place];
        }
        let from = moveLine(step, line);
        let to = moveEnd(step, toLine);
        if (from === null) from = step.first + step.added + (keepsRest(step) ? 0 : 1);
        if (to === null) to = step.adds ? lastNewLine(step) : moveLine(step, step.first) === step.first && !step.atStart ? step.first : step.first - 1;
        return from > to ? null : [from, to];
    }

    function sameText(step, line) {
        return (line === step.first && step.sameFirst) || (line === step.last && step.sameLast);
    }

    function touches(step, line, toLine) {
        if (toLine < step.first || line > step.last) return false;
        if (line === toLine) return !sameText(step, line);
        if (toLine === step.first) return !sameText(step, toLine);
        return line === step.last ? !sameText(step, line) : true;
    }

    // The same array when no mark moved or changed. lost has the marks that are gone, as they were before. Marks are sorted by
    // their first line: only those beside the changes are looked at one by one, so that a key costs the same with ten thousand.
    function moveMarks(marks, steps) {
        if (!marks.length || !steps.length) return { marks, lost: [] };
        const { last } = steps[steps.length - 1];
        const shift = steps.reduce((sum, step) => sum + step.added - (step.last - step.first), 0);
        const start = firstReaching(marks, steps[0].first);
        const end = firstFrom(marks, last + 1);
        const lost = [];
        const moved = marks.slice(0, start);
        let changed = false;
        let sorted = true;
        for (let place = start; place < end; place += 1) {
            const mark = marks[place];
            let next = mark;
            // Later changes do not move the lines of earlier ones, so the last one comes first.
            for (let index = steps.length - 1; index >= 0 && next; index -= 1) {
                const step = steps[index];
                if (next.toLine < step.first) continue;
                const edited = next.edited || touches(step, next.line, next.toLine);
                const lines = changesLines(step) ? moveRange(step, next.line, next.toLine) : [next.line, next.toLine];
                if (!lines) next = null;
                else if (lines[0] !== next.line || lines[1] !== next.toLine || edited !== !!next.edited) next = Object.assign({}, next, { line: lines[0], toLine: lines[1], edited });
            }
            if (next !== mark) changed = true;
            // A block that lost its first lines may begin behind a mark that came after it.
            if (next && moved.length && next.line < moved[moved.length - 1].line) sorted = false;
            if (next) moved.push(next);
            else lost.push(mark);
        }
        if (!changed && (!shift || end === marks.length)) return { marks, lost };
        for (let place = end; place < marks.length; place += 1) {
            const mark = marks[place];
            moved.push(shift ? Object.assign({}, mark, { line: mark.line + shift, toLine: mark.toLine + shift }) : mark);
        }
        return { marks: sorted ? moved : moved.sort((a, b) => a.line - b.line), lost };
    }

    // The marks that one of the changes touches: only they may not find back by themselves when it is taken back.
    function marksBeside(marks, steps) {
        if (!marks.length || !steps.length) return [];
        return marks.slice(firstReaching(marks, steps[0].first), firstFrom(marks, steps[steps.length - 1].last + 1))
            .filter(mark => steps.some(step => mark.toLine >= step.first && mark.line <= step.last));
    }

    // Marks as somebody hands them in: sorted, inside the text, at most limit of them.
    function cleanMarks(marks, lines, limit) {
        const clean = [];
        for (const mark of marks || []) {
            const line = Math.floor(Number(mark && mark.line));
            if (!(line >= 1 && line <= lines)) continue;
            const toLine = Math.min(lines, Math.max(line, Math.floor(Number(mark.toLine)) || line));
            clean.push(Object.assign({}, mark, { line, toLine }));
        }
        clean.sort((a, b) => a.line - b.line);
        return clean.length > limit ? clean.slice(0, limit) : clean;
    }

    const longest = new WeakMap();

    // The place of the first mark that begins at this line or behind it.
    function firstFrom(marks, line) {
        let low = 0;
        for (let high = marks.length; low < high;) {
            const middle = (low + high) >> 1;
            if (marks[middle].line < line) low = middle + 1;
            else high = middle;
        }
        return low;
    }

    // No mark in front of this place reaches the line: it would have to be longer than the longest one.
    function firstReaching(marks, line) {
        if (!longest.has(marks)) longest.set(marks, marks.reduce((most, mark) => Math.max(most, mark.toLine - mark.line), 0));
        return firstFrom(marks, line - longest.get(marks));
    }

    // The marks that cover a line.
    function marksAt(marks, line) {
        const found = [];
        if (!marks || !marks.length) return found;
        for (let place = firstReaching(marks, line); place < marks.length && marks[place].line <= line; place += 1) {
            if (marks[place].toLine >= line) found.push(marks[place]);
        }
        return found;
    }

    return { lineSteps, moveMarks, marksBeside, cleanMarks, marksAt };
});

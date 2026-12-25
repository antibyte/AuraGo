    // Which lines of two documents differ, and how that goes on while one of them is edited. The diff is the one that the marks
    // of the editor use (changeDiffConfig), so one change is the same thing everywhere.
    //
    //   compareDocs(cm, a, b, { blank, ends })          everything from the start
    //   compareAgain(cm, compared, side, edits, doc)    after an edit of one side; the rest of the text is not read
    //
    // Both answer { a, b, chunks, rows, list, cost }: list has the changes of diff-model.js, cost is what it took in ms.
    //
    // blank: white space does not count. The lines are compared without it then, but there are as many of them as before, so a
    // line of the result is a line of the text, and what is staged or put back are the lines as they are. ends: "\r" stands in
    // the text of a file with several kinds of line ends and is no difference either.

    function diffLineRule({ blank, ends }) {
        return blank ? DIFF.plainLine : ends ? line => (line.endsWith('\r') ? line.slice(0, -1) : line) : null;
    }

    function ruledDoc(cm, doc, rule) {
        const lines = [];
        for (const cursor = doc.iterLines(); !cursor.next().done;) lines.push(rule(cursor.value));
        return cm.Text.of(lines.length ? lines : ['']);
    }

    function compareDocs(cm, a, b, { blank = false, ends = false } = {}) {
        const started = performance.now();
        const rule = diffLineRule({ blank, ends });
        const [na, nb] = rule ? [ruledDoc(cm, a, rule), ruledDoc(cm, b, rule)] : [a, b];
        const chunks = cm.Chunk.build(na, nb, changeDiffConfig(cm));
        return comparedResult({ a, b, na, nb, rule, blank, ends, chunks, rows: DIFF.followRows(null, chunks, chunk => CHANGES.linesOfChunk(chunk, na, nb)) }, started);
    }

    // An empty text is no line at all, although an editor shows one: everything on the other side has come or gone.
    function comparedResult(compared, started) {
        let list = compared.rows.filter(Boolean);
        if (!compared.a.length) list = list.map(item => (item.a1 ? { ...item, a0: 0, a1: 0 } : item));
        if (!compared.b.length) list = list.map(item => (item.b1 ? { ...item, b0: 0, b1: 0 } : item));
        return { ...compared, list, cost: performance.now() - started };
    }

    // edits lead from the document of this side to doc; the changed places are enough.
    function compareAgain(cm, old, side, edits, doc) {
        const started = performance.now();
        const before = old[side];
        const known = old['n' + side];
        const ruled = old.rule ? ruledEdits(cm, old.rule, before, known, edits, doc) : null;
        const next = { a: old.na, b: old.nb, [side]: ruled ? ruled.apply(known) : doc };
        const chunks = cm.Chunk[side === 'a' ? 'updateA' : 'updateB'](old.chunks, next.a, next.b, ruled || edits, changeDiffConfig(cm));
        const rows = DIFF.followRows(old, chunks, chunk => CHANGES.linesOfChunk(chunk, next.a, next.b), doc.lines - before.lines, side);
        return comparedResult({ a: old.a, b: old.b, [side]: doc, na: next.a, nb: next.b, rule: old.rule, blank: old.blank, ends: old.ends, chunks, rows }, started);
    }

    // The same edits for the lines without their white space: whole lines, every one once.
    function ruledEdits(cm, rule, before, known, edits, doc) {
        const parts = [];
        edits.iterChangedRanges((fromA, toA, fromB, toB) => {
            const part = { from: before.lineAt(fromA).number, to: before.lineAt(toA).number, start: doc.lineAt(fromB).number, end: doc.lineAt(toB).number };
            const last = parts[parts.length - 1];
            if (last && part.from <= last.to) Object.assign(last, { to: part.to, end: part.end });
            else parts.push(part);
        });
        return cm.ChangeSet.of(parts.map(({ from, to, start, end }) => ({
            from: known.line(from).from, to: known.line(to).to, insert: cm.Text.of(docLines(doc, start - 1, end).map(rule))
        })), known.length);
    }

    // The edits of a transaction in lines, the last one first: { from, end, shift } as roughEdit() and foldsAfter() want them.
    function editedLines(edits, before, doc) {
        const lines = [];
        edits.iterChangedRanges((fromA, toA, fromB, toB) => {
            const [from, end] = [before.lineAt(fromA).number - 1, before.lineAt(toA).number];
            lines.push({ from, end, shift: doc.lineAt(toB).number - doc.lineAt(fromB).number - (end - 1 - from) });
        });
        return lines.reverse();
    }

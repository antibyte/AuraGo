// What was read in each line of a text, kept while somebody writes in it: an edit reads the lines that it changed and no others,
// and a long text is read in pieces. Pure functions, see line-scan-model.test.cjs. A document is one of CodeMirror (Text).
//
//   newScan(readLine)                    readLine(text) gives { same, ... } for a line, or null when it says nothing. Two lines with
//                                        the same value in "same" say the same
//   readOn(scan, doc, ms)                reads on from where it stopped, about so long. true when every line has been read
//   followEdit(scan, before, doc, changes)  after an edit. changes: ChangeSet
//
// scan.found has what was read, by line from zero. scan.changed: something else than before, whoever has used it takes it back.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioLineScanModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LOOK_AT_CLOCK = 100; // lines
    const MOST_AT_ONCE = 1000; // new lines of one edit, the others are read in pieces

    const newScan = readLine => ({ readLine, found: [], changed: true });
    const isSame = (a, b) => a === b || (!!a && !!b && a.same === b.same);

    function readOn(scan, doc, ms = Infinity, now = () => performance.now()) {
        const { found, readLine } = scan;
        if (found.length >= doc.lines) return true;
        const end = ms === Infinity ? ms : now() + ms;
        const lines = doc.iterLines(found.length + 1);
        scan.changed = true;
        while (!lines.next().done) {
            found.push(readLine(lines.value));
            if (found.length % LOOK_AT_CLOCK === 0 && end !== Infinity && now() >= end) break;
        }
        return found.length >= doc.lines;
    }

    // The lines that are others now: [{ a0, a1, b0, b1 }], from a0 to before a1 in the old text. Edits in one line are one entry.
    function changedLines(before, doc, changes) {
        const parts = [];
        changes.iterChangedRanges((fromA, toA, fromB, toB) => {
            const part = { a0: before.lineAt(fromA).number - 1, a1: before.lineAt(toA).number, b0: doc.lineAt(fromB).number - 1, b1: doc.lineAt(toB).number };
            const last = parts[parts.length - 1];
            if (last && part.a0 < last.a1) Object.assign(last, { a1: Math.max(last.a1, part.a1), b1: Math.max(last.b1, part.b1) });
            else parts.push(part);
        });
        return parts;
    }

    function followEdit(scan, before, doc, changes) {
        const { found, readLine } = scan;
        const parts = changedLines(before, doc, changes).filter(({ a0 }) => a0 < found.length);
        if (!parts.length) return;
        const read = ({ b0, b1 }) => Array.from({ length: b1 - b0 }, (_, index) => readLine(doc.line(b0 + index + 1).text));
        // What has not been read yet, or is too much now, is read later on.
        const stop = parts.find(({ a1, b0, b1 }) => a1 > found.length || b1 - b0 > MOST_AT_ONCE);
        const now = stop ? parts.slice(0, parts.indexOf(stop)) : parts;
        if (stop) {
            found.length = stop.a0;
            scan.changed = true;
        }
        if (now.every(({ a0, a1, b0, b1 }) => a1 - a0 === b1 - b0)) {
            now.forEach(part => read(part).forEach((entry, index) => {
                if (!isSame(found[part.a0 + index], entry)) scan.changed = true;
                found[part.a0 + index] = entry;
            }));
            return;
        }
        let at = 0;
        const pieces = now.flatMap(part => {
            const kept = found.slice(at, part.a0);
            at = part.a1;
            return [kept, read(part)];
        });
        scan.found = [...pieces, found.slice(at)].flat();
        scan.changed = true;
    }

    return { newScan, readOn, changedLines, followEdit, MOST_AT_ONCE };
});

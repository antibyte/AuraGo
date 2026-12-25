// What is taken has been seen: which rows of a proposal were in the open part of the pane, and which signs in its new lines nobody
// sees. For the card of Ctrl+I (inline-edit-seen.js), for suggestions (editor-ghost.js) and for the programs of a repository
// (git-programs-seen.js). Pure functions, see seen-model.test.cjs.
//
// Places are counted in rows: 2.5 is the middle of the third one. So they stay right when the rows get another height.
//
//   PAUSE_MS                          so long after a look a press takes nothing
//   openRows(edges, from, to)         [from, to] in rows, null when none of them is there. edges: [[top, bottom], ...] of the rows
//                                     in turn; from and to: the edges of the open part
//   addRows(seen, rows)               what was seen before and now: [[from, to], ...] in turn, without gaps between
//   firstUnseen(seen, count)          the place where something begins that was never there, or -1
//   unseenRows(seen, count)           how many rows were not there as a whole
//   hiddenIn(hunks, before, after)    how many signs that nobody sees the new lines bring. before, after: their lines
//   withoutHidden(hunks, before, after)    the new text without them
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioHiddenSigns);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSeenModel = api;
})(typeof window !== 'undefined' ? window : null, SIGNS => {
    'use strict';

    const PAUSE_MS = 400; // The second press of a double click is no look at anything.
    const EDGE = 4; // So many pixels of a row may be cut off.

    function openRows(edges, from, to) {
        const first = edges.findIndex(([, bottom]) => bottom > from);
        let last = -1;
        for (let row = first; row >= 0 && row < edges.length && edges[row][0] < to; row += 1) last = row;
        if (last < 0) return null;
        const at = (row, edge) => {
            const [top, bottom] = edges[row];
            return row + Math.min(1, Math.max(0, bottom > top ? (edge - top) / (bottom - top) : 1));
        };
        const rows = [at(first, from - EDGE), at(last, to + EDGE)];
        return rows[1] > rows[0] ? rows : null;
    }

    function addRows(seen, rows) {
        if (!rows) return seen;
        let [from, to] = rows;
        const apart = seen.filter(([start, end]) => {
            if (end < from || start > to) return true;
            [from, to] = [Math.min(from, start), Math.max(to, end)];
            return false;
        });
        return [...apart, [from, to]].sort((a, b) => a[0] - b[0]);
    }

    function firstUnseen(seen, count) {
        if (!count) return -1;
        const end = seen.length && seen[0][0] <= 0 ? seen[0][1] : 0;
        return end >= count ? -1 : end;
    }

    function unseenRows(seen, count) {
        let [missing, at] = [0, 0];
        [...seen, [count, count]].forEach(([from, to]) => {
            if (from > at) missing += Math.ceil(from) - Math.floor(at);
            at = Math.max(at, to);
        });
        return missing;
    }

    /* ---- Signs that nobody sees ---- */

    // A return at the end of a line belongs to a file that mixes its line ends.
    const lineOf = text => String(text).replace(/\r$/, '');

    function codesOf(lines) {
        const codes = new Map();
        lines.forEach(line => {
            const text = lineOf(line);
            SIGNS.mark(text).hidden.forEach(([from]) => {
                const code = text.codePointAt(from);
                codes.set(code, (codes.get(code) || 0) + 1);
            });
        });
        return codes;
    }

    // The signs that a changed part has more of than before. One that the lines had already is no news.
    function newCodes({ a0, a1, b0, b1 }, before, after) {
        const known = codesOf(before.slice(a0, a1));
        return new Map([...codesOf(after.slice(b0, b1))].map(([code, count]) => [code, count - (known.get(code) || 0)]).filter(([, count]) => count > 0));
    }

    function hiddenIn(hunks, before, after) {
        return hunks.reduce((sum, hunk) => [...newCodes(hunk, before, after).values()].reduce((all, count) => all + count, sum), 0);
    }

    function withoutHidden(hunks, before, after) {
        const lines = after.slice();
        hunks.forEach(hunk => {
            const codes = newCodes(hunk, before, after);
            if (!codes.size) return;
            for (let line = hunk.b0; line < hunk.b1; line += 1) {
                const text = lineOf(lines[line]);
                const kept = SIGNS.mark(text).hidden.filter(([from]) => codes.has(text.codePointAt(from))).reverse().reduce((rest, [from, to]) => rest.slice(0, from) + rest.slice(to), text);
                lines[line] = kept + lines[line].slice(text.length);
            }
        });
        return lines.join('\n');
    }

    return { PAUSE_MS, openRows, addRows, firstUnseen, unseenRows, hiddenIn, withoutHidden };
});

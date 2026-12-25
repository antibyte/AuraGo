// What a comparison of two texts means, without drawing it: which lines belong together, which of them are hidden, what a pair
// of versions offers, why there is nothing to show, and which change or file comes next. Pure; lines count from zero and the
// end of a range is not included.
//
// A change is { a0, a1, b0, b1, key }: old lines a0 to a1 became the new lines b0 to b1. key is the same object while nothing
// inside of the change was touched, also when it moves up or down.
//
//   followRows(old, chunks, linesOf, shift)      the changes after an edit, without looking at those far from it
//   roughEdit(list, edit)                        the same at once, for the moment until somebody has compared
//   lineAcross(list, line, 'a' or 'b')           the same line on the other side
//   foldsOf(list, lines), openFold(...), foldsAfter(...)     the unchanged lines that are out of sight: { id, a0, b0, size }
//   pairKind(left, right), pairOffers(...)       'unstaged', 'staged', 'commit', ... and what can be done there
//   emptyReason(left, right, ...)                why no line differs or can be shown
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioDiffModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const FOLD_MARGIN = 3;     // unchanged lines that stay beside a change
    const FOLD_LEAST = 4;      // fewer lines are not worth a row that says so
    const FOLD_STEP = 20;
    const MOST_LINES = 20000;  // changed lines, more is only shown as the text of Git
    const MOST_LENGTH = 2 * 1024 * 1024;
    const isHash = value => typeof value === 'string' && /^[0-9a-f]{7,64}$/.test(value);
    const SOURCE_TYPES = ['git', 'file', 'disk', 'history', 'checkpoint'];

    /* ---- Changes ---- */

    // rows has one entry for each chunk of the diff, null for one that has no lines of its own. linesOf(chunk) works out the
    // lines of a new one. shift: by how many lines everything behind the edit has moved on the side that was edited.
    function followRows(old, chunks, linesOf, shift = 0, side = 'b') {
        const [was, rows] = [old ? old.chunks : [], old ? old.rows : []];
        const next = new Array(chunks.length);
        const least = Math.min(was.length, chunks.length);
        let head = 0;
        while (head < least && was[head] === chunks[head]) { next[head] = rows[head]; head += 1; }
        let tail = 0;
        while (tail < least - head && was[was.length - 1 - tail].changes === chunks[chunks.length - 1 - tail].changes) {
            next[chunks.length - 1 - tail] = moved(rows[was.length - 1 - tail], shift, side);
            tail += 1;
        }
        for (let index = head; index < chunks.length - tail; index += 1) {
            const lines = linesOf(chunks[index]);
            next[index] = lines && { ...lines, key: chunks[index].changes };
        }
        return next;
    }

    // The changes after an edit without comparing anything: the edited lines and the changes they touch are one change. It is
    // right, only not as small as it could be; followRows() makes it exact later. The same array when the edit lies inside of
    // a change and moves nothing. edit: the lines from to end were replaced, and everything behind them moved by shift.
    function roughEdit(list, { from, end, shift }) {
        let place = 0;
        for (let high = list.length; place < high;) {
            const middle = (place + high) >> 1;
            if (list[middle].b1 < from) place = middle + 1;
            else high = middle;
        }
        let next = place;
        while (next < list.length && list[next].b0 <= end) next += 1;
        const offset = change => (change ? change.a1 - change.b1 : 0);
        const [first, last] = [list[place], next > place ? list[next - 1] : list[place - 1]];
        const touched = next > place;
        const b0 = touched ? Math.min(from, first.b0) : from;
        const b1 = touched ? Math.max(end, last.b1) : end;
        if (next - place === 1 && !shift && b0 === first.b0 && b1 === first.b1) return list;
        const change = { a0: b0 + offset(list[place - 1]), a1: b1 + offset(last), b0, b1: b1 + shift, key: {}, rough: true };
        return [...list.slice(0, place), change, ...(shift ? list.slice(next).map(item => moved(item, shift)) : list.slice(next))];
    }

    function moved(row, shift, side = 'b') {
        return row && shift ? { ...row, [side + '0']: row[side + '0'] + shift, [side + '1']: row[side + '1'] + shift } : row;
    }

    function countsOf(list) {
        let [added, removed] = [0, 0];
        list.forEach(change => { added += change.b1 - change.b0; removed += change.a1 - change.a0; });
        return { added, removed };
    }

    function kindOf({ a0, a1, b0, b1 }) {
        return a0 === a1 ? 'add' : b0 === b1 ? 'del' : 'mod';
    }

    // The place of the first change that ends behind this line, or stands right in front of it without lines of its own.
    function firstFrom(list, line, side) {
        const [from, to] = [side + '0', side + '1'];
        let low = 0;
        for (let high = list.length; low < high;) {
            const middle = (low + high) >> 1;
            if (Math.max(list[middle][to], list[middle][from] + 1) <= line) low = middle + 1;
            else high = middle;
        }
        return low;
    }

    // The change that has this line. For lines that are gone the one right behind them stands for the change, at the end of the
    // text the last one.
    function changeAt(list, line, side, lines) {
        const at = list[firstFrom(list, line, side)];
        if (at && at[side + '0'] <= line) return at;
        const last = list[list.length - 1];
        return last && last[side + '0'] === last[side + '1'] && last[side + '0'] >= lines && line === lines - 1 ? last : null;
    }

    // The line on the other side that stands beside this one. For a changed line the one at the same height, if there is one,
    // else the last of the change.
    function lineAcross(list, line, side) {
        const other = side === 'a' ? 'b' : 'a';
        const place = firstFrom(list, line, side);
        const at = list[place];
        if (at && at[side + '0'] <= line && line < at[side + '1']) {
            return Math.min(at[other + '0'] + line - at[side + '0'], Math.max(at[other + '0'], at[other + '1'] - 1));
        }
        const before = at && at[side + '0'] === at[side + '1'] && at[side + '0'] <= line ? at : list[place - 1];
        return before ? line - before[side + '1'] + before[other + '1'] : line;
    }

    // Whether the line stands on both sides.
    function isCommon(list, line, side) {
        const at = list[firstFrom(list, line, side)];
        return !(at && at[side + '0'] <= line && line < at[side + '1']);
    }

    // From a line to the next change (step 1) or to the one before it (step -1): its place in the list, -1 when there is none.
    // Whoever stands in a change has seen it.
    function stepFrom(list, line, step, side, lines) {
        const here = changeAt(list, line, side, lines);
        const place = here ? list.indexOf(here) : firstFrom(list, line, side);
        if (step < 0) return place - 1;
        const next = here ? place + 1 : place;
        return next < list.length ? next : -1;
    }

    /* ---- White space ---- */

    // For the comparison without white space: indentation and what stands at the end of a line do not count, several blanks are
    // one. The number of lines stays, so a line of the result is a line of the text.
    function plainLine(line) {
        return line.trim().replace(/\s+/g, ' ');
    }

    /* ---- Lines that are out of sight ---- */

    // lines: { b } the number of lines of the new side.
    function foldsOf(list, lines, { margin = FOLD_MARGIN, least = FOLD_LEAST, from = 1 } = {}) {
        const folds = [];
        if (!list.length) return folds;
        let [a, b, above] = [0, 0, 0]; // The first lines of a text have no change above them that wants company.
        const add = (end, below) => {
            const [start, stop] = [b + above, end - below];
            if (stop - start >= least) folds.push({ id: from + folds.length, a0: a + above, b0: start, size: stop - start });
        };
        list.forEach(change => {
            add(change.b0, margin);
            [a, b, above] = [change.a1, change.b1, margin];
        });
        add(lines.b, 0);
        return folds;
    }

    // way: 'up' shows more lines at the upper end, 'down' at the lower end, 'all' everything.
    function openFold(folds, id, way, { step = FOLD_STEP, least = FOLD_LEAST } = {}) {
        return folds.flatMap(fold => {
            if (fold.id !== id) return [fold];
            if (way === 'all' || fold.size - step < least) return [];
            const by = way === 'up' ? step : 0;
            return [{ ...fold, a0: fold.a0 + by, b0: fold.b0 + by, size: fold.size - step }];
        });
    }

    // Somebody goes to a line that is hidden: it and what stands around it come into sight.
    function showLine(folds, line, side, { around = 6, least = FOLD_LEAST } = {}) {
        const start = side + '0';
        if (!folds.some(fold => fold[start] <= line && line < fold[start] + fold.size)) return folds;
        const nextId = folds.reduce((id, fold) => Math.max(id, fold.id), 0) + 1;
        return folds.flatMap(fold => {
            const at = line - fold[start];
            return at < 0 || at >= fold.size ? [fold] : piecesOf(fold, [[at - around, at + around + 1]], least, nextId);
        });
    }

    // What is left of a fold when parts of it are taken out: holes [from, to] in its own lines. The first piece keeps the name.
    function piecesOf(fold, holes, least, nextId) {
        const pieces = [];
        let start = 0;
        const add = end => {
            if (end - start >= least) pieces.push({ id: pieces.length ? nextId + pieces.length - 1 : fold.id, a0: fold.a0 + start, b0: fold.b0 + start, size: end - start });
        };
        holes.forEach(([from, to]) => {
            add(Math.min(from, fold.size));
            start = Math.max(start, to);
        });
        add(fold.size);
        return pieces;
    }

    // The folds after an edit on the new side that replaced the lines from to end (old numbers) and moved the rest by shift;
    // without an edit after the old side was another one. What has become a change comes into sight with the lines around it,
    // lines that were in sight stay there. The same array when no fold is another one.
    function foldsAfter(folds, list, edit, { margin = FOLD_MARGIN, least = FOLD_LEAST } = {}) {
        let nextId = folds.reduce((id, fold) => Math.max(id, fold.id), 0) + 1;
        let place = 0;
        const next = [];
        folds.forEach(fold => {
            const [b0, b1] = edit ? movedRange(fold, edit) : [fold.b0, fold.b0 + fold.size];
            if (b1 - b0 < least) return;
            while (place < list.length && list[place].b1 <= b0 && !(list[place].b0 === list[place].b1 && list[place].b0 === b0)) place += 1;
            const before = list[place - 1];
            const a0 = before ? b0 - before.b1 + before.a1 : b0;
            const holes = [];
            for (let index = place; index < list.length && list[index].b0 < b1; index += 1) holes.push(list[index]);
            if (!holes.length) {
                next.push(a0 === fold.a0 && b0 === fold.b0 && b1 - b0 === fold.size ? fold : { id: fold.id, a0, b0, size: b1 - b0 });
                return;
            }
            const pieces = piecesOf({ id: fold.id, a0, b0, size: b1 - b0 }, holes.map(change => [change.b0 - margin - b0, change.b1 + margin - b0]), least, nextId);
            pieces.forEach(piece => {
                const last = holes.filter(change => change.b1 <= piece.b0).pop();
                if (last) piece.a0 = piece.b0 - last.b1 + last.a1;
            });
            nextId += pieces.length;
            next.push(...pieces);
        });
        return next.length === folds.length && next.every((fold, index) => fold === folds[index]) ? folds : next;
    }

    function movedRange({ b0, size }, { from, end, shift }) {
        const last = b0 + size;
        if (last <= from) return [b0, last];
        if (b0 >= end) return [b0 + shift, last + shift];
        return [from >= b0 ? b0 : end + shift, end <= last ? last + shift : from];
    }

    /* ---- Pairs of versions ---- */

    // 'unstaged'  the index and the file          'staged'  the last commit and the index
    // 'commit'    a commit and the one before     'conflict'  the two versions of a merge
    // 'head'      the last commit and the file    'saved'  the disk and the editor
    // 'history'   an earlier version and the file 'versions'  two earlier versions
    // 'files'     two files                       'other'  two texts
    function pairKind(left, right) {
        const [from, to] = [left && left.type, right && right.type];
        if (from === 'git' && to === 'file') return left.ref === ':0' ? 'unstaged' : left.ref === 'HEAD' ? 'head' : 'other';
        if (from === 'git' && to === 'git') {
            if (left.ref === 'HEAD' && right.ref === ':0') return 'staged';
            if (left.ref === ':2' && right.ref === ':3') return 'conflict';
            return 'commit';
        }
        if (from === 'history') return to === 'file' ? 'history' : to === 'history' ? 'versions' : 'other';
        if (from === 'file' && to === 'file') return 'files';
        if (from === 'disk' && to === 'file') return 'saved';
        return 'other';
    }

    // What a single change can be asked for. live: the right side is a file that can be written.
    function pairOffers(kind, live) {
        return { stage: kind === 'unstaged', unstage: kind === 'staged', revert: live };
    }

    // Which comparison of the lists of Git this is: { repository, path, list } or null.
    function gitPlaceOf(left, right) {
        const kind = pairKind(left, right);
        if (kind !== 'unstaged' && kind !== 'staged') return null;
        return { path: right.path, repository: left.repository, list: kind === 'staged' ? 'staged' : 'changes' };
    }

    // Two comparisons with the same name are the same one: the tab comes to the front instead of a second one.
    function pairKey(left, right) {
        const name = source => (!source ? '' : source.type === 'git' ? ['git', source.repository === undefined ? '?' : source.repository, source.ref, source.path]
            : source.type === 'history' ? ['history', source.id] : source.type === 'checkpoint' ? ['checkpoint', source.id, source.side, source.path] : source.type === 'text' ? ['text', source.label || '', source.id || ''] : [source.type, source.path]);
        return JSON.stringify([name(left), name(right)]);
    }

    /* ---- Why there is nothing to compare ---- */

    // A side is what the source has answered: { text, missing, binary, truncated, submodule, mode, commit }, and reason when it
    // says itself, in a sentence, why its text is not shown. equal: no line differs; blank: only because white space does not
    // count. Returns { why, side }, null when the lines can be shown.
    function emptyReason(left, right, { equal, blank } = {}) {
        const sides = [['left', left], ['right', right]];
        const find = name => sides.find(([, side]) => side[name]);
        if (find('reason')) return { why: 'reason', side: find('reason')[0] };
        if (find('gone')) return { why: 'no-version', side: find('gone')[0] }; // Not kept any more, which says nothing about the file.
        if (left.missing && right.missing && !find('submodule')) return { why: 'gone' };
        if (find('submodule')) return { why: 'submodule', side: find('submodule')[0] };
        if (find('binary')) return { why: 'binary', side: find('binary')[0], changed: !(left.blob && left.blob === right.blob) };
        if (find('truncated')) return { why: 'large', side: find('truncated')[0] };
        if (!equal) return null;
        if (blank) return { why: 'blank' };
        // A file that comes or goes without a single character in it.
        if (left.missing !== right.missing) return { why: left.missing ? 'new-empty' : 'gone-empty' };
        if (typeof left.raw === 'string' && typeof right.raw === 'string' && left.raw !== right.raw) return { why: 'ends', from: endName(left.raw), to: endName(right.raw) };
        if (left.mode && right.mode && left.mode !== right.mode) return { why: 'mode', from: left.mode, to: right.mode };
        if (left.path && right.path && left.path !== right.path && left.renamed) return { why: 'renamed', from: left.path, to: right.path };
        return { why: 'same' };
    }

    function endName(raw) {
        const pairs = (raw.match(/\r\n/g) || []).length;
        const all = (raw.match(/\n/g) || []).length;
        return !all ? '' : pairs === all ? 'CRLF' : pairs ? 'mixed' : 'LF';
    }

    // More than this is shown as the text of Git.
    function isTooMuch(list, lengthA, lengthB) {
        const { added, removed } = countsOf(list);
        return added + removed > MOST_LINES || lengthA > MOST_LENGTH || lengthB > MOST_LENGTH;
    }

    /* ---- Tabs that come back ---- */

    function cleanSource(raw) {
        if (!raw || typeof raw !== 'object' || !SOURCE_TYPES.includes(raw.type)) return null;
        const text = name => (typeof raw[name] === 'string' && raw[name].length <= 4096 ? raw[name] : '');
        const named = names => Object.fromEntries(names.filter(text).map(name => [name, text(name)]));
        if (raw.type === 'history') return text('id') ? { type: 'history', id: text('id'), ...named(['path', 'name']) } : null;
        if (!text('path')) return null;
        if (raw.type === 'file' || raw.type === 'disk') return { type: raw.type, path: text('path') };
        if (raw.type === 'checkpoint') return text('id') && ['before', 'after'].includes(raw.side) ? { type: 'checkpoint', id: text('id'), side: raw.side, ...named(['path', 'name']) } : null;
        if (!/^(HEAD|:[0-3]|[0-9a-f]{7,64}\^?)$/.test(text('ref'))) return null;
        const flags = ['renamed', 'first'].filter(name => raw[name] === true).map(name => [name, true]);
        return {
            type: 'git', ref: text('ref'), path: text('path'), ...(typeof raw.repository === 'string' ? { repository: text('repository') } : {}), ...Object.fromEntries(flags),
            // The versions of a merge are called by their branches.
            ...(/^:[123]$/.test(raw.ref) ? named(['name']) : {})
        };
    }

    // For the memory of a window: only what can be read again. null for texts that nobody keeps.
    function storedTab(tab) {
        const [left, right] = [cleanSource(tab && tab.left), cleanSource(tab && tab.right)];
        return left && right ? { left, right, ...(tab.pinned ? { pinned: true } : {}) } : null;
    }

    return {
        FOLD_MARGIN, FOLD_LEAST, FOLD_STEP, MOST_LINES, MOST_LENGTH, followRows, roughEdit, countsOf, kindOf, firstFrom, changeAt, lineAcross, isCommon, stepFrom, plainLine,
        foldsOf, openFold, showLine, foldsAfter, pairKind, pairOffers, gitPlaceOf, pairKey, emptyReason, isTooMuch, cleanSource, storedTab, isHash
    };
});

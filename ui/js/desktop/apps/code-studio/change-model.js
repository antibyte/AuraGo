// What was changed in a text, and what the index of Git has to look like when one of the changes is staged. Pure: texts and
// documents of CodeMirror go in, line numbers and texts come out.
//
// All ranges are lines from zero, the end is not included. A text is seen as what stands between its line breaks: "a\n" has the
// two lines "a" and "". So a line break that is missing at the end is a difference like every other one, and lines that are put
// back together are the text again, byte by byte.
//
//   changeRanges(a, b, { refine })     the diff for Chunk.build(), updateB() and the diff editor: { override: ... }
//   linesOfChunk(chunk, docA, docB)    { a0, a1, b0, b1 }, null when no line differs
//   changesOf(...)                     the changes of a file against HEAD and the index; everybody means these by "one change"
//   composeStage(...), composeUnstage(...)   the next text of the index
//   baseLineFor(changes, line)         the line in HEAD, null for one that was changed
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioChangeModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const EXACT_LINES = 800;       // up to here all paths are looked at, longer parts are cut at lines that exist once
    const MOST_LIKENESS = 2500;    // old lines times new lines that are looked at for the colour of a mark
    const MOST_STEPS = 400;        // what is still not alike after so many different lines counts as replaced
    const REFINE_LENGTH = 20000;   // of one replaced part, REFINE_TOTAL of all: more is not compared inside of the lines
    const REFINE_TOTAL = 200000;
    const LINES_BEHIND = 50;       // so many equal lines behind the last difference are looked at, see settled()

    /* ---- Which lines differ ---- */

    // Lines become numbers, the same text the same number.
    function numbered(a, b) {
        const known = new Map();
        const numbers = lines => Int32Array.from(lines, line => {
            let number = known.get(line);
            if (number === undefined) known.set(line, number = known.size);
            return number;
        });
        return [numbers(a), numbers(b), known.size];
    }

    // Hunks [a0, a1, b0, b1] in their order, apart from each other by at least one common line.
    function lineHunks(linesA, linesB) {
        const [a, b, kinds] = numbered(linesA, linesB);
        const hunks = [];
        const add = (a0, a1, b0, b1) => {
            const last = hunks[hunks.length - 1];
            if (last && last[1] === a0 && last[3] === b0) {
                last[1] = a1;
                last[3] = b1;
            } else hunks.push([a0, a1, b0, b1]);
        };
        const waiting = [[0, a.length, 0, b.length]];
        while (waiting.length) {
            let [a0, a1, b0, b1] = waiting.pop();
            while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) { a0 += 1; b0 += 1; }
            while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1 -= 1; b1 -= 1; }
            if (a0 === a1 && b0 === b1) continue;
            if (a0 === a1 || b0 === b1) {
                add(a0, a1, b0, b1);
                continue;
            }
            const anchors = a1 - a0 + b1 - b0 > EXACT_LINES ? sharedLines(a, b, a0, a1, b0, b1, kinds) : [];
            if (!anchors.length) {
                shortestEdit(a, b, a0, a1, b0, b1).forEach(hunk => add(...hunk));
                continue;
            }
            // The last part is put on the stack first, so that the hunks come out in their order.
            let [endA, endB] = [a1, b1];
            for (let index = anchors.length - 1; index >= 0; index -= 1) {
                const [lineA, lineB] = anchors[index];
                waiting.push([lineA + 1, endA, lineB + 1, endB]);
                [endA, endB] = [lineA, lineB];
            }
            waiting.push([a0, endA, b0, endB]);
        }
        return settled(hunks, a, b);
    }

    // Lines that exist once on each side and come in the same order: the longest such row.
    function sharedLines(a, b, a0, a1, b0, b1, kinds) {
        const countA = new Uint8Array(kinds);
        const countB = new Uint8Array(kinds);
        const placeB = new Int32Array(kinds);
        for (let at = a0; at < a1; at += 1) if (countA[a[at]] < 2) countA[a[at]] += 1;
        for (let at = b0; at < b1; at += 1) {
            if (countB[b[at]] < 2) countB[b[at]] += 1;
            placeB[b[at]] = at;
        }
        const pairs = [];
        for (let at = a0; at < a1; at += 1) if (countA[a[at]] === 1 && countB[a[at]] === 1) pairs.push([at, placeB[a[at]]]);
        const ends = []; // ends[n]: the pair that ends a row of n + 1 pairs as early as possible in b
        const before = new Int32Array(pairs.length);
        pairs.forEach(([, place], index) => {
            let low = 0;
            for (let high = ends.length; low < high;) {
                const middle = (low + high) >> 1;
                if (pairs[ends[middle]][1] < place) low = middle + 1;
                else high = middle;
            }
            before[index] = low ? ends[low - 1] : -1;
            ends[low] = index;
        });
        const row = [];
        for (let index = ends.length ? ends[ends.length - 1] : -1; index >= 0; index = before[index]) row.push(pairs[index]);
        return row.reverse();
    }

    // Myers: the fewest lines that have to go and to come.
    function shortestEdit(a, b, a0, a1, b0, b1) {
        const n = a1 - a0;
        const m = b1 - b0;
        const most = Math.min(n + m, n + m > EXACT_LINES ? MOST_STEPS : n + m);
        const reach = new Int32Array(2 * most + 3);
        const steps = [];
        for (let step = 0; step <= most; step += 1) {
            steps.push(reach.slice(most + 1 - step - 1, most + 1 + step + 2));
            for (let k = -step; k <= step; k += 2) {
                const at = most + 1 + k;
                let x = k === -step || (k !== step && reach[at - 1] < reach[at + 1]) ? reach[at + 1] : reach[at - 1] + 1;
                while (x < n && x - k < m && a[a0 + x] === b[b0 + x - k]) x += 1;
                reach[at] = x;
                if (x >= n && x - k >= m) return editHunks(steps, step, n, m, a0, b0);
            }
        }
        return [[a0, a1, b0, b1]];
    }

    // The way back through what every step has reached.
    function editHunks(steps, count, n, m, a0, b0) {
        const hunks = [];
        let x = n;
        let y = m;
        for (let step = count; step > 0; step -= 1) {
            const reach = steps[step]; // as it was before this step, from diagonal -step - 1 on
            const k = x - y;
            const at = k + step + 1;
            const down = k === -step || (k !== step && reach[at - 1] < reach[at + 1]);
            const fromX = down ? reach[at + 1] : reach[at - 1];
            const fromY = fromX - (down ? k + 1 : k - 1);
            const [toX, toY] = down ? [fromX, fromY + 1] : [fromX + 1, fromY];
            const last = hunks[hunks.length - 1];
            if (last && last[0] === a0 + toX && last[2] === b0 + toY) {
                last[0] = a0 + fromX;
                last[2] = b0 + fromY;
            } else hunks.push([a0 + fromX, a0 + toX, b0 + fromY, b0 + toY]);
            x = fromX;
            y = fromY;
        }
        return hunks.reverse();
    }

    // Lines that only came or only went can often stand at several places. The lowest one is that of Git, and the one where a
    // new function begins with its head and not with the brace of the one before.
    function settled(hunks, a, b) {
        const result = [];
        for (let index = hunks.length - 1; index >= 0; index -= 1) {
            let [a0, a1, b0, b1] = hunks[index];
            const next = result[result.length - 1];
            const [endA, endB] = next ? [next[0], next[2]] : [a.length, b.length];
            const [lines, from, to] = a0 === a1 ? [b, b0, b1] : [a, a0, a1];
            let by = 0;
            if (a0 === a1 || b0 === b1) while (a1 + by < endA && b1 + by < endB && lines[from + by] === lines[to + by]) by += 1;
            [a0, a1, b0, b1] = [a0 + by, a1 + by, b0 + by, b1 + by];
            if (next && a1 === endA && b1 === endB) {
                next[0] = a0;
                next[2] = b0;
            } else result.push([a0, a1, b0, b1]);
        }
        return result.reverse();
    }

    /* ---- The diff that everybody shares ---- */

    // For { override } of the diff configuration: places in the texts, what differs inside of replaced lines is told by refine,
    // the diff() of CodeMirror. Its own diff takes a long text with several changes for one single change.
    function changeRanges(a, b, { refine } = {}) {
        if (a === b) return [];
        const [start, endA, endB] = differentPart(a, b);
        const ranges = partRanges(a.slice(start, endA), b.slice(start, endB), refine);
        if (start) ranges.forEach(range => { for (let index = 0; index < 4; index += 1) range[index] += start; });
        return ranges;
    }

    function partRanges(a, b, refine) {
        const linesA = a.split('\n');
        const linesB = b.split('\n');
        const startsA = lineStarts(linesA);
        const startsB = lineStarts(linesB);
        const ranges = [];
        let left = REFINE_TOTAL;
        for (const [a0, a1, b0, b1] of lineHunks(linesA, linesB)) {
            // Whole lines go with the break behind them, at the end of the text with the one in front.
            const back = a1 < linesA.length && b1 < linesB.length ? 0 : 1;
            if ((a0 === a1 || b0 === b1) && startsA[a0] >= back && startsB[b0] >= back) {
                ranges.push([startsA[a0] - back, startsA[a1] - back, startsB[b0] - back, startsB[b1] - back]);
                continue;
            }
            const [fromA, toA, fromB, toB] = [startsA[a0], Math.max(startsA[a0], startsA[a1] - 1), startsB[b0], Math.max(startsB[b0], startsB[b1] - 1)];
            const length = toA - fromA + toB - fromB;
            if (refine && length <= Math.min(REFINE_LENGTH, left)) {
                left -= length;
                refine(a.slice(fromA, toA), b.slice(fromB, toB)).forEach(part => ranges.push([fromA + part.fromA, fromA + part.toA, fromB + part.fromB, fromB + part.toB]));
            } else ranges.push(withoutEqualEnds(a, b, fromA, toA, fromB, toB));
        }
        return ranges;
    }

    // Most of a long text is the same: only the lines from the first difference to a few behind the last one are compared.
    function differentPart(a, b) {
        const most = Math.min(a.length, b.length);
        let same = 0;
        for (let step = 1 << 16; step; step >>= 1) while (same + step <= most && a.slice(same, same + step) === b.slice(same, same + step)) same += step;
        const start = same ? a.lastIndexOf('\n', same - 1) + 1 : 0;
        let tail = 0;
        for (let step = 1 << 16; step; step >>= 1) {
            while (tail + step <= most - start && a.slice(a.length - tail - step, a.length - tail) === b.slice(b.length - tail - step, b.length - tail)) tail += step;
        }
        let end = a.length - tail - 1;
        for (let lines = 0; lines <= LINES_BEHIND; lines += 1) {
            end = a.indexOf('\n', end + 1);
            if (end < 0) return [start, a.length, b.length];
        }
        return [start, end + 1, b.length - a.length + end + 1];
    }

    function lineStarts(lines) {
        const starts = new Int32Array(lines.length + 1);
        lines.forEach((line, index) => { starts[index + 1] = starts[index] + line.length + 1; });
        return starts;
    }

    function withoutEqualEnds(a, b, fromA, toA, fromB, toB) {
        while (fromA < toA && fromB < toB && a.charCodeAt(fromA) === b.charCodeAt(fromB)) { fromA += 1; fromB += 1; }
        while (fromA < toA && fromB < toB && a.charCodeAt(toA - 1) === b.charCodeAt(toB - 1)) { toA -= 1; toB -= 1; }
        return [fromA, toA, fromB, toB];
    }

    /* ---- From chunks to the changes of a file ---- */

    // toA and toB of a chunk stand behind its last line break, which can be behind the end of the text.
    function linesOfChunk(chunk, docA, docB) {
        const lineOf = (doc, place) => (place > doc.length ? doc.lines : doc.lineAt(place).number - 1);
        let [a0, a1] = [lineOf(docA, chunk.fromA), lineOf(docA, chunk.toA)];
        let [b0, b1] = [lineOf(docB, chunk.fromB), lineOf(docB, chunk.toB)];
        const same = (a, b) => docA.line(a + 1).text === docB.line(b + 1).text;
        while (a0 < a1 && b0 < b1 && same(a0, b0)) { a0 += 1; b0 += 1; }
        while (a0 < a1 && b0 < b1 && same(a1 - 1, b1 - 1)) { a1 -= 1; b1 -= 1; }
        return a0 === a1 && b0 === b1 ? null : { a0, a1, b0, b1 };
    }

    function wordsOf(line) {
        return line.match(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) || [];
    }

    // How alike two lines are, from 0 to 1: the share of words and signs that both have.
    function likeness(a, b) {
        if (!a.length || !b.length) return 0;
        const left = new Map();
        a.forEach(word => left.set(word, (left.get(word) || 0) + 1));
        let common = 0;
        b.forEach(word => {
            const count = left.get(word);
            if (!count) return;
            left.set(word, count - 1);
            common += 1;
        });
        return 2 * common / (a.length + b.length);
    }

    // More new lines than old ones: which of them are the old ones, changed? Those that are most like them, in the same order.
    // The others are new. Returns for each new line whether it is one of the old ones.
    function linesThatStayed(oldLines, newLines) {
        const [n, m] = [oldLines.length, newLines.length];
        if (n >= m) return new Array(m).fill(true);
        if (n * m > MOST_LIKENESS) return newLines.map((_, index) => index < n);
        const [a, b] = [oldLines.map(wordsOf), newLines.map(wordsOf)];
        const best = Array.from({ length: n + 1 }, (_, i) => new Float64Array(m + 1).fill(i ? -1 : 0)); // -1: not enough new lines
        for (let i = 1; i <= n; i += 1) {
            for (let j = i; j <= m; j += 1) best[i][j] = Math.max(best[i][j - 1], best[i - 1][j - 1] + likeness(a[i - 1], b[j - 1]));
        }
        const stayed = new Array(m).fill(false);
        for (let i = n, j = m; i > 0; j -= 1) {
            if (j > i && best[i][j] === best[i][j - 1]) continue;
            stayed[j - 1] = true;
            i -= 1;
        }
        return stayed;
    }

    // Beside the lines of a chunk the tone of each new one: "mod" when it was there before in another form, else "add". A chunk
    // also holds very short lines that stayed between two others, such as "}": they look like the one above them.
    function hunkOfChunk(chunk, docA, docB) {
        const lines = linesOfChunk(chunk, docA, docB);
        if (!lines) return null;
        const { a0, a1, b0, b1 } = lines;
        if (a0 === a1 || b0 === b1) return { a0, a1, b0, b1, tones: new Array(b1 - b0).fill('add') };
        if (a1 - a0 === 1 && b1 - b0 === 1) return { a0, a1, b0, b1, tones: ['mod'] };
        const texts = (doc, from, to) => Array.from({ length: to - from }, (_, index) => doc.line(from + index + 1).text);
        const tones = new Array(b1 - b0).fill('');
        const [was, now] = [texts(docA, a0, a1), texts(docB, b0, b1)];
        lineHunks(was, now).forEach(([old0, old1, new0, new1]) => {
            linesThatStayed(was.slice(old0, old1), now.slice(new0, new1)).forEach((stayed, index) => { tones[new0 + index] = stayed ? 'mod' : 'add'; });
        });
        tones.forEach((tone, index) => { if (!tone) tones[index] = tones[index - 1] || 'mod'; });
        return { a0, a1, b0, b1, tones };
    }

    // The changes of a file. head and index are the hunks that lead from there to the text of the editor, index is null when it
    // has the text of HEAD. Where hunks of both meet they are one change, so that outside of the changes all three texts are the
    // same, and each change can be staged, unstaged and taken back without the others:
    //   { a0, a1, i0, i1, b0, b1    its lines in HEAD, in the index and in the editor
    //     kind    'add', 'mod', 'del', seen from HEAD; from the index when only that one differs (base: 'index')
    //     state   'open', 'staged', or 'part' when the index has a third text here
    //     marks   [{ line, toLine, tone, staged, below }], lines from one, for editor-marks.js }
    // sameText(a0, a1, i0, i1) tells whether HEAD and the index have the same lines there. lines is the number of lines in the
    // editor, created says that the file is new: then nothing in it is a modified line.
    function changesOf({ head, index, sameText, lines, created }) {
        const changes = [];
        let atHead = 0;
        let atIndex = 0;
        let offHead = 0; // how far the lines of the editor are ahead here
        let offIndex = 0;
        const staged = index || [];
        while (atHead < head.length || atIndex < staged.length) {
            const nextHead = head[atHead];
            const nextIndex = staged[atIndex];
            const b0 = Math.min(nextHead ? nextHead.b0 : Infinity, nextIndex ? nextIndex.b0 : Infinity);
            const [a0, i0] = [b0 - offHead, b0 - offIndex];
            let b1 = b0;
            const [firstHead, firstIndex] = [atHead, atIndex];
            for (;;) {
                if (atHead < head.length && head[atHead].b0 <= b1) {
                    b1 = Math.max(b1, head[atHead].b1);
                    offHead = head[atHead].b1 - head[atHead].a1;
                    atHead += 1;
                } else if (atIndex < staged.length && staged[atIndex].b0 <= b1) {
                    b1 = Math.max(b1, staged[atIndex].b1);
                    offIndex = staged[atIndex].b1 - staged[atIndex].a1;
                    atIndex += 1;
                } else break;
            }
            const change = { a0, a1: b1 - offHead, i0, i1: b1 - offIndex, b0, b1 };
            if (!index) Object.assign(change, { i0: a0, i1: change.a1 });
            const [fromHead, fromIndex] = [head.slice(firstHead, atHead), staged.slice(firstIndex, atIndex)];
            change.base = fromHead.length ? 'head' : 'index';
            change.state = !index || (fromIndex.length && fromHead.length && sameText(change.a0, change.a1, change.i0, change.i1)) ? 'open'
                : fromIndex.length ? 'part' : 'staged';
            const [old0, old1] = change.base === 'head' ? [change.a0, change.a1] : [change.i0, change.i1];
            change.kind = created || old0 === old1 ? 'add' : b0 === b1 ? 'del' : 'mod';
            change.marks = marksOf(change, fromHead.length ? fromHead : fromIndex, index ? fromIndex : null, lines, created);
            changes.push(change);
        }
        return changes;
    }

    // One mark for neighbours that look the same.
    function marksOf({ b0, b1, kind, state }, hunks, open, lines, created) {
        if (b0 === b1) return [{ line: Math.min(b0 + 1, lines), toLine: Math.min(b0 + 1, lines), tone: kind, staged: state === 'staged', below: b0 >= lines }];
        const marks = [];
        let hunk = 0;
        let part = 0;
        for (let line = b0; line < b1; line += 1) {
            while (hunk < hunks.length - 1 && hunks[hunk].b1 <= line) hunk += 1;
            while (open && part < open.length && open[part].b1 <= line) part += 1;
            const tone = created || kind === 'add' ? 'add' : hunks[hunk].tones[line - hunks[hunk].b0] || 'mod';
            const staged = !!open && !(part < open.length && open[part].b0 <= line);
            const last = marks[marks.length - 1];
            if (last && last.tone === tone && last.staged === staged) last.toLine = line + 1;
            else marks.push({ line: line + 1, toLine: line + 1, tone, staged, below: false });
        }
        return marks;
    }

    // The place of the first change that ends at this line of the editor or behind it.
    function firstChangeFrom(changes, line) {
        let low = 0;
        for (let high = changes.length; low < high;) {
            const middle = (low + high) >> 1;
            if (Math.max(changes[middle].b1, changes[middle].b0 + 1) <= line) low = middle + 1;
            else high = middle;
        }
        return low;
    }

    // The change at a line of the editor, for lines that went the one at the line behind them. lines as in changesOf().
    function changeAtLine(changes, line, lines) {
        const change = changes[firstChangeFrom(changes, line)];
        if (change && change.b0 <= line) return change;
        const last = changes[changes.length - 1];
        return last && last.b0 === last.b1 && last.b0 >= lines && line === lines - 1 ? last : null;
    }

    // The line of HEAD (or of the index) that stands unchanged at this line of the editor.
    function baseLineFor(changes, line, side = 'a') {
        const place = firstChangeFrom(changes, line);
        const next = changes[place];
        // Where only the index differs, the lines of the editor are those of HEAD.
        if (next && next.b0 <= line && line < next.b1) return next.base === 'index' && side === 'a' ? next.a0 + line - next.b0 : null;
        // Lines that went here stand in front of the line.
        const before = next && next.b0 === next.b1 && next.b0 === line ? next : changes[place - 1];
        return before ? line - before.b1 + before[side + '1'] : line;
    }

    /* ---- Texts with their own line ends ---- */

    function splitRaw(raw) {
        const texts = String(raw).split('\n');
        const ends = texts.map((text, index) => {
            if (index === texts.length - 1) return '';
            if (!text.endsWith('\r')) return '\n';
            texts[index] = text.slice(0, -1);
            return '\r\n';
        });
        return { texts, ends };
    }

    // The line end that a text has most often, '' without any.
    function commonEnd({ ends }) {
        const pairs = ends.filter(end => end === '\r\n').length;
        const single = ends.filter(end => end === '\n').length;
        return !pairs && !single ? '' : pairs > single ? '\r\n' : '\n';
    }

    // raw with other lines at i0 to i1. What stays keeps its line ends, what is the same in the new lines too. Other new lines
    // get the one of the text; when it has several and the new line comes with its own, that one.
    function replaceRawLines(raw, i0, i1, lines, fallback) {
        const { texts, ends } = splitRaw(raw);
        const common = commonEnd({ ends }) || fallback || '\n';
        const varied = ends.includes('\r\n');
        let place = i0;
        const put = lines.texts.map((text, index) => {
            let same = place;
            while (same < i1 && texts[same] !== text) same += 1;
            if (same < i1) place = same + 1;
            const own = varied && lines.ends && lines.ends[index];
            return { text, end: (same < i1 && ends[same]) || own || common };
        });
        const all = [...texts.slice(0, i0).map((text, index) => ({ text, end: ends[index] })), ...put,
            ...texts.slice(i1).map((text, index) => ({ text, end: ends[i1 + index] }))];
        // Only the last line has none, and the last one never has one.
        return all.map(({ text, end }, index) => text + (index === all.length - 1 ? '' : end || common)).join('');
    }

    // The index after a change was staged. bufferText is the text of the editor, "\r" stands in it only when the file has several
    // kinds of line ends. fallback is the line end for an index that has none.
    function composeStage({ indexRaw, bufferText, change, fallback }) {
        const { texts, ends } = splitRaw(bufferText);
        const own = ends.includes('\r\n') ? ends : null;
        return replaceRawLines(indexRaw, change.i0, change.i1, { texts: texts.slice(change.b0, change.b1), ends: own && own.slice(change.b0, change.b1) }, fallback);
    }

    // The index after a change was taken out of it again: its lines are those of HEAD.
    function composeUnstage({ indexRaw, headRaw, change }) {
        const head = splitRaw(headRaw);
        return replaceRawLines(indexRaw, change.i0, change.i1, { texts: head.texts.slice(change.a0, change.a1), ends: head.ends.slice(change.a0, change.a1) }, commonEnd(head));
    }

    // The edit for the editor that puts these lines to b0 up to b1.
    function replaceLines(doc, b0, b1, lines) {
        if (b1 < doc.lines) return { from: doc.line(b0 + 1).from, to: doc.line(b1 + 1).from, insert: lines.map(line => line + '\n').join('') };
        if (b0 > 0) return { from: doc.line(b0).to, to: doc.length, insert: lines.map(line => '\n' + line).join('') };
        return { from: 0, to: doc.length, insert: lines.join('\n') };
    }

    return { lineHunks, changeRanges, linesOfChunk, hunkOfChunk, changesOf, firstChangeFrom, changeAtLine, baseLineFor, splitRaw, commonEnd, composeStage, composeUnstage, replaceLines };
});

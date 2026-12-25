/* Where two values of a failed test differ, for the two columns of the results.
     comparedValues(one, other) -> [parts, parts], for each side its text in pieces: { text, isOther }
   Lines that are the same stand for each other, wherever they are. In the others only the middle that differs is marked. Blanks
   that make the whole difference get a sign, because nobody would see them. Values that are too long get no marks. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTestCompare = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const TEXT_MAX = 40000;
    const LINES_MAX = 400;

    // Which lines are the same: pairs of places, in order.
    function sameLines(a, b) {
        let from = 0, ends = 0;
        while (from < a.length && from < b.length && a[from] === b[from]) from += 1;
        while (ends < a.length - from && ends < b.length - from && a[a.length - 1 - ends] === b[b.length - 1 - ends]) ends += 1;
        const [rows, columns] = [a.length - from - ends, b.length - from - ends];
        const longest = Array.from({ length: rows + 1 }, () => new Uint16Array(columns + 1));
        for (let i = rows - 1; i >= 0; i -= 1) {
            for (let j = columns - 1; j >= 0; j -= 1) {
                longest[i][j] = a[from + i] === b[from + j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
            }
        }
        const pairs = Array.from({ length: from }, (_, at) => [at, at]);
        for (let i = 0, j = 0; i < rows && j < columns;) {
            if (a[from + i] === b[from + j]) pairs.push([from + i++, from + j++]);
            else if (longest[i + 1][j] >= longest[i][j + 1]) i += 1;
            else j += 1;
        }
        for (let at = ends; at > 0; at -= 1) pairs.push([a.length - at, b.length - at]);
        return pairs;
    }

    const visible = text => (/^\s+$/.test(text) ? text.replace(/ /g, '·').replace(/\t/g, '→').replace(/\r/g, '␍').replace(/\u00a0/g, '⍽') : text);

    // The middle of two lines that is not the same.
    function comparedLine(one, other) {
        const [a, b] = [Array.from(one), Array.from(other)];
        let from = 0, ends = 0;
        while (from < a.length && from < b.length && a[from] === b[from]) from += 1;
        while (ends < a.length - from && ends < b.length - from && a[a.length - 1 - ends] === b[b.length - 1 - ends]) ends += 1;
        const parts = signs => [
            { text: signs.slice(0, from).join(''), isOther: false },
            { text: visible(signs.slice(from, signs.length - ends).join('')), isOther: true },
            { text: signs.slice(signs.length - ends).join(''), isOther: false }
        ];
        return [parts(a), parts(b)];
    }

    function comparedValues(one, other) {
        const plain = text => [{ text, isOther: false }];
        const [a, b] = [one.split('\n'), other.split('\n')];
        if (one.length + other.length > TEXT_MAX || a.length > LINES_MAX || b.length > LINES_MAX) return [plain(one), plain(other)];
        const sides = [[], []];
        const put = (side, parts) => {
            const list = sides[side];
            if (list.length) parts = [{ text: '\n', isOther: false }, ...parts];
            parts.filter(part => part.text).forEach(part => {
                const last = list[list.length - 1];
                if (last && last.isOther === part.isOther) last.text += part.text;
                else list.push({ ...part });
            });
            if (!list.length) list.push({ text: '', isOther: false });
        };
        const alone = line => [{ text: visible(line) || '↵', isOther: true }];
        const [at, end] = [[0, 0], [a.length, b.length]];
        for (const [i, j] of [...sameLines(a, b), end]) {
            for (; at[0] < i || at[1] < j; at[0] += 1, at[1] += 1) {
                if (at[0] < i && at[1] < j) comparedLine(a[at[0]], b[at[1]]).forEach((parts, side) => put(side, parts));
                else if (at[0] < i) put(0, alone(a[at[0]]));
                else put(1, alone(b[at[1]]));
            }
            if (i < a.length && j < b.length) {
                put(0, plain(a[i]));
                put(1, plain(b[j]));
            }
            at[0] = i + 1;
            at[1] = j + 1;
        }
        return sides;
    }

    return { comparedValues };
});

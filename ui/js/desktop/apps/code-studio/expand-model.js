// Which piece of a text comes next when a selection grows. Candidates are ranges [from, to]; the smallest one that holds the
// selection and is larger wins, so it does not matter in which order they are found.
//
//   nextRange([12, 12], candidates)                 the next range or null
//   insideOf(text, from, to)                        what stands between the brackets or quotes of a piece: [from, to] or null
//   textRanges({ text, offset, from, to })          pieces of a text without a syntax tree: strings, brackets, paragraph
//   lineRange({ text, offset, from, to })           the text of the line or lines of a selection, or null
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioExpandModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const PAIRS = { '(': ')', '[': ']', '{': '}' };
    const CLOSERS = new Set(Object.values(PAIRS));
    const QUOTES = /^(["'`]{3}|["'`])/;

    function nextRange([from, to], candidates) {
        let best = null;
        for (const [start, end] of candidates) {
            if (start > from || end < to || (start === from && end === to)) continue;
            if (!best || end - start < best[1] - best[0]) best = [start, end];
        }
        return best;
    }

    function trimmed(text, from, to) {
        let start = from;
        let end = to;
        while (start < end && /\s/.test(text[start])) start += 1;
        while (end > start && /\s/.test(text[end - 1])) end -= 1;
        return end > start ? [start, end] : null;
    }

    // Prefixes such as r"..." and f'...' belong to the string.
    function insideOf(text, from, to) {
        const piece = text.slice(from, to);
        const prefix = /^[a-zA-Z]{0,2}(?=["'`])/.exec(piece);
        const start = from + (prefix ? prefix[0].length : 0);
        const quote = QUOTES.exec(text.slice(start, start + 3));
        if (quote) {
            const [mark] = quote;
            const single = mark.length === 3 && to - start < 6 ? mark[0] : mark;
            return to - start >= 2 * single.length && text.slice(0, to).endsWith(single) ? [start + single.length, to - single.length] : null;
        }
        return PAIRS[piece[0]] && piece.endsWith(PAIRS[piece[0]]) ? trimmed(text, from + 1, to - 1) : null;
    }

    // The text of the line, without its indentation: with it, the statement that begins there would no longer be larger.
    function lineRange({ text, offset = 0, from, to }) {
        const start = text.lastIndexOf('\n', from - offset - 1) + 1;
        const after = text.indexOf('\n', to - offset);
        const range = trimmed(text, start, after < 0 ? text.length : after);
        return range && range.map(place => place + offset);
    }

    // The brackets around a place, from the inside to the outside. Brackets in strings are not told apart here.
    function around(text, from, to) {
        const found = [];
        const open = [];
        let left = from - 1;
        let right = to;
        for (;;) {
            for (open.length = 0; left >= 0; left -= 1) {
                if (CLOSERS.has(text[left])) open.push(text[left]);
                else if (PAIRS[text[left]]) {
                    if (!open.length) break;
                    open.pop();
                }
            }
            if (left < 0) return found;
            for (open.length = 0; right < text.length; right += 1) {
                if (PAIRS[text[right]]) open.push(text[right]);
                else if (CLOSERS.has(text[right])) {
                    if (!open.length) break;
                    open.pop();
                }
            }
            if (right >= text.length) return found;
            if (PAIRS[text[left]] === text[right]) found.push([left, right + 1]);
            left -= 1;
            right += 1;
        }
    }

    function stringsIn(text, from, to) {
        const start = text.lastIndexOf('\n', from - 1) + 1;
        const after = text.indexOf('\n', to);
        const line = text.slice(start, after < 0 ? text.length : after);
        return [...line.matchAll(/(["'`])(?:\\.|(?!\1).)*\1/g)].map(match => [start + match.index, start + match.index + match[0].length]).filter(([first, last]) => first <= from && last >= to);
    }

    function textRanges({ text, offset = 0, from, to }) {
        const [first, last] = [from - offset, to - offset];
        const pieces = [...stringsIn(text, first, last), ...around(text, first, last)];
        const ranges = pieces.flatMap(([start, end]) => [insideOf(text, start, end), [start, end]].filter(Boolean));
        const before = text.slice(0, first).search(/\n[ \t]*\n(?![^]*\n[ \t]*\n)/);
        const start = before < 0 ? 0 : text.indexOf('\n', before + 1) + 1;
        const end = last > first && text[last - 1] === '\n' ? last - 1 : last;
        const after = text.slice(end).search(/\n[ \t]*(?:\n|$)/);
        ranges.push([start, after < 0 ? text.length : end + after]);
        return ranges.map(range => range.map(place => place + offset));
    }

    return { nextRange, insideOf, lineRange, textRanges };
});

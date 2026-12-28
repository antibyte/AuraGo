/* Search in files and long lists of Code Studio: where the hits of a line are, which part of the line a narrow panel shows,
   the rows of a grouped result, and which rows of a long list are drawn. No DOM access and no texts. Runs in the code-studio
   bundle (window.CodeStudioSearchModel) and under node (search-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioSearchModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MAX_HITS_IN_LINE = 100;
    const MAX_SNIPPET = 400;
    const MAX_INCLUDES = 8;
    const MIN_QUERY = 2; // a single letter is searched with Enter only

    // [start, end] of every hit in the line. regex carries the g flag, null marks nothing.
    function hitRanges(line, regex, limit = MAX_HITS_IN_LINE) {
        const text = String(line || '');
        const ranges = [];
        if (!regex) return ranges;
        regex.lastIndex = 0;
        for (let match = regex.exec(text); match && ranges.length < limit; match = regex.exec(text)) {
            if (match[0] === '') regex.lastIndex = match.index + (regex.unicode && text.codePointAt(match.index) > 0xffff ? 2 : 1);
            else ranges.push([match.index, match.index + match[0].length]);
        }
        regex.lastIndex = 0;
        return ranges;
    }

    // Where a text of which at most lead characters should stay in front of first has to begin: at the start of a word when
    // one is near.
    function leadStart(text, from, first, lead) {
        if (first - from <= lead) return from;
        const start = first - lead;
        const word = text.slice(start - 1, first).search(/(?<=[\s.,;:(){}[\]"'/=<>])\S/) - 1;
        return word > 0 && word < lead / 2 ? start + word : start;
    }

    // The end of a text that stands before a hit. length and after: how long the hit and the text behind it are.
    function shortLead(text, length, after, room) {
        const start = leadStart(text, 0, text.length, leadFor(text.length, length, after, room));
        return (start ? '\u2026' : '') + text.slice(start);
    }

    // How much text stays before a hit of this length in a panel that shows room characters: all of it while the hit is
    // visible then, else what the hit and the text behind it leave. That text gets less than half of the room.
    function leadFor(before, length, after, room) {
        if (before + Math.min(length, room / 2) <= room) return before;
        return Math.max(4, Math.floor(room - Math.min(length, room / 2) - Math.min(after, room * 0.45)) - 1);
    }

    // The part of the line around its first hit, as [{ text, hit }]. The indentation goes, and what stands before the hit
    // is cut when the hit would not be seen in room characters.
    function snippet(line, ranges, room) {
        const text = String(line || '');
        const indent = text.length - text.trimStart().length;
        const first = ranges.length ? ranges[0][0] : 0;
        const begin = Math.min(indent, ranges.length ? first : indent);
        const from = ranges.length ? leadStart(text, begin, first, leadFor(first - begin, ranges[0][1] - first, text.trimEnd().length - ranges[0][1], room)) : begin;
        const until = Math.min(text.length, from + MAX_SNIPPET);
        const parts = [];
        const push = (start, end, hit) => { if (end > start) parts.push({ text: text.slice(start, end), hit }); };
        let at = from;
        ranges.forEach(([start, end]) => {
            if (start >= until) return;
            push(at, start, false);
            push(Math.max(start, from), Math.min(end, until), true);
            at = Math.min(end, until);
        });
        push(at, until, false);
        if (from > begin && parts.length) parts.unshift({ text: '\u2026', hit: false });
        return parts;
    }

    // The results by file, in the order the server found them.
    function groupByFile(results) {
        const groups = new Map();
        results.forEach(result => {
            if (!groups.has(result.path)) groups.set(result.path, []);
            groups.get(result.path).push(result);
        });
        return Array.from(groups, ([path, items]) => ({ path, items }));
    }

    function resultKey(result) { return result.path + ':' + result.line; }

    /* ---- Limits: which files are searched ---- */

    function patterns(text) {
        return String(text || '').split(',').map(part => part.trim().replace(/^\.?\/+/, '')).filter(Boolean);
    }

    function globPattern(glob) {
        return new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\?/g, '.') + '$', 'i');
    }

    // The server takes one folder, one pattern for file names and one name to leave out. More patterns become more requests,
    // and what else is to be left out goes from the answer. scope: the folder that is searched.
    // Returns { requests: [{ path, include, exclude }], keeps(path), covers(path) }: keeps says whether a path of the answer
    // stays, covers whether a file belongs to the searched ones at all.
    function searchRequests({ scope, include, exclude }) {
        const inFolder = folder => (folder ? scope.replace(/\/$/, '') + '/' + folder : scope);
        const includes = patterns(include);
        const wanted = includes.slice(0, MAX_INCLUDES).map(pattern => {
            const slash = pattern.lastIndexOf('/');
            const folder = pattern.slice(0, Math.max(0, slash)).replace(/\/?\*+$/, '');
            const name = pattern.slice(slash + 1);
            return { path: inFolder(folder), include: name === '**' ? '' : name };
        });
        const unwanted = patterns(exclude).map(pattern => pattern.replace(/\/+(\*+)?$/, '')).filter(Boolean);
        const first = unwanted.find(pattern => !pattern.includes('/')) || '';
        const rules = unwanted.map(pattern => ({ whole: pattern.includes('/'), test: globPattern(pattern) }));
        const root = scope.replace(/\/$/, '') + '/';
        const requests = (wanted.length ? wanted : [{ path: scope, include: '' }]).map(request => ({ ...request, exclude: first }));
        const keeps = path => {
            const parts = (path.startsWith(root) ? path.slice(root.length) : path).split('/');
            return !rules.some(rule => (rule.whole ? parts.some((_, index) => rule.test.test(parts.slice(0, index + 1).join('/'))) : parts.some(part => rule.test.test(part))));
        };
        const covers = path => keeps(path) && requests.some(request => path.startsWith(request.path.replace(/\/$/, '') + '/')
            && (!request.include || globPattern(request.include).test(path.slice(path.lastIndexOf('/') + 1))));
        return { requests, keeps, covers, partial: includes.length > MAX_INCLUDES };
    }

    // Several answers as one list without doubles.
    function mergeResults(lists) {
        if (lists.length === 1) return lists[0];
        const seen = new Set();
        return lists.flat().filter(result => {
            const key = resultKey(result);
            return !seen.has(key) && seen.add(key);
        });
    }

    // Should typing start a search? An expression is often unfinished while it is typed; then nothing is asked.
    function worthSearching(query, options) {
        const text = String(query || '').trim();
        if (text.length < MIN_QUERY) return false;
        if (!options || !options.regex) return true;
        try {
            return !new RegExp(text).test('');
        } catch (_) {
            return false;
        }
    }

    /* ---- Long lists ---- */

    // Rows [from, to) of a list that lie in the window or close to it. offset: where the list begins, measured from the top
    // of the visible area (negative when it is scrolled out).
    function visibleRows({ count, rowHeight, offset, height, margin = 12 }) {
        if (!count || rowHeight <= 0) return { from: 0, to: 0 };
        const from = Math.max(0, Math.min(count, Math.floor(-offset / rowHeight) - margin));
        const to = Math.max(from, Math.min(count, Math.ceil((height - offset) / rowHeight) + margin));
        return { from, to };
    }

    // The row the keyboard goes to; -1 leaves the list upwards, count leaves it downwards.
    function nextRow(key, at, count, page) {
        switch (key) {
        case 'ArrowDown': return at + 1;
        case 'ArrowUp': return at - 1;
        case 'PageDown': return Math.min(count - 1, at + page);
        case 'PageUp': return Math.max(0, at - page);
        case 'Home': return 0;
        case 'End': return count - 1;
        default: return null;
        }
    }

    return { MIN_QUERY, hitRanges, shortLead, snippet, groupByFile, resultKey, searchRequests, mergeResults, worthSearching, visibleRows, nextRow };
});

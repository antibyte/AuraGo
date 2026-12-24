    // The calculations behind find and replace in a file: the pattern, its matches, the way from one to the next and the text
    // that takes the place of a match. Nothing here needs a document (find-model.test.cjs). find.js uses them.

    const FIND_LIMIT = 100000;
    const FIND_BUDGET_MS = 400;
    const FIND_WORD = '[\\p{L}\\p{N}_]';

    function escapeRegExp(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // All matches of a text, or of the part { from, to }. A regular expression without end is stopped by count and by time,
    // then "more" says so. An empty match is one as well: replacing ^ writes in front of every line.
    function findMatches(text, query, options, part) {
        const pattern = findPattern(query, options || {});
        const result = { matches: [], pattern, invalid: !!query && !pattern, more: false };
        if (!pattern) return result;
        const end = part ? part.to : text.length;
        const until = Date.now() + FIND_BUDGET_MS;
        pattern.lastIndex = part ? part.from : 0;
        for (let match = pattern.exec(text); match && match.index <= end; match = pattern.exec(text)) {
            const to = match.index + match[0].length;
            if (to <= end) result.matches.push({ from: match.index, to });
            // One character further, or two where one is written with two halves.
            if (to === match.index) pattern.lastIndex = to + (text.codePointAt(to) > 0xffff ? 2 : 1);
            if (result.matches.length >= FIND_LIMIT || (result.matches.length % 512 === 0 && Date.now() > until)) {
                result.more = true;
                break;
            }
        }
        return result;
    }

    // null for an empty query and for an expression that JavaScript cannot read. ^ and $ stand for the ends of a line. The
    // ends of a word know letters like ä and ß, which \b does not.
    function findPattern(query, options) {
        const needle = String(query || '');
        if (!needle) return null;
        const compile = (source, unicode) => {
            try {
                return new RegExp(source, (options.caseSensitive ? 'gm' : 'gim') + (unicode ? 'u' : ''));
            } catch (_) {
                return null;
            }
        };
        if (!options.regex) {
            const isWord = new RegExp('^' + FIND_WORD + '$', 'u');
            const letters = [...needle];
            const before = options.wholeWord && isWord.test(letters[0]) ? `(?<!${FIND_WORD})` : '';
            const after = options.wholeWord && isWord.test(letters[letters.length - 1]) ? `(?!${FIND_WORD})` : '';
            return compile(before + escapeRegExp(needle) + after, true) || compile(escapeRegExp(needle), false);
        }
        if (options.wholeWord) return compile(`(?<!${FIND_WORD})(?:${needle})(?!${FIND_WORD})`, true) || compile(`\\b(?:${needle})\\b`, false);
        // \p{L} and \u{1F600} only mean something in the strict reading, which refuses harmless things like \-.
        return (/\\p\{|\\u\{/i.test(needle) && compile(needle, true)) || compile(needle, false);
    }

    // Index of the first match that starts at the place or behind it; the number of matches when there is none.
    function findFirstFrom(matches, at) {
        let low = 0;
        let high = matches.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (matches[middle].from < at) low = middle + 1;
            else high = middle;
        }
        return low;
    }

    // Index of the match that is exactly this selection, or -1.
    function findSelected(matches, selection) {
        const index = findFirstFrom(matches, selection.from);
        return index < matches.length && matches[index].from === selection.from && matches[index].to === selection.to ? index : -1;
    }

    // Where a step ends. how: 'here' takes the match at the selection or the next one, 'next' and 'previous' leave it. Behind
    // the last match it goes on with the first one.
    function findStep(matches, selection, how) {
        if (!matches.length) return -1;
        const selected = findSelected(matches, selection);
        if (how === 'previous') return (findFirstFrom(matches, selection.from) - 1 + matches.length) % matches.length;
        if (how === 'next' && selected >= 0) return (selected + 1) % matches.length;
        return findFirstFrom(matches, how === 'next' ? selection.to : selection.from) % matches.length;
    }

    // What is written in place of a match. In a regular expression $1 and $& stand for what was found, \n and \t for a line
    // end and a tab.
    function findReplacement(text, match, pattern, template, regex) {
        if (!regex) return template;
        const here = new RegExp(pattern.source, pattern.flags.replace('g', '') + 'y');
        here.lastIndex = match.from;
        const found = here.exec(text);
        if (!found) return template;
        const start = text.lastIndexOf('\n', match.from - 1) + 1;
        const end = text.indexOf('\n', match.to);
        found.index -= start;
        const plain = template.replace(/\\([nt\\])/g, (_, sign) => ({ n: '\n', t: '\t', '\\': '\\' })[sign]);
        return expandReplaceTemplate(plain, found, text.slice(start, end < 0 ? text.length : end));
    }

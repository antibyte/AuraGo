// WasBas Handbook search (handbook Part 0 section 8): a client-side index over /wasbas-manual/search.json. Tokens are
// lower-case runs of letters, digits, $ and _. A document matches when every query token is a prefix of a token of its
// title or its text, or of the rest of its section (the words list of search.json, which ranks below a title or text
// match). Documents whose title holds every token come first, then the kinds ref, cls, wb and rt, then
// sections and chapters; ties prefer exact title tokens, shorter titles, then the book order. At most 50 results.
// snippet() cuts the text around the first match and marks the matched prefixes. Classic script; adds
// window.WasBasManualParts.search.
(function () {
    'use strict';

    const Parts = window.WasBasManualParts = window.WasBasManualParts || {};
    const LIMIT = 50;
    const SNIPPET_CHARS = 180;
    const SNIPPET_LEAD = 60;
    const SPLIT_RE = /[^\p{L}\p{N}$_]+/u;
    const WORD_CHAR_RE = /[\p{L}\p{N}$_]/u;
    const KIND_RANK = { ref: 0, cls: 0, wb: 0, rt: 0, section: 1, chapter: 1 };

    function tokenize(text) {
        return String(text == null ? '' : text).toLowerCase().split(SPLIT_RE).filter(Boolean);
    }

    function unique(list) {
        return Array.from(new Set(list));
    }

    // prepare turns the docs of search.json into entries with the unique title and text tokens, in book order.
    function prepare(docs) {
        return (Array.isArray(docs) ? docs : []).filter(doc => doc && typeof doc.id === 'string' && doc.id).map((doc, order) => ({
            doc: { id: doc.id, chapter: String(doc.chapter || ''), kind: String(doc.kind || ''), title: String(doc.title || ''), text: String(doc.text || '') },
            order,
            title: unique(tokenize(doc.title)),
            text: unique(tokenize(doc.text)),
            words: unique(tokenize(doc.words))
        }));
    }

    function hasPrefix(tokens, word) {
        for (let i = 0; i < tokens.length; i++) {
            if (tokens[i].startsWith(word)) return true;
        }
        return false;
    }

    function rank(hit) {
        const kind = hit.entry.doc.kind;
        return Object.prototype.hasOwnProperty.call(KIND_RANK, kind) ? KIND_RANK[kind] : 2;
    }

    // query returns at most LIMIT docs that match every token of q, best first: {id, chapter, kind, title, text,
    // titleMatch}.
    function query(entries, q) {
        const words = unique(tokenize(q));
        if (!words.length || !Array.isArray(entries)) return [];
        const hits = [];
        for (const entry of entries) {
            let inTitle = 0;
            let exact = 0;
            let weak = 0;
            let ok = true;
            for (const word of words) {
                if (hasPrefix(entry.title, word)) {
                    inTitle++;
                    if (entry.title.indexOf(word) >= 0) exact++;
                } else if (!hasPrefix(entry.text, word)) {
                    if (!hasPrefix(entry.words, word)) {
                        ok = false;
                        break;
                    }
                    weak++;
                }
            }
            if (ok) hits.push({ entry, titleMatch: inTitle === words.length, exact, weak });
        }
        hits.sort((a, b) => (Number(b.titleMatch) - Number(a.titleMatch)) || (a.weak - b.weak) || (rank(a) - rank(b)) || (b.exact - a.exact) ||
            (a.entry.title.length - b.entry.title.length) || (a.entry.order - b.entry.order));
        return hits.slice(0, LIMIT).map(hit => Object.assign({ titleMatch: hit.titleMatch }, hit.entry.doc));
    }

    // starts lists the positions in lower where word begins a token.
    function starts(lower, word) {
        const found = [];
        let at = lower.indexOf(word);
        while (at >= 0) {
            if (at === 0 || !WORD_CHAR_RE.test(lower[at - 1])) found.push(at);
            at = lower.indexOf(word, at + 1);
        }
        return found;
    }

    // snippet cuts about 180 characters of text around the first match: [{text, mark}], with an ellipsis part where the
    // text was cut. A text whose lower-case form changes length (rare letters) is shown without marks.
    function snippet(text, q) {
        const source = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
        if (!source) return [];
        const lower = source.toLowerCase();
        const words = lower.length === source.length ? unique(tokenize(q)) : [];
        const ranges = [];
        words.forEach(word => starts(lower, word).forEach(at => ranges.push([at, at + word.length])));
        ranges.sort((a, b) => a[0] - b[0]);
        const first = ranges.length ? ranges[0][0] : 0;
        let from = Math.max(0, first - SNIPPET_LEAD);
        if (from > 0) {
            const space = source.indexOf(' ', from);
            if (space >= 0 && space < first) from = space + 1;
        }
        let to = Math.min(source.length, from + SNIPPET_CHARS);
        if (to < source.length) {
            const space = source.lastIndexOf(' ', to);
            if (space > first) to = space;
        }
        const parts = [];
        if (from > 0) parts.push({ text: '… ', mark: false });
        let at = from;
        for (const [start, end] of ranges) {
            if (end <= at || start >= to) continue;
            const s = Math.max(start, at);
            const e = Math.min(end, to);
            if (s > at) parts.push({ text: source.slice(at, s), mark: false });
            parts.push({ text: source.slice(s, e), mark: true });
            at = e;
        }
        if (at < to) parts.push({ text: source.slice(at, to), mark: false });
        if (to < source.length) parts.push({ text: ' …', mark: false });
        return parts;
    }

    Parts.search = { LIMIT, tokenize, prepare, query, snippet };
})();

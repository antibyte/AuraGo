/* AuraSaga lexicon: per-locale input normalisation and the parser word tables. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PREFIX = 'saga.lex.';
    const BASE_VERBS = ['look', 'take', 'use', 'talk', 'give'];
    const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
    const PUNCT = /[\p{P}\p{S}]+/gu;
    const SPACES = /\s+/gu;

    // NFKC (folds full-width and half-width forms), lower case, punctuation and symbols to spaces,
    // whitespace collapsed and trimmed. Umlauts and the sharp s stay; the parser compares ae/oe/ue itself.
    function normalise(text, lex) {
        if (typeof text !== 'string') return '';
        return text.normalize('NFKC').toLowerCase().replace(PUNCT, ' ').replace(SPACES, ' ').trim();
    }

    function words(table, key) {
        const raw = table && typeof table[PREFIX + key] === 'string' ? table[PREFIX + key] : '';
        const out = [];
        raw.split('|').forEach(function (part) {
            const w = normalise(part);
            if (w && out.indexOf(w) < 0) out.push(w);
        });
        return out;
    }

    function build(locale, table) {
        const verbs = {};
        const dirs = {};
        (Array.isArray(SG.BASE_VERBS) ? SG.BASE_VERBS : BASE_VERBS).forEach(function (v) {
            verbs[v] = words(table, 'verb.' + v);
        });
        (Array.isArray(SG.DIRS) ? SG.DIRS : DIRS).forEach(function (d) {
            dirs[d] = words(table, 'dir.' + d);
        });
        return {
            locale: String(locale || ''),
            mode: table && table[PREFIX + 'mode'] === 'nospace' ? 'nospace' : 'space',
            verbs: verbs,
            go: words(table, 'go'),
            dirs: dirs,
            lookAround: words(table, 'look_around'),
            leave: words(table, 'leave'),
            stop: words(table, 'stop'),
            suffix: words(table, 'suffix')
        };
    }

    SG.lexicon = { build: build, normalise: normalise };
})(typeof window !== 'undefined' ? window : globalThis);

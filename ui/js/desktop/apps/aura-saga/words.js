/* AuraSaga words: text helpers shared by core and DOM: template fill, in-world line lookup with story override and variants, display names, article stripping and the story-locale lang bundle. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const UI_PREFIX = 'saga.ui.';
    const MAX_VALUE = 200;
    const MAX_VARIANTS = 9;
    const PLACEHOLDER = /\{([a-z0-9_]+)\}/g;
    const APOSTROPHES = ["'", String.fromCharCode(0x2019)];

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function str(table, key) {
        return hasOwn(table, key) && typeof table[key] === 'string' ? table[key] : null;
    }

    // Single pass: text that came from a value is never scanned again. Values are strings or finite numbers.
    function fill(template, params) {
        const text = typeof template === 'string' ? template : '';
        const values = params !== null && typeof params === 'object' ? params : {};
        return text.replace(PLACEHOLDER, function (whole, key) {
            if (!hasOwn(values, key)) return whole;
            const v = values[key];
            if (typeof v === 'string') return SG.util.plainLine(v, MAX_VALUE);
            if (typeof v === 'number' && isFinite(v)) return String(v);
            return whole;
        });
    }

    function tablesOf(lang) {
        return lang && Array.isArray(lang.tables) ? lang.tables : [];
    }

    function packId(pack) {
        return pack && SG.util.isId(pack.id) ? pack.id : null;
    }

    // The part of a key after `saga.ui.`; a key without a prefix counts as that part; other `saga.` keys give null.
    function uiRest(key) {
        if (typeof key !== 'string' || !key) return null;
        if (key.indexOf(UI_PREFIX) === 0) return key.slice(UI_PREFIX.length);
        return key.indexOf('saga.') === 0 ? null : key;
    }

    // Story override `saga.<story>.ui.<rest>` in the story tables first, then the story-locale UI table.
    function rawUi(lang, pack, rest) {
        const id = packId(pack);
        if (id) {
            const hit = SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + rest);
            if (hit !== null && hit !== '') return hit;
        }
        const own = str(lang && lang.ui, UI_PREFIX + rest);
        return own !== null && own !== '' ? own : null;
    }

    function raw(lang, pack, key) {
        const rest = uiRest(key);
        if (rest !== null) return rawUi(lang, pack, rest);
        if (typeof key !== 'string' || !key) return null;
        const hit = SG.text.lookup(tablesOf(lang), key);
        return hit !== null && hit !== '' ? hit : null;
    }

    function ui(lang, pack, key, params) {
        const text = raw(lang, pack, key);
        return text === null ? '' : fill(text, params);
    }

    function has(lang, pack, key) {
        return raw(lang, pack, key) !== null;
    }

    // key, key_2, key_3 ... as far as they exist without a gap. A story that overrides the base line brings its own set.
    function variantList(lang, pack, rest) {
        const id = packId(pack);
        const sources = [];
        if (id && SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + rest) !== null) {
            sources.push(function (k) { return SG.text.lookup(tablesOf(lang), 'saga.' + id + '.ui.' + k); });
        }
        sources.push(function (k) { return str(lang && lang.ui, UI_PREFIX + k); });
        for (let s = 0; s < sources.length; s += 1) {
            const out = [];
            for (let n = 1; n <= MAX_VARIANTS; n += 1) {
                const t = sources[s](n === 1 ? rest : rest + '_' + n);
                if (t === null || t === '') break;
                out.push(t);
            }
            if (out.length) return out;
        }
        return [];
    }

    // n is a running counter (any integer); it wraps over the variants that exist.
    function variant(lang, pack, key, n) {
        const rest = uiRest(key);
        if (rest === null) return '';
        const list = variantList(lang, pack, rest);
        if (!list.length) return '';
        const i = Number.isInteger(n) ? n : 0;
        return list[((i % list.length) + list.length) % list.length];
    }

    // First alternative of the `name` key; the id when the table has none.
    function name(lang, pack, kind, id) {
        if (typeof id !== 'string') return '';
        if (!packId(pack) || typeof kind !== 'string') return id;
        const text = SG.text.lookup(tablesOf(lang), SG.pack.textKey(pack, kind, id, 'name'));
        const first = typeof text === 'string' ? text.split('|')[0].trim() : '';
        return first || id;
    }

    function articlesOf(lang) {
        const list = str(lang && lang.ui, UI_PREFIX + 'cmd.articles');
        return (list === null ? '' : list).split('|').map(function (a) {
            return a.trim().toLowerCase();
        }).filter(Boolean);
    }

    // Removes one leading article: a word followed by a space, or an elided prefix such as l' when the list holds it.
    // The name is never emptied.
    function bare(lang, text) {
        const s = typeof text === 'string' ? text.trim() : '';
        if (!s) return '';
        const articles = articlesOf(lang);
        const lower = s.toLowerCase();
        for (let i = 0; i < articles.length; i += 1) {
            const a = articles[i];
            const elided = APOSTROPHES.indexOf(a.charAt(a.length - 1)) >= 0;
            if (!elided && lower.indexOf(a + ' ') !== 0) continue;
            if (elided && lower.indexOf(a) !== 0) continue;
            const cut = s.slice(a.length).trim();
            if (cut) return cut;
        }
        return s;
    }

    function lang(locale, uiTable, tables) {
        const table = uiTable !== null && typeof uiTable === 'object' ? uiTable : {};
        const list = (Array.isArray(tables) ? tables : []).filter(function (t) { return t !== null && typeof t === 'object'; });
        return { locale: String(locale || ''), ui: table, tables: list, lex: SG.lexicon.build(locale, table) };
    }

    SG.words = { fill: fill, ui: ui, variant: variant, name: name, bare: bare, has: has, lang: lang };
})(typeof window !== 'undefined' ? window : globalThis);

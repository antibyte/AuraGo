/* AuraSaga i18n: locale choice, loading the UI and story tables and the T text facade. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const FALLBACK = 'en';
    const UI_PREFIX = 'saga.ui.';
    const MAX_TABLE_CHARS = 262144;
    const MAX_STORY_TABLE_CHARS = 524288;

    // Loaded UI tables by locale: a table is requested once per page.
    const tables = Object.create(null);
    const warned = Object.create(null);

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function known(code) {
        return typeof code === 'string' && LOCALES.indexOf(code) !== -1;
    }

    // 'de-AT', 'de_AT' and 'DE' all give 'de'; anything that is not one of the 16 codes gives ''.
    function normal(raw) {
        if (typeof raw !== 'string') return '';
        const base = raw.trim().toLowerCase().split(/[-_]/)[0];
        return known(base) ? base : '';
    }

    function shellLang(shell) {
        if (!shell) return '';
        let v = shell.lang;
        if (typeof v === 'function') {
            try {
                v = v.call(shell);
            } catch (err) {
                v = '';
            }
        }
        return normal(v);
    }

    function pickLocale(shell) {
        const fromShell = shellLang(shell);
        if (fromShell) return fromShell;
        const nav = SG.kit && SG.kit.root ? SG.kit.root.navigator : null;
        const fromNav = nav ? normal(nav.language) : '';
        return fromNav || FALLBACK;
    }

    function storyLocale(entry, uiLocale) {
        const list = entry && Array.isArray(entry.locales) ? entry.locales.filter(known) : [];
        const ui = normal(uiLocale) || FALLBACK;
        if (list.indexOf(ui) !== -1) return ui;
        const source = entry ? normal(entry.sourceLocale) : '';
        if (source) return source;
        return list.length ? list[0] : FALLBACK;
    }

    // Only string values of a flat object are kept; anything else is not a table.
    function cleanTable(value) {
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
        const out = {};
        let count = 0;
        Object.keys(value).forEach(function (k) {
            if (typeof value[k] === 'string') {
                out[k] = value[k];
                count += 1;
            }
        });
        return count ? out : null;
    }

    function fetchUi(locale, signal) {
        if (hasOwn(tables, locale)) return Promise.resolve({ ok: true, table: tables[locale] });
        return SG.net.json(SG.net.paths.uiTable(locale), { signal: signal, maxChars: MAX_TABLE_CHARS }).then(function (res) {
            const table = res.ok ? cleanTable(res.value) : null;
            if (!table) return { ok: false, table: null, error: res.ok ? 'json' : res.error };
            tables[locale] = table;
            return { ok: true, table: table };
        });
    }

    // The table of the desktop language; when it cannot be loaded, English. `locale` tells which one arrived.
    function loadUi(uiLocale, signal) {
        const want = normal(uiLocale) || FALLBACK;
        return fetchUi(want, signal).then(function (res) {
            if (res.ok || want === FALLBACK || (signal && signal.aborted)) {
                return { ok: res.ok, table: res.table || {}, locale: want, error: res.error || '' };
            }
            return fetchUi(FALLBACK, signal).then(function (en) {
                return { ok: en.ok, table: en.table || {}, locale: FALLBACK, error: en.error || '' };
            });
        });
    }

    function fetchStoryTable(storyId, locale, signal) {
        return SG.net.json(SG.net.paths.storyTable(storyId, locale), { signal: signal, maxChars: MAX_STORY_TABLE_CHARS }).then(function (res) {
            const table = res.ok ? cleanTable(res.value) : null;
            return table ? { ok: true, table: table } : { ok: false, table: null, error: res.ok ? 'json' : res.error };
        });
    }

    // ui = UI table of the story locale, tables = [story table of the story locale, source-locale table when it differs].
    // When the story locale cannot be loaded, the source locale is used for both and `locale` names the one that arrived.
    function loadStory(storyId, storyLoc, sourceLocale, signal) {
        const want = normal(storyLoc) || FALLBACK;
        const source = normal(sourceLocale) || want;
        const attempt = function (locale) {
            const jobs = [fetchUi(locale, signal), fetchStoryTable(storyId, locale, signal)];
            if (locale !== source) jobs.push(fetchStoryTable(storyId, source, signal));
            return Promise.all(jobs).then(function (r) {
                if (!r[0].ok || !r[1].ok) {
                    return { ok: false, locale: locale, ui: {}, tables: [], error: (r[0].ok ? r[1] : r[0]).error || 'network' };
                }
                const list = [r[1].table];
                if (r[2] && r[2].ok) list.push(r[2].table);
                return { ok: true, locale: locale, ui: r[0].table, tables: list, error: '' };
            });
        };
        return attempt(want).then(function (res) {
            if (res.ok || want === source || (signal && signal.aborted)) return res;
            return attempt(source);
        });
    }

    function langOf(locale, ui, list) {
        return SG.words.lang(locale, ui, list);
    }

    function warnOnce(key) {
        if (hasOwn(warned, key)) return;
        warned[key] = true;
        if (typeof console !== 'undefined' && console && typeof console.warn === 'function') {
            console.warn('aura-saga: missing text key ' + key.slice(0, 80));
        }
    }

    // chrome = flat UI table of the desktop language; lang = story-locale bundle; pack = the loaded pack (or null).
    function make(parts) {
        const o = parts || {};
        const chrome = o.chrome !== null && typeof o.chrome === 'object' ? o.chrome : {};
        const lang = o.lang || langOf('', {}, []);
        const pack = o.pack || null;
        const counters = Object.create(null);

        const t = function (key, params) {
            const k = typeof key === 'string' && key.indexOf('saga.') !== 0 ? UI_PREFIX + key : String(key);
            if (hasOwn(chrome, k) && typeof chrome[k] === 'string' && chrome[k] !== '') return SG.words.fill(chrome[k], params);
            warnOnce(k);
            return '';
        };
        const p = function (key, params) {
            return SG.words.ui(lang, pack, key, params);
        };
        // key, key_2, key_3 ... in turn, so the same variant does not come twice in a row.
        const line = function (key, params) {
            const id = String(key);
            const n = hasOwn(counters, id) ? counters[id] : 0;
            counters[id] = n + 1;
            const picked = SG.words.variant(lang, pack, key, n);
            return picked === '' ? p(key, params) : SG.words.fill(picked, params);
        };
        const text = function (key) {
            return SG.text.lookup(lang.tables, key);
        };
        const segments = function (key, state) {
            const source = text(key);
            return source === null ? [] : SG.text.segments(source, { pack: pack, state: state || {}, tables: lang.tables });
        };
        const name = function (kind, id) {
            return SG.words.name(lang, pack, kind, id);
        };
        return {
            t: t, p: p, line: line, text: text, segments: segments, name: name,
            locale: lang.locale, ui: lang.ui, tables: lang.tables, lex: lang.lex, lang: lang
        };
    }

    SG.i18n = {
        LOCALES: LOCALES, pickLocale: pickLocale, storyLocale: storyLocale, loadUi: loadUi, loadStory: loadStory,
        lang: langOf, make: make
    };
})(typeof window !== 'undefined' ? window : globalThis);

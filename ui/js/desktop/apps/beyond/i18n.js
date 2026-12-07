/* Beyond i18n: the desktop text table through the shell's t(), with placeholder filling and key checks. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const LOCALES = BY.core.LOCALES;

    // {name} and {{name}} become the value of vars.name.
    function fill(text, vars) {
        let out = String(text === undefined || text === null ? '' : text);
        if (!vars || typeof vars !== 'object') return out;
        const names = Object.keys(vars);
        for (let i = 0; i < names.length; i++) {
            const value = String(vars[names[i]] === undefined || vars[names[i]] === null ? '' : vars[names[i]]);
            out = out.split('{{' + names[i] + '}}').join(value).split('{' + names[i] + '}').join(value);
        }
        return out;
    }

    // make(ctx) returns the text facade of one window. A key that the table lacks gives '': no English fallback
    // is invented in code, the registration test keeps every key in every locale.
    function make(ctx) {
        const translate = ctx && typeof ctx.t === 'function' ? ctx.t : null;
        const raw = function (key) {
            if (!translate) return '';
            let value;
            try {
                value = translate(key);
            } catch (err) {
                return '';
            }
            return typeof value === 'string' && value !== '' && value !== key ? value : '';
        };
        const t = function (key, vars) {
            return fill(raw(key), vars);
        };
        const has = function (key) {
            return raw(key) !== '';
        };
        // A key built at run time: prefix + id; '' when the table lacks it.
        const pick = function (prefix, id, vars) {
            const key = prefix + String(id === undefined || id === null ? '' : id);
            const text = raw(key);
            return text === '' ? '' : fill(text, vars);
        };
        const locale = function () {
            const fromCtx = BY.core.normalizeLocale(ctx && ctx.lang);
            if (fromCtx) return fromCtx;
            const doc = root.document;
            return BY.core.normalizeLocale(doc && doc.documentElement ? doc.documentElement.lang : '') || 'en';
        };
        return { t: t, has: has, pick: pick, locale: locale };
    }

    BY.i18n = { LOCALES: LOCALES, fill: fill, make: make };
})(typeof window !== 'undefined' ? window : globalThis);

/* AuraSaga save-core: versioned save envelope, migrations, encode and decode. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FORMAT = 'aura-saga-save';
    // MAX_BYTES counts UTF-16 code units (string length), as decode does.
    const MAX_BYTES = 400000;
    const LOG_MAX = 200;
    // MIGRATIONS[n] takes an envelope of save version n and returns it upgraded to version n + 1.
    const MIGRATIONS = {};

    function fail(error) {
        return { ok: false, state: null, log: [], error: error };
    }

    // Keeps only strings and plain objects of a list, and of those the last LOG_MAX.
    function cleanLog(list) {
        if (!Array.isArray(list)) return [];
        return list.filter((x) => typeof x === 'string' || SG.util.isObj(x)).slice(-LOG_MAX);
    }

    function wrap(pack, state, meta) {
        const m = meta && typeof meta === 'object' ? meta : {};
        const at = typeof m.at === 'string' || (typeof m.at === 'number' && Number.isFinite(m.at)) ? m.at : null;
        return {
            format: FORMAT,
            v: SG.VERSION,
            story: pack.id,
            packV: pack.v,
            at: at,
            title: typeof m.title === 'string' ? m.title : '',
            state: SG.util.clone(state),
            log: cleanLog(Array.isArray(m.log) ? SG.util.clone(m.log) : [])
        };
    }

    function unwrap(pack, envelope) {
        let env;
        try {
            env = SG.util.clone(envelope);
        } catch (e) {
            return fail('format');
        }
        if (!SG.util.isObj(env) || env.format !== FORMAT) return fail('format');
        if (env.story !== pack.id) return fail('story');
        if (!Number.isInteger(env.v) || env.v < 0 || env.v > SG.VERSION) return fail('version');
        while (env.v < SG.VERSION) {
            const from = env.v;
            const step = Object.prototype.hasOwnProperty.call(MIGRATIONS, from) ? MIGRATIONS[from] : null;
            if (typeof step !== 'function') return fail('version');
            let next;
            try {
                next = step(env);
            } catch (e) {
                return fail('version');
            }
            if (!SG.util.isObj(next)) return fail('version');
            env = next;
            env.v = from + 1;
        }
        if (!SG.util.isObj(env.state)) return fail('state');
        return {
            ok: true,
            state: SG.state.normalise(pack, env.state),
            log: cleanLog(env.log),
            error: null
        };
    }

    function encode(envelope) {
        let text;
        try {
            text = JSON.stringify(envelope);
        } catch (e) {
            return null;
        }
        return typeof text === 'string' && text.length <= MAX_BYTES ? text : null;
    }

    function decode(text) {
        if (typeof text !== 'string' || text.length > MAX_BYTES) return null;
        try {
            return JSON.parse(text);
        } catch (e) {
            return null;
        }
    }

    SG.saveCore = {
        FORMAT: FORMAT, MAX_BYTES: MAX_BYTES, LOG_MAX: LOG_MAX, MIGRATIONS: MIGRATIONS,
        wrap: wrap, unwrap: unwrap, encode: encode, decode: decode
    };
})(typeof window !== 'undefined' ? window : globalThis);

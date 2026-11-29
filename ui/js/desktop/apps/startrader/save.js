/* StarTrader save: versioned export and import of a world, compact encoding, size limits and the slot index. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const K = deepFreeze({
        SLOTS: ['auto', '1', '2', '3'], MAX_EXPORT: 400000, MAX_IMPORT: 1000000,
        FLAG_RE: /^[a-zA-Z0-9_.:-]{1,64}$/, FLAG_MAX: 256, KEY_RE: /^startrader(\.[A-Za-z0-9_]+){2,}$/,
        TYPED_PARAMS: ['cr', 'day', 'days', 'ly', 'dist', 'pct', 'commodity', 'hull', 'item', 'species', 'list', 'raw'],
        FORMAT: 'startrader-save', INDEX_KEY: 'aurago.desktop.startrader.saves.v1', SAVE_PREFIX: 'aurago.desktop.startrader.save.',
        SAVE_SUFFIX: '.v1', TRIM: { prices: 20, log: 60, news: 30, markets: 40 }
    });

    // MIGRATIONS[v] turns a file of version v into version v + 1. Version 1 is the first, so the table is empty.
    const MIGRATIONS = {};

    function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

    // JSON with every object's keys sorted: the same world always gives the same text.
    function stable(v) {
        if (v === null || typeof v !== 'object') return JSON.stringify(v);
        if (Array.isArray(v)) return '[' + v.map(function (x) { return x === undefined ? 'null' : stable(x); }).join(',') + ']';
        const parts = [];
        Object.keys(v).sort().forEach(function (k) {
            if (v[k] !== undefined) parts.push(JSON.stringify(k) + ':' + stable(v[k]));
        });
        return '{' + parts.join(',') + '}';
    }

    function slotKey(slot) { return K.SAVE_PREFIX + slot + K.SAVE_SUFFIX; }
    function bakKey(slot) { return slotKey(slot) + '.bak'; }

    // ---- compact encoding (rule 1) ------------------------------------------------------------

    function encodeWorld(world) {
        const w = ST.util.deepCopy(world);
        const list = ST.goods.LIST;
        Object.keys(w.markets || {}).forEach(function (d) {
            const s = w.markets[d].stock || {};
            w.markets[d].stock = list.map(function (c) { return Math.max(0, Math.round(typeof s[c.id] === 'number' ? s[c.id] : 0)); });
        });
        Object.keys(w.known || {}).forEach(function (g) {
            const prices = w.known[g].prices || {};
            Object.keys(prices).forEach(function (d) {
                ['buy', 'sell'].forEach(function (side) {
                    const m = prices[d][side] || {};
                    prices[d][side] = list.map(function (c) { return typeof m[c.id] === 'number' ? Math.round(m[c.id]) : -1; });
                });
            });
        });
        return w;
    }

    function decodeWorld(raw) {
        const list = ST.goods.LIST;
        const fromArray = function (a, absent) {
            const out = {};
            a.forEach(function (v, i) { if (i < list.length && typeof v === 'number' && !(absent && v < 0)) out[list[i].id] = v; });
            return out;
        };
        if (isObj(raw.markets)) {
            Object.keys(raw.markets).forEach(function (d) {
                const m = raw.markets[d];
                if (isObj(m) && Array.isArray(m.stock)) m.stock = m.stock.length === list.length ? fromArray(m.stock, false) : null;
            });
        }
        if (isObj(raw.known)) {
            Object.keys(raw.known).forEach(function (g) {
                const prices = isObj(raw.known[g]) && isObj(raw.known[g].prices) ? raw.known[g].prices : {};
                Object.keys(prices).forEach(function (d) {
                    if (!isObj(prices[d])) return;
                    ['buy', 'sell'].forEach(function (side) {
                        if (Array.isArray(prices[d][side])) prices[d][side] = fromArray(prices[d][side], true);
                    });
                });
            });
        }
        return raw;
    }

    // ---- export -------------------------------------------------------------------------------

    function newestFirst(obj, limit) {
        Object.keys(obj).sort(function (a, b) { return (obj[b].day || 0) - (obj[a].day || 0) || (a < b ? -1 : 1); })
            .slice(limit).forEach(function (k) { delete obj[k]; });
    }

    function trimStep(file, step) {
        const w = file.world;
        if (step === 0) Object.keys(w.known || {}).forEach(function (g) { newestFirst(w.known[g].prices || {}, K.TRIM.prices); });
        else if (step === 1) w.log = (w.log || []).slice(0, K.TRIM.log);
        else if (step === 2) w.news = (w.news || []).slice(0, K.TRIM.news);
        else if (step === 3) newestFirst(w.markets || {}, K.TRIM.markets);
        else if (w.missions) w.missions.boards = {};
    }

    function exportWorld(world, opts) {
        const now = opts && typeof opts.now === 'number' && Number.isFinite(opts.now) ? opts.now : null;
        const file = { format: K.FORMAT, v: ST.VERSION, savedAt: now, summary: ST.world.summary(world), world: encodeWorld(world) };
        let text = stable(file);
        for (let step = 0; step < 5 && text.length > K.MAX_EXPORT; step++) {
            trimStep(file, step);
            text = stable(file);
        }
        return text;
    }

    // ---- import -------------------------------------------------------------------------------

    function importWorld(text) {
        const bad = function (reason) { return { ok: false, reason: reason, world: null, warnings: [] }; };
        if (typeof text !== 'string') return bad('format');
        if (text.length > K.MAX_IMPORT) return bad('too_big');
        let file;
        try { file = JSON.parse(text); } catch (e) { return bad('json'); }
        if (!isObj(file) || file.format !== K.FORMAT) return bad('format');
        if (!Number.isInteger(file.v) || file.v < 1 || file.v > ST.VERSION) return bad('version');
        let raw = file.world;
        for (let v = file.v; v < ST.VERSION; v++) if (MIGRATIONS[v]) raw = MIGRATIONS[v](raw);
        if (!isObj(raw) || typeof raw.seed !== 'string' || !isObj(raw.player) || !isObj(raw.player.ship) || !ST.hulls.get(raw.player.ship.hull)) return bad('invalid');
        const warnings = [];
        try {
            return { ok: true, reason: null, world: ST.save.clamp(decodeWorld(raw), warnings), warnings: warnings };
        } catch (e) {
            return bad('invalid');
        }
    }

    // ---- slots --------------------------------------------------------------------------------

    function validSlot(slot) { return K.SLOTS.indexOf(slot) >= 0; }

    // A file the game can continue from: it reads and its world has a place to stand (a dock). Every save the game writes has one
    // (write() refuses a world in flight, and a hub state saved on close is docked); a file without one fails every Continue.
    // A file that is merely too new or too big keeps its own message on load and is not judged here.
    function playable(raw) {
        const res = importWorld(raw);
        if (res.ok) return !!(res.world && res.world.loc && res.world.loc.dock);
        return res.reason !== 'invalid';
    }

    function summaryOf(slot, raw) {
        if (typeof raw !== 'string' || raw.length > K.MAX_IMPORT) return null;
        try {
            const file = JSON.parse(raw);
            if (!isObj(file) || file.format !== K.FORMAT || !isObj(file.summary)) return null;
            if (!playable(raw)) return null;
            return Object.assign({ slot: slot, exists: true, bytes: raw.length, savedAt: typeof file.savedAt === 'number' ? file.savedAt : null }, file.summary);
        } catch (e) {
            return null;
        }
    }

    function readIndex(storage) {
        try {
            const text = storage.get(K.INDEX_KEY);
            if (typeof text !== 'string' || text.length > K.MAX_IMPORT) return null;
            const idx = JSON.parse(text);
            // p: 2 marks an index whose summaries were judged by playable(); an older index is rebuilt from the saves
            return isObj(idx) && idx.v === 1 && idx.p === 2 && isObj(idx.slots) ? idx : null;
        } catch (e) {
            return null;
        }
    }

    function writeIndex(storage, slots) {
        try {
            const map = {};
            slots.forEach(function (s) { if (s.exists) map[s.slot] = s; });
            storage.set(K.INDEX_KEY, JSON.stringify({ v: 1, p: 2, slots: map }));
        } catch (e) { /* the index is rebuilt from the saves when it is missing */ }
    }

    function slots(storage) {
        const idx = readIndex(storage);
        let rebuilt = !idx;
        const out = K.SLOTS.map(function (slot) {
            const raw = storage.get(slotKey(slot));
            if (typeof raw !== 'string') {
                if (idx && idx.slots[slot]) rebuilt = true;
                return { slot: slot, exists: false };
            }
            const hit = idx && idx.slots[slot];
            if (isObj(hit) && hit.exists === true && hit.bytes === raw.length) return hit;
            rebuilt = true;
            // a slot that holds text but no readable summary is broken, not empty: it must never be overwritten unasked
            return summaryOf(slot, raw) || { slot: slot, exists: true, broken: true, bytes: raw.length, savedAt: null };
        });
        if (rebuilt) writeIndex(storage, out);
        return out;
    }

    function write(storage, slot, world, opts) {
        const none = function (reason) { return { ok: false, reason: reason, bytes: 0 }; };
        if (!validSlot(slot)) return none('slot');
        if (world.settings.difficulty === 'hard' && slot !== 'auto') return none('ironman');
        if (world.loc.dock === null) return none('in_flight');
        const text = exportWorld(world, opts);
        try {
            if (storage.set(slotKey(slot), text) === false) return none('quota');
        } catch (e) {
            return none('quota');
        }
        const current = slots(storage).map(function (s) { return s.slot === slot ? summaryOf(slot, text) || s : s; });
        writeIndex(storage, current);
        return { ok: true, reason: null, bytes: text.length };
    }

    function read(storage, slot) {
        if (!validSlot(slot)) return { ok: false, reason: 'slot', world: null };
        const raw = storage.get(slotKey(slot));
        if (typeof raw !== 'string') return { ok: false, reason: 'empty', world: null };
        const res = importWorld(raw);
        if (res.ok) return { ok: true, reason: null, world: res.world };
        try {
            if (storage.get(bakKey(slot)) === null || storage.get(bakKey(slot)) === undefined) storage.set(bakKey(slot), raw);
        } catch (e) { /* a full storage must not hide the real reason */ }
        return { ok: false, reason: res.reason, world: null };
    }

    function remove(storage, slot) {
        if (!validSlot(slot)) return false;
        storage.remove(slotKey(slot));
        const idx = readIndex(storage);
        if (idx && idx.slots[slot]) {
            delete idx.slots[slot];
            try { storage.set(K.INDEX_KEY, JSON.stringify(idx)); } catch (e) { /* rebuilt on the next read */ }
        }
        return true;
    }

    ST.save = Object.assign(ST.save || {}, {
        K: K,
        MIGRATIONS: MIGRATIONS,
        export: exportWorld,
        import: importWorld,
        slots: slots,
        write: write,
        read: read,
        remove: remove
    });
})(typeof window !== 'undefined' ? window : globalThis);

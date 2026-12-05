/* AuraSaga save: localStorage store with memory fallback: slots, settings, progress and backups of damaged data. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PREFIX = 'aurago.desktop.aura-saga.';
    const SLOTS = Object.freeze(['auto', '1', '2', '3']);
    const SETTINGS_MAX = 4096;
    const PROGRESS_MAX = 65536;
    const BAK_MAX = 400000;
    const MAX_STORIES = 16;
    const MAX_ENDINGS = 16;
    const DELAY_MS = 1500;
    const JOIN_MS = 1000;
    const RETRY_MS = 30000;
    const SETTINGS_DEBOUNCE_MS = 300;

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function key(name) {
        return typeof name === 'string' ? PREFIX + name : '';
    }

    function slotKey(story, slot) {
        if (!SG.util.isId(story) || SLOTS.indexOf(slot) === -1) return '';
        return key('save.' + story + '.' + slot + '.v1');
    }

    // ---- store ---------------------------------------------------------------------------

    function isQuota(err) {
        if (!err) return false;
        return err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014;
    }

    function memoryStore() {
        const map = new Map();
        return {
            available: false,
            get: function (k) { return map.has(k) ? map.get(k) : null; },
            set: function (k, v) { map.set(k, String(v)); return 'ok'; },
            remove: function (k) { map.delete(k); }
        };
    }

    function browserStore(ls) {
        return {
            available: true,
            get: function (k) {
                try {
                    const v = ls.getItem(k);
                    return typeof v === 'string' ? v : null;
                } catch (err) {
                    return null;
                }
            },
            set: function (k, v) {
                try {
                    ls.setItem(k, String(v));
                    return 'ok';
                } catch (err) {
                    return isQuota(err) ? 'quota' : 'off';
                }
            },
            remove: function (k) {
                try {
                    ls.removeItem(k);
                } catch (err) { /* nothing to remove */ }
            }
        };
    }

    // A write and remove of probe.v1 decides. A full store still counts as available: writes then report 'quota'.
    function open() {
        let ls = null;
        try {
            ls = root.localStorage;
            if (!ls) return memoryStore();
            const probe = key('probe.v1');
            try {
                ls.setItem(probe, '1');
            } catch (err) {
                if (!isQuota(err)) return memoryStore();
            }
            ls.removeItem(probe);
        } catch (err) {
            return isQuota(err) && ls ? browserStore(ls) : memoryStore();
        }
        return browserStore(ls);
    }

    function readJson(store, name, max) {
        const raw = store.get(key(name));
        if (typeof raw !== 'string' || raw.length > max) return null;
        try {
            return JSON.parse(raw);
        } catch (err) {
            return null;
        }
    }

    function writeJson(store, name, value, max) {
        let text;
        try {
            text = JSON.stringify(value);
        } catch (err) {
            return 'off';
        }
        if (typeof text !== 'string' || text.length > max) return 'size';
        return store.set(key(name), text);
    }

    // ---- settings and progress -----------------------------------------------------------

    function readSettings(store) {
        return SG.prefs.cleanSettings(readJson(store, 'settings.v1', SETTINGS_MAX));
    }

    // Copies the own keys of `patch` onto `into`; a later patch wins.
    function assignPatch(into, patch) {
        if (SG.util.isObj(patch)) {
            Object.keys(patch).forEach(function (k) {
                if (k !== '__proto__') into[k] = patch[k];
            });
        }
        return into;
    }

    // Reads the stored settings again, applies only the keys of `patch` and writes. `settings` is the merged value.
    function writeSettings(store, patch) {
        const merged = SG.prefs.cleanSettings(assignPatch(Object.assign({}, readSettings(store)), patch));
        const status = writeJson(store, 'settings.v1', merged, SETTINGS_MAX);
        return status === 'ok' ? { ok: true, settings: merged } : { ok: false, reason: status, settings: merged };
    }

    // Debounced writer for the settings page: set(patch) joins the patches of a 300 ms window (later keys win)
    // and writes them through writeSettings. flush() writes at once and returns the result, or null when nothing is pending.
    function settingsWriter(store, opts) {
        const onResult = opts && typeof opts.onResult === 'function' ? opts.onResult : null;
        let latest = null;
        let cancel = null;
        const flush = function () {
            if (cancel) cancel();
            cancel = null;
            if (latest === null) return null;
            const patch = latest;
            latest = null;
            const res = writeSettings(store, patch);
            if (onResult) onResult(res);
            return res;
        };
        return {
            set: function (patch) {
                latest = assignPatch(latest || {}, patch);
                if (cancel) cancel();
                cancel = SG.kit.clock.after(SETTINGS_DEBOUNCE_MS, function () {
                    cancel = null;
                    flush();
                });
            },
            flush: flush,
            pending: function () { return latest !== null; }
        };
    }

    function readProgress(store) {
        return SG.prefs.cleanProgress(readJson(store, 'progress.v1', PROGRESS_MAX));
    }

    // Endings as a union, runs as the larger number, last as the later time.
    function mergeProgress(a, b) {
        const out = { v: 1, stories: {} };
        [a, b].forEach(function (p) {
            Object.keys(p.stories).forEach(function (id) {
                const rec = p.stories[id];
                if (!hasOwn(out.stories, id)) {
                    if (Object.keys(out.stories).length >= MAX_STORIES) return;
                    out.stories[id] = { endings: [], last: null, runs: 0 };
                }
                const dst = out.stories[id];
                rec.endings.forEach(function (e) {
                    if (dst.endings.indexOf(e) < 0 && dst.endings.length < MAX_ENDINGS) dst.endings.push(e);
                });
                dst.runs = Math.max(dst.runs, rec.runs);
                if (rec.last !== null && (dst.last === null || rec.last > dst.last)) dst.last = rec.last;
            });
        });
        return SG.prefs.cleanProgress(out);
    }

    // Reads the stored progress again, merges and writes. `progress` in the result is the merged value.
    function writeProgress(store, progress) {
        const merged = mergeProgress(readProgress(store), SG.prefs.cleanProgress(progress));
        const status = writeJson(store, 'progress.v1', merged, PROGRESS_MAX);
        return status === 'ok' ? { ok: true, progress: merged } : { ok: false, reason: status, progress: merged };
    }

    // ---- slots ---------------------------------------------------------------------------

    // Keeps the raw text of a damaged slot once, and only while it is small enough.
    function keepBackup(store, k, raw) {
        const bak = k + '.bak';
        if (typeof raw !== 'string' || raw.length > BAK_MAX || store.get(bak) !== null) return;
        store.set(bak, raw);
    }

    function damaged(slot) {
        return { slot: slot, status: 'damaged', title: '', at: null };
    }

    // The one check of a stored slot, shared by read and list: decode, then unwrap. A slot that fails keeps its raw text as .bak.
    // Without a pack (the shelf has none) unwrap runs on a stub that only knows the story id; its failures come before
    // the state is normalised, so a throw there means every check passed.
    function verify(store, k, raw, pack, storyId) {
        const env = SG.saveCore.decode(raw);
        let res = { ok: false, error: 'damaged' };
        if (env !== null) {
            try {
                res = SG.saveCore.unwrap(pack || { id: storyId }, env);
            } catch (err) {
                if (pack) throw err;
                res = { ok: true, state: null, log: [] };
            }
        }
        if (!res.ok) keepBackup(store, k, raw);
        return { res: res, env: env };
    }

    function infoOf(store, storyId, slot, pack) {
        const k = slotKey(storyId, slot);
        const raw = k ? store.get(k) : null;
        if (raw === null) return { slot: slot, status: 'empty', title: '', at: null };
        const v = verify(store, k, raw, pack, storyId);
        if (!v.res.ok) return damaged(slot);
        const env = v.env;
        return {
            slot: slot,
            status: 'ok',
            title: typeof env.title === 'string' ? SG.util.plainLine(env.title, 200) : '',
            at: typeof env.at === 'number' && Number.isFinite(env.at) ? env.at : null
        };
    }

    // `pack` is optional: with it the check is exactly the one of read, without it the story id decides.
    function list(store, storyId, pack) {
        return SLOTS.map(function (slot) { return infoOf(store, storyId, slot, pack); });
    }

    // meta = { at, title, log } with `log` as logCore.forSave returns it; or { entries, sticky, win } instead of `log`.
    function envelope(pack, state, meta) {
        const m = SG.util.isObj(meta) ? meta : {};
        const log = Array.isArray(m.log) ? m.log : SG.logCore.forSave(m.entries, m.sticky, m.win);
        const at = typeof m.at === 'number' && Number.isFinite(m.at) ? m.at : SG.kit.clock.now();
        return SG.saveCore.wrap(pack, state, { at: m.at === null ? null : at, title: m.title, log: log });
    }

    function write(store, pack, slot, state, meta) {
        const k = pack ? slotKey(pack.id, slot) : '';
        if (!k) return { ok: false, reason: 'slot' };
        const text = SG.saveCore.encode(envelope(pack, state, meta));
        if (text === null) return { ok: false, reason: 'size' };
        const status = store.set(k, text);
        if (status !== 'ok') return { ok: false, reason: status };
        store.remove(k + '.bak');
        return { ok: true, volatile: !store.available };
    }

    function fail(error) {
        return { ok: false, state: null, entries: [], sticky: SG.scene.emptySticky(), win: null, error: error };
    }

    function read(store, pack, slot) {
        const k = pack ? slotKey(pack.id, slot) : '';
        if (!k) return fail('slot');
        const raw = store.get(k);
        if (raw === null) return fail('empty');
        const res = verify(store, k, raw, pack, pack.id).res;
        if (!res.ok) return fail(res.error || 'format');
        const log = SG.logCore.clean(pack, res.log);
        return { ok: true, state: res.state, entries: log.entries, sticky: log.sticky, win: log.win, error: null };
    }

    function remove(store, storyId, slot) {
        const k = slotKey(storyId, slot);
        if (!k) return false;
        store.remove(k);
        store.remove(k + '.bak');
        return true;
    }

    function dev(store) {
        return store.get(key('dev.v1')) === '1';
    }

    // ---- autosave timing -----------------------------------------------------------------

    // request(job, kind): job() returns { pack, state, meta } at the moment of the write, so the freshest state is saved.
    //   'delayed' waits 1500 ms (restarted by the next delayed request); 'forced' waits for nothing but the join.
    //   Both are joined to one write per 1000 ms and wait 30 s after a failure. 'now' writes in the same call.
    // A write whose content (ignoring the time stamp) equals the last written one is skipped.
    function autosaver(store, hooks) {
        const onResult = hooks && typeof hooks.onResult === 'function' ? hooks.onResult : function () {};
        let cancel = null;
        let pending = null;
        let lastWriteAt = -Infinity;
        let failedAt = -Infinity;
        let lastSig = null;

        const commit = function (job) {
            const snap = job();
            if (!snap || !snap.pack) return null;
            const meta = SG.util.isObj(snap.meta) ? snap.meta : {};
            const sig = SG.saveCore.encode(envelope(snap.pack, snap.state, Object.assign({}, meta, { at: null })));
            if (sig !== null && sig === lastSig) return { ok: true, skipped: true };
            const res = write(store, snap.pack, 'auto', snap.state, meta);
            lastWriteAt = SG.kit.clock.now();
            if (res.ok) {
                lastSig = sig;
                failedAt = -Infinity;
            } else {
                failedAt = lastWriteAt;
            }
            onResult(res);
            return res;
        };

        const earliest = function () {
            return Math.max(lastWriteAt + JOIN_MS, failedAt + RETRY_MS);
        };

        const arm = function (due) {
            if (cancel) cancel();
            cancel = SG.kit.clock.after(Math.max(0, due - SG.kit.clock.now()), function () {
                cancel = null;
                const wait = earliest() - SG.kit.clock.now();
                if (wait > 1) {
                    arm(earliest());
                    return;
                }
                const job = pending.job;
                pending = null;
                commit(job);
            });
            pending.due = due;
        };

        const request = function (job, kind) {
            if (typeof job !== 'function') return null;
            if (kind === 'now') {
                if (cancel) cancel();
                cancel = null;
                pending = null;
                return commit(job);
            }
            const forced = kind === 'forced';
            const want = Math.max(SG.kit.clock.now() + (forced ? 0 : DELAY_MS), earliest());
            let due = want;
            let isForced = forced;
            if (pending && pending.forced) {
                due = Math.min(want, pending.due);
                isForced = true;
            }
            pending = { job: job, forced: isForced, due: due };
            arm(due);
            return null;
        };

        return {
            request: request,
            cancel: function () {
                if (cancel) cancel();
                cancel = null;
                pending = null;
            },
            pending: function () { return pending !== null; }
        };
    }

    SG.save = {
        SLOTS: SLOTS, key: key, slotKey: slotKey, open: open,
        readSettings: readSettings, writeSettings: writeSettings, settingsWriter: settingsWriter,
        readProgress: readProgress, writeProgress: writeProgress,
        list: list, write: write, read: read, remove: remove, dev: dev, autosaver: autosaver
    };
})(typeof window !== 'undefined' ? window : globalThis);

/* Local draft recovery of the Homepage Studio builder: unsaved work survives a reload (IndexedDB, never an error for the user). */
(function () {
    'use strict';
    const DB = 'aurago.homepage', STORE = 'drafts', FORMAT = 1;
    const DELAY = 1500, DAY = 864e5, MAX_AGE = 30 * DAY, MAX_RECORDS = 20, PRUNE_EVERY = 6e4;
    // Every editor instance writes its own record, key "site/page#owner". Owners of open windows are never offered
    // to another window and never pruned. Records of the first version have the bare key "site/page".
    const live = new Set();
    const ownerOf = key => { const i = String(key).indexOf('#'); return i < 0 ? '' : String(key).slice(i + 1).split(':')[0]; };
    const baseOf = key => { const i = String(key).indexOf('#'); return i < 0 ? String(key) : String(key).slice(0, i); };
    function token() {
        try { return crypto.randomUUID(); } catch (_) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
    }

    function create(ed) {
        const B = ed.B, st = ed.state, ctl = new AbortController();
        const owner = token(), ownKey = base => base + '#' + owner + ':' + slot;
        let slot = token();
        let timer = 0, pending = '', opening = null, held = null, lastPrune = 0;
        live.add(owner);

        // ---- storage: every failure ends in null ---------------------------------------------------
        // Expired records go, then the oldest beyond the limit; records of open windows stay.
        function prune(db) {
            return new Promise(resolve => {
                try {
                    const tx = db.transaction(STORE, 'readwrite');
                    tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
                    sweep(tx.objectStore(STORE));
                } catch (_) { resolve(); } // private mode or a broken store: drafts are optional
            });
        }
        function sweep(store) {
            const request = store.openCursor(), kept = [];
            request.onsuccess = () => {
                const cursor = request.result;
                if (cursor) {
                    const time = cursor.value && cursor.value.time, mine = live.has(ownerOf(cursor.key));
                    if (!mine && (!Number.isFinite(time) || Date.now() - time > MAX_AGE)) cursor.delete();
                    else kept.push({ key: cursor.key, time: Number.isFinite(time) ? time : 0, mine });
                    cursor.continue();
                    return;
                }
                const old = kept.filter(r => !r.mine).sort((x, y) => x.time - y.time);
                for (let extra = kept.length - MAX_RECORDS; extra > 0 && old.length; extra--) store.delete(old.shift().key);
            };
        }
        function open() {
            if (!opening) {
                opening = new Promise(resolve => {
                    try {
                        const request = indexedDB.open(DB, 1);
                        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
                        request.onsuccess = () => {
                            const db = request.result;
                            db.onversionchange = () => { db.close(); opening = null; };
                            prune(db).then(() => resolve(db));
                        };
                        request.onerror = request.onblocked = () => resolve(null);
                    } catch (_) { resolve(null); }
                });
            }
            return opening;
        }
        // fn(store, set): `set` hands a result out once the transaction has completed.
        async function use(mode, fn) {
            const db = await open();
            if (!db) return null;
            return new Promise(resolve => {
                try {
                    const tx = db.transaction(STORE, mode);
                    let result = null;
                    fn(tx.objectStore(STORE), value => { result = value; });
                    tx.oncomplete = () => resolve(result);
                    tx.onerror = tx.onabort = () => resolve(null);
                } catch (_) { resolve(null); }
            });
        }

        // ---- which page is open --------------------------------------------------------------------
        const keyOf = (siteId, page) => siteId + '/' + page;
        // The toolbar may already show the next site during a switch.
        function current() {
            const { siteId, page } = ed.documentInfo();
            return keyOf(siteId, page);
        }
        function begin() {
            flush();
            dismiss();
            slot = token();
        }

        // ---- writing -------------------------------------------------------------------------------
        function flush(source) {
            clearTimeout(timer);
            timer = 0;
            const base = pending;
            pending = '';
            if (!base || base !== current() || !st.page || !st.page.blocks.length) return;
            // A page that does not serialize never replaces the last good record.
            try { B.serialize(st.page); } catch (_) { return; }
            const key = ownKey(base);
            const record = { page: B.clone(st.page), version: FORMAT, baseVersion: ed.documentInfo().version, time: Date.now() };
            use('readwrite', store => {
                // Adopt only after the editor accepted the offer. A failed write rolls back both operations.
                store.put(record, key);
                if (source?.key && source.key !== key) removeIfUnchanged(store, source);
            }).then(() => {
                if (Date.now() - lastPrune > PRUNE_EVERY) { lastPrune = Date.now(); open().then(db => db && prune(db)); }
            });
        }
        function schedule() {
            const base = current();
            if (!base || !st.page || !st.page.blocks.length) return;
            pending = base;
            clearTimeout(timer);
            timer = setTimeout(flush, DELAY);
        }
        function removeIfUnchanged(store, row) {
            const request = store.get(row.key);
            request.onsuccess = () => {
                if (request.result?.time === row.time) store.delete(row.key);
            };
        }
        // A save only clears the document that was actually saved.
        function clear(siteId, page) {
            const base = keyOf(siteId, page), key = ownKey(base);
            if (pending === base) { pending = ''; clearTimeout(timer); timer = 0; }
            dismiss();
            return use('readwrite', store => { store.delete(key); });
        }

        // ---- reading -------------------------------------------------------------------------------
        // Stored data is untrusted: only a page that survives the strict serialize/parse round trip is accepted.
        function usable(record) {
            try {
                if (!record || typeof record !== 'object' || record.version !== FORMAT || !Number.isFinite(record.time)) return null;
                const age = Date.now() - record.time;
                if (age > MAX_AGE || age < -DAY) return null;
                return B.parse(B.serialize(record.page));
            } catch (_) { return null; }
        }
        async function records(matches) {
            const rows = await use('readonly', (store, set) => {
                const found = [], request = store.openCursor();
                request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor) { set(found); return; }
                    const other = ownerOf(cursor.key);
                    if ((other === owner || !live.has(other)) && matches(baseOf(cursor.key))) {
                        const page = usable(cursor.value);
                        if (page) found.push({ key: cursor.key, page, time: cursor.value.time, baseVersion: cursor.value.baseVersion });
                    }
                    cursor.continue();
                };
            });
            return (rows || []).sort((a, b) => b.time - a.time);
        }
        async function list(siteId, pages) {
            const prefix = siteId + '/', result = new Map();
            const rows = await records(base => base.startsWith(prefix) && !pages.includes(base.slice(prefix.length)));
            for (const row of rows) {
                const name = baseOf(row.key).slice(prefix.length);
                if (B.filename.test(name) && !result.has(name)) result.set(name, row);
            }
            return result;
        }
        async function offer(siteId, page, loaded, version) {
            const base = keyOf(siteId, page), stamp = ed.revision();
            const rows = await records(key => key === base);
            const pick = rows.find(row => !B.equal(row.page, loaded));
            if (!pick || ctl.signal.aborted || stamp !== ed.revision() || ed.lock) return null;
            dismiss();
            return new Promise(resolve => {
                const copy = !!siteId && (!pick.baseVersion || pick.baseVersion !== version);
                held = { ...pick, stamp, copy, resolve, vars: { time: when(pick.time) } };
                show();
            });
        }

        // "today 14:05", "yesterday 9:30" or a full date, in the UI language.
        function when(time) {
            const at = new Date(time), lang = ed.lang || undefined;
            const clock = new Intl.DateTimeFormat(lang, { timeStyle: 'short' }).format(at);
            const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
            const days = Math.round((midnight(at) - midnight(new Date())) / DAY);
            if (days === 0 || days === -1) return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day') + ' ' + clock;
            return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(at);
        }
        // The offer stays in the message bar until the user decides; the builder asks for it again after other messages.
        const holding = () => !!held;
        function show() {
            if (!held) return;
            try {
                const bar = ed.q('.hpb-message');
                if (!bar.hidden && !bar.classList.contains('is-error') && bar.querySelector('[data-draft]')) return;
                const offer = held;
                ed.message(offer.copy ? 'draftConflict' : 'draftFound', false, offer.vars);
                bar.dataset.sticky = '1';
                bar.append(' ', ...[[offer.copy ? 'restoreCopy' : 'restoreDraft', true], ['discardDraft', false]].map(([text, restore]) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.dataset.draft = restore ? 'restore' : 'discard';
                    button.textContent = ed.label(text);
                    button.addEventListener('click', () => decide(offer, restore));
                    return button;
                }));
            } catch (_) { /* the shell is gone */ }
        }
        function decide(offer, restore) {
            if (held !== offer || ed.busy) return;
            if (ctl.signal.aborted || ed.lock || offer.stamp !== ed.revision()) { dismiss(); return; }
            held = null;
            ed.message('');
            if (!restore) use('readwrite', store => removeIfUnchanged(store, offer));
            offer.resolve(restore ? offer : null);
        }
        // Another page or the end of the session: the offer ends, the stored draft stays.
        function dismiss() {
            const current = held;
            if (!current) return;
            held = null;
            try { if (ed.q('.hpb-message').querySelector('[data-draft]')) ed.message(''); } catch (_) { /* the shell is gone */ }
            current.resolve(null);
        }

        // ---- lifecycle -----------------------------------------------------------------------------
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); }, { signal: ctl.signal });
        window.addEventListener('pagehide', flush, { signal: ctl.signal });
        function dispose() {
            if (ctl.signal.aborted) return;
            flush();
            dismiss();
            live.delete(owner);
            ctl.abort();
            opening?.then(db => db && db.close());
        }
        ed.signal?.addEventListener('abort', dispose, { once: true });
        return { begin, flush, list, schedule, clear, offer, holding, show, dismiss, dispose };
    }
    window.HomepageStudioDrafts = { create };
})();

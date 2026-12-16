/* Local draft recovery of the Homepage Studio builder: unsaved work survives a reload (IndexedDB, never an error for the user). */
(function () {
    'use strict';
    const DB = 'aurago.homepage', STORE = 'drafts', FORMAT = 1;
    const DELAY = 1500, DAY = 864e5, MAX_AGE = 30 * DAY, MAX_RECORDS = 20, PRUNE_EVERY = 6e4;
    // Every editor instance writes its own record, key "site/page#owner". Owners of open windows are never offered
    // to another window and never pruned. Records of the first version have the bare key "site/page".
    const live = new Set();
    const ownerOf = key => { const i = String(key).indexOf('#'); return i < 0 ? '' : String(key).slice(i + 1); };
    const baseOf = key => { const i = String(key).indexOf('#'); return i < 0 ? String(key) : String(key).slice(0, i); };
    function token() {
        try { return crypto.randomUUID(); } catch (_) { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
    }

    function create(ed) {
        const B = ed.B, st = ed.state, ctl = new AbortController();
        const owner = token(), ownKey = base => base + '#' + owner;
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
        // The site is the one in the toolbar; a brand-new website is site 0.
        function current() {
            try {
                const raw = ed.q('[data-sites]').value, site = Number(raw), page = String(ed.revision()).split('/')[0];
                return raw !== '' && Number.isInteger(site) && page ? keyOf(site, page) : '';
            } catch (_) { return ''; }
        }

        // ---- writing -------------------------------------------------------------------------------
        function flush() {
            clearTimeout(timer);
            timer = 0;
            const base = pending;
            pending = '';
            if (!base || base !== current() || !st.page || !st.page.blocks.length) return;
            // A page that does not serialize never replaces the last good record.
            try { B.serialize(st.page); } catch (_) { return; }
            const record = { page: st.page, version: FORMAT, time: Date.now() };
            use('readwrite', store => { store.put(record, ownKey(base)); }).then(() => {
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
        // Removes this window's record and the record it is offering; records of other windows stay.
        function clear(siteId, page) {
            const base = keyOf(siteId, page), keys = [ownKey(base)];
            if (pending === base) { pending = ''; clearTimeout(timer); timer = 0; }
            if (held && baseOf(held.key) === base) { keys.push(held.key); dismiss(); }
            return use('readwrite', store => { keys.forEach(k => store.delete(k)); });
        }

        // ---- reading -------------------------------------------------------------------------------
        // Stored data is untrusted: only a page that survives the strict serialize/parse round trip is accepted.
        // Returns { page } for a usable draft, { same: true } when it equals the loaded page, otherwise null.
        function usable(record, loaded) {
            try {
                if (!record || typeof record !== 'object' || record.version !== FORMAT || !Number.isFinite(record.time)) return null;
                const age = Date.now() - record.time;
                if (age > MAX_AGE || age < -DAY) return null;
                const page = B.parse(B.serialize(record.page));
                return B.equal(page, loaded) ? { same: true } : { page };
            } catch (_) { return null; }
        }
        // Resolves to the draft the user chose to restore, otherwise to null. Records that cannot be read stay until they expire.
        async function offer(siteId, page, loaded) {
            const base = keyOf(siteId, page), stamp = ed.revision();
            const rows = await use('readonly', (store, set) => {
                const found = [], request = store.openCursor();
                request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor) { set(found); return; }
                    if (baseOf(cursor.key) === base && !live.has(ownerOf(cursor.key))) found.push({ key: cursor.key, value: cursor.value });
                    cursor.continue();
                };
            });
            if (!rows) return null;
            const time = r => r.value && Number.isFinite(r.value.time) ? r.value.time : 0;
            const same = [];
            let pick = null;
            for (const row of rows.sort((a, b) => time(b) - time(a))) {
                const result = usable(row.value, loaded);
                if (result && result.same) same.push(row.key);
                else if (result && !pick) pick = { key: row.key, draft: result.page, time: time(row) };
            }
            if (same.length) await use('readwrite', store => { same.forEach(k => store.delete(k)); });
            if (!pick || ctl.signal.aborted || stamp !== ed.revision()) return null;
            dismiss();
            return new Promise(resolve => {
                held = { key: pick.key, base, draft: pick.draft, resolve, vars: { time: when(pick.time) } };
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
                ed.message('draftFound', false, held.vars);
                bar.dataset.sticky = '1';
                bar.append(' ', ...[['restoreDraft', true], ['discardDraft', false]].map(([text, restore]) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.dataset.draft = restore ? 'restore' : 'discard';
                    button.textContent = ed.label(text);
                    button.addEventListener('click', () => decide(restore));
                    return button;
                }));
            } catch (_) { /* the shell is gone */ }
        }
        // Restore moves the record into this window's own slot; discard deletes only the offered record.
        function decide(restore) {
            const current = held;
            if (!current) return;
            held = null;
            ed.message('');
            use('readwrite', store => {
                if (restore) store.put({ page: current.draft, version: FORMAT, time: Date.now() }, ownKey(current.base));
                if (!restore || current.key !== ownKey(current.base)) store.delete(current.key);
            });
            current.resolve(restore ? current.draft : null);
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
        return { schedule, clear, offer, holding, show, dismiss, dispose };
    }
    window.HomepageStudioDrafts = { create };
})();

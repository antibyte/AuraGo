/* Local draft recovery of the Homepage Studio builder: unsaved work survives a reload (IndexedDB, never an error for the user). */
(function () {
    'use strict';
    const DB = 'aurago.homepage', STORE = 'drafts', FORMAT = 1;
    const DELAY = 1500, DAY = 864e5, MAX_AGE = 30 * DAY;

    function create(ed) {
        const B = ed.B, st = ed.state, ctl = new AbortController();
        let timer = 0, pending = '', opening = null, held = null;

        // ---- storage: every failure ends in null ---------------------------------------------------
        function prune(db) {
            try {
                const request = db.transaction(STORE, 'readwrite').objectStore(STORE).openCursor();
                request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor) return;
                    const time = cursor.value && cursor.value.time;
                    if (!Number.isFinite(time) || Date.now() - time > MAX_AGE) cursor.delete();
                    cursor.continue();
                };
            } catch (_) { /* private mode or a broken store: drafts are optional */ }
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
                            prune(db);
                            resolve(db);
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
            const key = pending;
            pending = '';
            if (!key || key !== current() || !st.page || !st.page.blocks.length || (held && held.key === key)) return;
            const record = { page: st.page, version: FORMAT, time: Date.now() };
            use('readwrite', store => { store.put(record, key); });
        }
        function schedule() {
            const key = current();
            if (!key || !st.page || !st.page.blocks.length) return;
            pending = key;
            clearTimeout(timer);
            timer = setTimeout(flush, DELAY);
        }
        function clear(siteId, page) {
            const key = keyOf(siteId, page);
            if (pending === key) { pending = ''; clearTimeout(timer); timer = 0; }
            if (held && held.key === key) dismiss();
            return use('readwrite', store => { store.delete(key); });
        }

        // ---- reading -------------------------------------------------------------------------------
        // Stored data is untrusted: only a page that survives the strict serialize/parse round trip is accepted.
        function usable(record, loaded) {
            try {
                if (!record || typeof record !== 'object' || record.version !== FORMAT || !Number.isFinite(record.time)) return null;
                const age = Date.now() - record.time;
                if (age > MAX_AGE || age < -DAY) return null;
                const page = B.parse(B.serialize(record.page));
                return B.equal(page, loaded) ? null : page;
            } catch (_) { return null; }
        }
        // Resolves to the draft the user chose to restore, otherwise to null.
        async function offer(siteId, page, loaded) {
            const key = keyOf(siteId, page), stamp = ed.revision();
            const record = await use('readonly', (store, set) => {
                const request = store.get(key);
                request.onsuccess = () => set(request.result);
            });
            if (record == null) return null;
            const draft = usable(record, loaded);
            if (!draft) { await use('readwrite', store => { store.delete(key); }); return null; }
            if (ctl.signal.aborted || stamp !== ed.revision()) return null;
            dismiss();
            return new Promise(resolve => {
                held = { key, draft, resolve, vars: { time: when(record.time) } };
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
        function decide(restore) {
            const current = held;
            if (!current) return;
            held = null;
            ed.message('');
            if (!restore) use('readwrite', store => { store.delete(current.key); });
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
            ctl.abort();
            opening?.then(db => db && db.close());
        }
        ed.signal?.addEventListener('abort', dispose, { once: true });
        return { schedule, clear, offer, holding, show, dismiss, dispose };
    }
    window.HomepageStudioDrafts = { create };
})();

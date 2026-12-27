    // Where the drafts lie, see drafts.js: in the IndexedDB of this browser, locked (sealing.js). What somebody can read there
    // without the key: that there is a draft, its size, its time and the number of its workspace. Not the text, and not its file.
    //
    //   putDraft(draft, text)     keeps it. Until the database has it, the page does (draftStore.unconfirmed): while there is no
    //                             key, no storage or no room, it stays there and comes back as long as the page lives
    //   listDrafts()              all of them, from both places. draftStore.closed: those that this key does not open
    //   readDraftText(draft)      its text, or null
    //   removeDraft({ key, id })  deletes it, unless somebody has written over it since
    //   draftTrouble()            '', or why nothing is kept: one of sealTrouble(), 'unavailable' or 'full'
    //
    // A browser with much to do loses a transaction whose page goes a few milliseconds after it was sent. What the database has
    // not confirmed when the page is left therefore also goes into localStorage, which the browser writes in any case.
    // listDrafts() brings it into the database, so whoever looks for drafts finds it there.
    //
    // A draft is two records under one name: { key: name, sealed, keyId, workspace, id, at, size, iv, data } with everything
    // about it, and the text. A record without "sealed" is readable, from an older build. It is locked at the first start.

    const DRAFTS = window.CodeStudioDraftsModel;
    const DRAFTS_NAME = 'aurago.codeStudio.drafts';
    const DRAFTS_RETRY_MS = 60000;
    const DRAFTS_LEFT_KEY = 'aurago.codeStudio.draftsLeft.';

    // trouble: '', 'unavailable' or 'full'. opened: what is in the records, by the id of the draft.
    const draftStore = {
        db: null, opening: null, failedAt: 0, trouble: '', page: '', channel: null, questions: new Map(), load: '', trimmedAt: 0, unconfirmed: new Map(), left: false, opened: new Map(), closed: []
    };

    function draftTrouble() {
        const locked = sealTrouble();
        return locked && (locked !== 'waiting' || sealing.tries) ? locked : draftStore.trouble;
    }

    function setDraftTrouble(trouble) {
        if (draftStore.trouble === trouble) return;
        draftStore.trouble = trouble;
        emitToAll('drafts', {});
    }

    /* ---- The database ---- */

    function openDraftStore() {
        if (draftStore.db) return Promise.resolve(draftStore.db);
        if (draftStore.opening) return draftStore.opening;
        if (draftStore.failedAt && Date.now() - draftStore.failedAt < DRAFTS_RETRY_MS) return Promise.resolve(null);
        listenToDraftPages();
        draftStore.opening = new Promise(resolve => {
            const request = indexedDB.open(DRAFTS_NAME, 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore('drafts', { keyPath: 'key' });
                request.result.createObjectStore('texts');
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = event => {
                event.preventDefault();
                resolve(null);
            };
        }).catch(() => null).then(db => {
            draftStore.opening = null;
            draftStore.failedAt = db ? 0 : Date.now();
            setDraftTrouble(db ? '' : 'unavailable');
            if (!db) return null;
            draftStore.db = db;
            const forget = () => { if (draftStore.db === db) draftStore.db = null; };
            db.onclose = forget; // Somebody cleared the data of the browser.
            db.onversionchange = () => { db.close(); forget(); };
            return db;
        });
        return draftStore.opening;
    }

    // One transaction. work(drafts, texts) may return a request, whose result is the answer; null without a storage.
    async function inDraftStore(mode, work) {
        const db = draftStore.db || await openDraftStore();
        if (!db) return null;
        let transaction;
        try {
            transaction = db.transaction(['drafts', 'texts'], mode);
        } catch (_) {
            if (draftStore.db === db) draftStore.db = null; // It was closed; the next one opens it again.
            return null;
        }
        return new Promise((resolve, reject) => {
            let request;
            try {
                request = work(transaction.objectStore('drafts'), transaction.objectStore('texts'), transaction);
            } catch (err) {
                transaction.abort();
                reject(err);
                return;
            }
            transaction.oncomplete = () => resolve(request ? request.result : undefined);
            transaction.onabort = event => {
                event.preventDefault();
                reject(transaction.error || new Error('drafts'));
            };
            // Let request errors abort both writes. A successful metadata write alone is not a backup.
            transaction.onerror = event => event.stopPropagation();
        });
    }

    /* ---- Locked records ---- */

    function draftName(key) { return sealName(['draft', key]); }

    function aboutDraft(part, { key, workspace, id }) { return [part, key, workspace, id]; }

    async function lockDraft(draft, text) {
        const { workspace, id, at, size } = draft;
        const record = { key: await draftName(draft.key), sealed: 1, keyId: sealing.key.id, workspace, id, at, size };
        const [about, content] = await Promise.all([sealText(aboutDraft('draft', record), JSON.stringify(draft)), sealText(aboutDraft('text', record), text)]);
        return { record: { ...record, ...about }, content };
    }

    async function unlockDraft(record) {
        const { opened } = draftStore;
        if (!sealing.key || record.keyId !== sealing.key.id) return null;
        if (!opened.has(record.id)) {
            const text = await unsealText(aboutDraft('draft', record), record);
            const draft = text && DRAFTS.parseLeft(JSON.stringify([{ draft: JSON.parse(text), text: '' }]))[0];
            if (!draft) return null;
            opened.set(record.id, draft.draft);
        }
        return opened.get(record.id);
    }

    // Sends the locked draft to the database. older: only when nothing newer is there, instead of the readable one.
    function writeRecord({ record, content }, { older = null } = {}) {
        return inDraftStore('readwrite', (drafts, texts, transaction) => {
            const put = () => {
                drafts.put(record);
                texts.put(content, record.key);
            };
            if (!older) {
                put();
                if (transaction.commit) transaction.commit();
                return;
            }
            drafts.get(record.key).onsuccess = event => {
                const known = event.target.result;
                if (!known || known.at < record.at) put();
                drafts.delete(older.key);
                texts.delete(older.key);
            };
        });
    }

    /* ---- Writing ---- */

    async function putDraft(draft, text, before) {
        const previous = before && draftStore.unconfirmed.get(before.key);
        const retire = previous && previous.draft.id === before.id ? [...previous.retire] : [];
        if (before && before.key !== draft.key) retire.push(before);
        draftStore.unconfirmed.set(draft.key, { draft, text, retire });
        keepRoomToLeave();
        if (sealing.key) await storeDraft(draftStore.unconfirmed.get(draft.key));
        else sealAsked().then(() => emitToAll('drafts', {}));
    }

    // When the storage is full, this text gets no copy. An older one that nobody has seen again yet is worth as much.
    async function storeDraft(item) {
        const { unconfirmed } = draftStore;
        const { draft, text } = item;
        const current = () => unconfirmed.get(draft.key) === item;
        const before = draftStore.trouble;
        try {
            const locked = await lockDraft(draft, text);
            if (!current() || await writeRecord(locked) === null) return;
        } catch (_) {
            if (current()) setDraftTrouble('full');
            return;
        }
        if (!current()) return;
        unconfirmed.delete(draft.key);
        if (item.retire.length) {
            const shown = await shownDrafts(item.retire.map(old => old.key));
            for (const old of item.retire) if (!shown.has(old.key)) await removeDraft(old);
        }
        if (!unconfirmed.size) forgetLeftDrafts();
        setDraftTrouble('');
        if (before) storeWaitingDrafts();
        emitToAll('drafts', {});
        if (Date.now() - draftStore.trimmedAt > DRAFTS_RETRY_MS) trimDrafts();
    }

    function storeWaitingDrafts() { return Promise.all(Array.from(draftStore.unconfirmed.values(), storeDraft)); }

    /* ---- The page is being left ---- */

    // What may have to be locked in that moment: whatever waits for a pause or for the database.
    function keepRoomToLeave() {
        let size = 0;
        draftStore.unconfirmed.forEach(({ text }) => { size += text.length; });
        instances.forEach(instance => instance.openTabs.forEach(tab => { if (tab.draftSince && tab.text) size += tab.text.length; }));
        keepPad(2 * size + PAD_LEAST);
    }

    // The shortest texts first, so that a long one does not take the room of the others.
    function leaveDrafts() {
        const items = Array.from(draftStore.unconfirmed.values(), ({ draft, text }) => ({ draft, text })).sort((a, b) => a.text.length - b.text.length);
        while (items.length) {
            const note = sealNow(['left', draftPage()], JSON.stringify(items));
            try {
                if (note) {
                    localStorage.setItem(DRAFTS_LEFT_KEY + draftPage(), note);
                    draftStore.left = true;
                    return;
                }
            } catch (_) { /* full: perhaps there is room for less */ }
            if (!sealing.pad) return;
            items.pop();
        }
    }

    // The page stayed after all, and the database has everything.
    function forgetLeftDrafts() {
        if (!draftStore.left) return;
        draftStore.left = false;
        try { localStorage.removeItem(DRAFTS_LEFT_KEY + draftPage()); } catch (_) { /* no storage */ }
    }

    function leftDrafts() {
        try {
            return Object.keys(localStorage).filter(key => key.startsWith(DRAFTS_LEFT_KEY)).map(key => ({ key, value: localStorage.getItem(key) }));
        } catch (_) {
            return [];
        }
    }

    function forgetLeft({ key, value }) {
        try { if (localStorage.getItem(key) === value) localStorage.removeItem(key); } catch (_) { /* no storage */ }
    }

    // Returns those that cannot be opened: [{ left, at, size }].
    async function takeLeftDrafts() {
        const closed = [];
        for (const left of leftDrafts()) {
            const head = SEAL.noteHead(left.value);
            const text = !head ? left.value : sealing.key ? await unsealNote(['left', left.key.slice(DRAFTS_LEFT_KEY.length)], left.value) : null;
            if (text === null) {
                closed.push({ left, at: head.at, size: head.size });
                continue;
            }
            const done = await Promise.all(DRAFTS.parseLeft(text).map(({ draft, text: content }) => takeLeftDraft(draft, content))).then(answers => !answers.includes(null), () => false);
            if (done) forgetLeft(left);
        }
        return closed;
    }

    async function takeLeftDraft(draft, text) {
        if (sealing.key) return writeRecord(await lockDraft(draft, text), { older: draft });
        // Readable from an older build, and there is no key. It stays what it was.
        return inDraftStore('readwrite', (drafts, texts) => {
            drafts.get(draft.key).onsuccess = event => {
                const known = event.target.result;
                if (known && known.at >= draft.at) return;
                drafts.put(draft);
                texts.put(text, draft.key);
            };
        });
    }

    /* ---- Reading ---- */

    async function listDrafts() {
        await sealAsked();
        const left = await takeLeftDrafts();
        const records = await inDraftStore('readonly', drafts => drafts.getAll()).catch(() => null) || [];
        const found = new Map();
        const closed = [];
        for (const record of records) {
            const draft = record.sealed ? await unlockDraft(record) : record;
            if (draft) found.set(draft.key, draft);
            else closed.push(record);
        }
        draftStore.closed = [...closed, ...left];
        draftStore.unconfirmed.forEach(({ draft }, key) => { if (!found.has(key) || found.get(key).at <= draft.at) found.set(key, draft); });
        return Array.from(found.values());
    }

    async function readDraftText(draft) {
        const waiting = draftStore.unconfirmed.get(draft.key);
        if (waiting && waiting.draft.id === draft.id) return waiting.text;
        const read = name => inDraftStore('readonly', (_drafts, texts) => texts.get(name)).catch(() => null);
        if (sealing.key) {
            const key = await draftName(draft.key);
            const sealed = await read(key);
            const text = sealed ? await unsealText(aboutDraft('text', { key, workspace: draft.workspace, id: draft.id }), sealed) : null;
            if (text !== null) return text;
        }
        const text = await read(draft.key);
        return typeof text === 'string' ? text : null;
    }

    /* ---- Deleting ---- */

    // Whoever has unsaved text of the same file writes it again.
    async function removeDraft({ key, id }) {
        const { unconfirmed } = draftStore;
        const waiting = unconfirmed.get(key);
        let removed = !!waiting && waiting.draft.id === id;
        if (removed) unconfirmed.delete(key);
        const names = sealing.key ? [key, await draftName(key)] : [key];
        await inDraftStore('readwrite', (drafts, texts) => {
            names.forEach(name => {
                drafts.get(name).onsuccess = event => {
                    const record = event.target.result;
                    if (!record || record.id !== id) return;
                    removed = true;
                    drafts.delete(name);
                    texts.delete(name);
                };
            });
        }).catch(() => {});
        if (!removed) return;
        draftStore.opened.delete(id);
        if (!unconfirmed.size) forgetLeftDrafts();
        rewriteDraft(key);
        if (draftStore.channel) draftStore.channel.postMessage({ gone: key });
        emitToAll('drafts', {});
    }

    // Too old or too much. What somebody still has on screen stays.
    async function trimDrafts() {
        draftStore.trimmedAt = Date.now();
        const all = await listDrafts();
        const { closed } = draftStore;
        const shown = await shownDrafts(all.map(draft => draft.key));
        const held = all.filter(draft => shown.has(draft.key)).reduce((sum, draft) => sum + draft.size, 0);
        const others = closed.map((record, index) => ({ id: record.id, key: record.key || `left ${index}`, at: record.at, size: record.size, left: record.left }));
        const going = new Set(DRAFTS.leaving([...all.filter(draft => !shown.has(draft.key)), ...others], Date.now(), held));
        if (!going.size) return;
        others.filter(record => record.left && going.has(record.key)).forEach(record => forgetLeft(record.left));
        await Promise.all([...all, ...others].filter(record => !record.left && going.has(record.key)).map(removeDraft));
    }

    // For the settings, also those that nobody can open. Text in open tabs stays there and gets a new copy with the next change.
    async function deleteAllDrafts() {
        draftStore.unconfirmed.clear();
        draftStore.opened.clear();
        leftDrafts().forEach(forgetLeft);
        await inDraftStore('readwrite', (drafts, texts) => { drafts.clear(); texts.clear(); }).catch(() => {});
        forgetWrittenDrafts();
        if (draftStore.channel) draftStore.channel.postMessage({ cleared: true });
    }

    /* ---- The key is there ---- */

    // Readable drafts of an older build. One transaction for each, so a page that ends meanwhile leaves it once and whole.
    async function lockOldDrafts() {
        const old = (await inDraftStore('readonly', drafts => drafts.getAll()).catch(() => null) || []).filter(record => !record.sealed);
        for (const draft of old) {
            const text = await inDraftStore('readonly', (_drafts, texts) => texts.get(draft.key)).catch(() => null);
            if (typeof text !== 'string' || typeof draft.path !== 'string') continue;
            await writeRecord(await lockDraft(draft, text), { older: draft }).catch(() => {});
        }
    }

    // Windows that have started without it look again.
    onSealKey(async () => {
        const late = sealing.tries > 0;
        await lockOldDrafts();
        await storeWaitingDrafts();
        if (!late) return;
        Array.from(instances.values()).filter(instance => instance.booted).forEach(instance => {
            lookForDrafts(instance);
            takeAuraDraft(instance);
        });
    });

    // Small things that this browser remembers and that name files, projects or commands: they lie in localStorage and
    // sessionStorage only as a locked note (sealing.js). Everybody reads and writes them without waiting, because the page has
    // them open in memory.
    //
    //   sealedValue(storage, name, { late })   one object under one name: get() and set(value). get() is null while it is not
    //                                          known. late(own, stored) joins what was set before the key came with what is stored
    //   sealedSessions(storage)                a storage for session-model.js that keeps the names of the files apart
    //   sealedValuesKnown()                    resolves when all of them are open, or cannot be opened
    //
    // Without a key they are known as long as the page is there, and what is locked stays as it is. What an older build has
    // stored readable is taken, and written locked instead.
    //
    // Two pages may write at the same time. Whoever writes over something it has not seen yet puts both together afterwards.

    const SESSION_NAMES = window.CodeStudioSessionNames;
    const SESSION_NAMES_KEY = 'aurago.codeStudio.workspaceSessions.names';
    const sealedValues = [];

    function storageOf(kind) {
        try { return kind === 'page' ? window.sessionStorage : window.localStorage; } catch (_) { return null; }
    }

    function sealedValue(kind, name, { late = (own, stored) => ({ ...stored, ...own }) } = {}) {
        const about = ['value', kind, name];
        const value = { kind, name, plain: null, raw: null, own: false, waits: false, get, set, load, write };

        function stored() {
            try { return storageOf(kind).getItem(name); } catch (_) { return null; }
        }

        function get() { return value.plain; }

        // false when the storage is full. Without a key there is nothing to be said: the settings do.
        function set(plain) {
            const before = value.plain;
            value.plain = plain;
            value.own = true;
            return write(before);
        }

        // before: what this page knew, when it has changed something since.
        function write(before) {
            const trouble = sealTrouble();
            value.waits = trouble === 'waiting';
            if (value.waits || (!trouble && !value.loaded)) return true;
            try {
                const there = stored();
                if (trouble) {
                    if (there && !SEAL.noteHead(there)) storageOf(kind).removeItem(name);
                    return true;
                }
                const text = JSON.stringify(value.plain);
                const note = sealNow(about, text);
                if (!note && 3 * text.length > PAD_MOST) return false;
                value.waits = !note;
                if (!note) {
                    keepPad().then(() => { if (value.waits && sealing.pad) write(before); });
                    return true;
                }
                storageOf(kind).setItem(name, note);
                if (there && there !== value.raw) putTogether(there, before);
                value.raw = note;
                return true;
            } catch (_) {
                return false;
            }
        }

        async function putTogether(theirs, before) {
            const text = await unsealNote(about, theirs);
            if (!text) return;
            const plain = SESSION_NAMES.rebase(before, value.plain, JSON.parse(text));
            if (JSON.stringify(plain) === JSON.stringify(value.plain)) return;
            value.plain = plain;
            write();
            emitToAll('sealed-values', {});
        }

        // What is stored may be readable, from an older build.
        function readable(raw) {
            if (!raw || SEAL.noteHead(raw)) return null;
            try {
                const plain = JSON.parse(raw);
                return plain && typeof plain === 'object' && !Array.isArray(plain) ? plain : null;
            } catch (_) {
                return null;
            }
        }

        async function load() {
            const raw = stored();
            if (raw === value.raw && value.loaded) return;
            const old = readable(raw);
            const text = raw && !old ? await unsealNote(about, raw) : null;
            let plain = old;
            try { plain = plain || JSON.parse(text); } catch (_) { /* damaged */ }
            if (stored() !== raw) {
                await load();
                return;
            }
            const early = value.own && !value.loaded;
            value.loaded = true;
            value.raw = raw;
            if (early) value.plain = plain ? late(value.plain, plain) : value.plain;
            else if (plain || !raw) value.plain = plain;
            if (early || old) write();
        }

        value.plain = readable(stored());
        sealedValues.push(value);
        if (sealing.key) load();
        return value;
    }

    let sealedValuesOpen = null;

    function sealedValuesKnown() {
        if (!sealedValuesOpen) {
            onSealKey(() => {
                sealedValuesOpen = keepPad().then(() => Promise.all(sealedValues.map(value => value.load()))).then(() => {
                    lockOldSessions();
                    emitToAll('sealed-values', {});
                });
            });
        }
        return sealAsked().then(() => sealedValuesOpen);
    }

    // Another page has written one of them.
    window.addEventListener('storage', event => {
        if (!sealing.key || event.storageArea !== storageOf('browser')) return;
        sealedValues.filter(value => value.kind === 'browser' && (event.key === null || event.key === value.name)).forEach(value => {
            value.load().then(() => emitToAll('sealed-values', {}));
        });
    });

    /* ---- Sessions ---- */

    const sealedSessionStores = new Map();

    function sealedSessions(kind) {
        if (!sealedSessionStores.has(kind)) {
            const names = sealedValue(kind, SESSION_NAMES_KEY, { late: SESSION_NAMES.late });
            const { SESSIONS_KEY } = window.CodeStudioSessionModel;
            sealedSessionStores.set(kind, {
                getItem(key) {
                    const raw = storageOf(kind).getItem(key);
                    return key === SESSIONS_KEY && raw ? JSON.stringify(SESSION_NAMES.join(JSON.parse(raw), names.get())) : raw;
                },
                setItem(key, text) {
                    if (key !== SESSIONS_KEY) {
                        storageOf(kind).setItem(key, text);
                        return;
                    }
                    const parts = SESSION_NAMES.split(JSON.parse(text));
                    if (!names.set(parts.names)) throw new Error('The storage of the browser is full');
                    storageOf(kind).setItem(key, JSON.stringify(parts.open));
                }
            });
        }
        return sealedSessionStores.get(kind);
    }

    // The names that an older build has stored readable are locked as soon as there is a key, also those of workspaces that
    // nobody opens.
    function lockOldSessions() {
        ['browser', 'page'].forEach(kind => {
            const { SESSIONS_KEY } = window.CodeStudioSessionModel;
            const store = sealedSessions(kind);
            try {
                const raw = storageOf(kind).getItem(SESSIONS_KEY);
                if (raw && raw.includes('"openTabs"')) store.setItem(SESSIONS_KEY, store.getItem(SESSIONS_KEY));
            } catch (_) { /* damaged, or full: it is written with the next change */ }
        });
    }

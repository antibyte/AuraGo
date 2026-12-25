    // Drafts: what somebody typed outlives a crash, a reload and a closed browser. Every tab with unsaved text, every commit
    // message and every message to Aura has a copy in the IndexedDB of this browser: about a second after the last key, every five seconds
    // while somebody goes on typing, and at once when the page is hidden or left. The copy goes when the text is on disk, taken
    // back or given up. The rules are in drafts-model.js.
    //
    //   followDraft(tab)             the text, the version on disk or the name of a tab is another one: write or delete
    //   dropDraft(tab)               the text was given up
    //   draftsFor(target, kind, paths)   Map of path to { draft, text }, for text that no window has on screen
    //   takeDraft(tab, found)        the tab gets the text back; the caller then compares it with the disk
    //
    // Each page (tab of the browser) writes copies of its own and asks the others over a channel whether they still show one,
    // so nobody takes or deletes text that is on screen somewhere else. Files that hold secrets get no copy. Without
    // IndexedDB, or when it is full, everything works as before; the settings say it.
    //
    // A browser with much to do loses a transaction whose page goes a few milliseconds after it was sent. What the database has
    // not confirmed when the page is left therefore also goes into localStorage, which the browser writes in any case.
    // listDrafts() brings it into the database, so whoever looks for drafts finds it there.

    const DRAFTS = window.CodeStudioDraftsModel;
    const DRAFTS_NAME = 'aurago.codeStudio.drafts';
    const DRAFTS_PAGE_KEY = 'aurago.codeStudio.page';
    const DRAFTS_ASK_MS = 120;
    const DRAFTS_ADOPT_MS = 1500;
    const DRAFTS_RETRY_MS = 60000;
    const DRAFTS_LEFT_KEY = 'aurago.codeStudio.draftsLeft.';
    const DRAFTS_LEFT_MAX = 1000000; // characters; a longer text has to trust the database

    // trouble: '', 'unavailable' or 'full'.
    const draftStore = { db: null, opening: null, failedAt: 0, trouble: '', page: '', channel: null, questions: new Map(), load: '', trimmedAt: 0, unconfirmed: new Map(), left: false };

    function newDraftId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

    // The same after a reload, another one in every tab of the browser.
    function draftPage() {
        if (draftStore.page) return draftStore.page;
        try { draftStore.page = sessionStorage.getItem(DRAFTS_PAGE_KEY) || ''; } catch (_) { /* no storage */ }
        return draftStore.page || renewDraftPage();
    }

    function renewDraftPage() {
        draftStore.page = newDraftId();
        try { sessionStorage.setItem(DRAFTS_PAGE_KEY, draftStore.page); } catch (_) { /* then for this page only */ }
        return draftStore.page;
    }

    /* ---- The storage ---- */

    function setDraftTrouble(trouble) {
        if (draftStore.trouble === trouble) return;
        draftStore.trouble = trouble;
        emitToAll('drafts', {});
    }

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

    // One transaction. work(drafts, texts) may return a request, whose result is the answer; null without a storage. With an
    // open storage the requests are sent before this returns: a page that is being left has no time after it.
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
            const request = work(transaction.objectStore('drafts'), transaction.objectStore('texts'), transaction);
            transaction.oncomplete = () => resolve(request ? request.result : undefined);
            transaction.onabort = event => {
                event.preventDefault();
                reject(transaction.error || new Error('drafts'));
            };
            transaction.onerror = event => event.preventDefault();
        });
    }

    // When the storage is full, this text gets no copy. An older one that nobody has seen again yet is worth as much.
    async function putDraft(draft, text) {
        const { unconfirmed } = draftStore;
        const item = { draft, text };
        unconfirmed.set(draft.key, item);
        try {
            if (await writeRecord(draft, text) === null) return;
        } catch (_) {
            setDraftTrouble('full');
            return;
        } finally {
            if (unconfirmed.get(draft.key) === item) unconfirmed.delete(draft.key);
            if (!unconfirmed.size) forgetLeftDrafts();
        }
        setDraftTrouble('');
        emitToAll('drafts', {});
        if (Date.now() - draftStore.trimmedAt > DRAFTS_RETRY_MS) trimDrafts();
    }

    function writeRecord(draft, text) {
        return inDraftStore('readwrite', (drafts, texts, transaction) => {
            drafts.put(draft);
            texts.put(text, draft.key);
            if (transaction.commit) transaction.commit();
        });
    }

    // The page is being left. The shortest texts first, so that a long one does not take the room of the others.
    function leaveDrafts() {
        let size = 0;
        const items = Array.from(draftStore.unconfirmed.values()).sort((a, b) => a.text.length - b.text.length).filter(({ text }) => (size += text.length) <= DRAFTS_LEFT_MAX);
        if (!items.length) return;
        try {
            localStorage.setItem(DRAFTS_LEFT_KEY + draftPage(), JSON.stringify(items));
            draftStore.left = true;
        } catch (_) { /* full: only the database can have it */ }
    }

    // The page stayed after all, and the database has everything.
    function forgetLeftDrafts() {
        if (!draftStore.left) return;
        draftStore.left = false;
        try { localStorage.removeItem(DRAFTS_LEFT_KEY + draftPage()); } catch (_) { /* no storage */ }
    }

    async function takeLeftDrafts() {
        let left = [];
        try {
            left = Object.keys(localStorage).filter(key => key.startsWith(DRAFTS_LEFT_KEY)).map(key => ({ key, value: localStorage.getItem(key) }));
        } catch (_) { /* no storage */ }
        for (const { key, value } of left) {
            const done = await inDraftStore('readwrite', (drafts, texts) => {
                DRAFTS.parseLeft(value).forEach(({ draft, text }) => {
                    drafts.get(draft.key).onsuccess = event => {
                        const known = event.target.result;
                        if (known && known.at >= draft.at) return;
                        drafts.put(draft);
                        texts.put(text, draft.key);
                    };
                });
            }).then(answer => answer !== null, () => false);
            try {
                if (done && localStorage.getItem(key) === value) localStorage.removeItem(key);
            } catch (_) { /* no storage */ }
        }
    }

    // Deletes a draft that nobody has written over since. Whoever has unsaved text of the same file writes it again.
    async function removeDraft({ key, id }) {
        let removed = false;
        await inDraftStore('readwrite', (drafts, texts) => {
            drafts.get(key).onsuccess = event => {
                const draft = event.target.result;
                if (!draft || draft.id !== id) return;
                removed = true;
                drafts.delete(key);
                texts.delete(key);
            };
        }).catch(() => {});
        if (!removed) return;
        rewriteDraft(key);
        if (draftStore.channel) draftStore.channel.postMessage({ gone: key });
        emitToAll('drafts', {});
    }

    async function listDrafts() {
        await takeLeftDrafts();
        return await inDraftStore('readonly', drafts => drafts.getAll()).catch(() => null) || [];
    }

    // Too old or too much. What somebody still has on screen stays.
    async function trimDrafts() {
        draftStore.trimmedAt = Date.now();
        const all = await listDrafts();
        const shown = await shownDrafts(all.map(draft => draft.key));
        const held = all.filter(draft => shown.has(draft.key)).reduce((sum, draft) => sum + draft.size, 0);
        const keys = DRAFTS.leaving(all.filter(draft => !shown.has(draft.key)), Date.now(), held);
        if (!keys.length) return;
        await inDraftStore('readwrite', (drafts, texts) => {
            keys.forEach(key => { drafts.delete(key); texts.delete(key); });
        }).catch(() => {});
    }

    // Unsaved text of a workspace that leaves the list. Nobody would find it again.
    async function draftsOfWorkspace(workspaceId) { return (await listDrafts()).filter(draft => draft.workspace === workspaceId); }

    async function deleteDraftsOfWorkspace(workspaceId) {
        const drafts = await draftsOfWorkspace(workspaceId);
        const shown = await shownDrafts(drafts.map(draft => draft.key));
        await Promise.all(drafts.filter(draft => !shown.has(draft.key)).map(removeDraft));
    }

    // For the settings. Text in open tabs stays there and gets a new copy with the next change.
    async function deleteAllDrafts() {
        await takeLeftDrafts();
        await inDraftStore('readwrite', (drafts, texts) => { drafts.clear(); texts.clear(); }).catch(() => {});
        forgetWrittenDrafts();
        if (draftStore.channel) draftStore.channel.postMessage({ cleared: true });
    }

    function forgetWrittenDrafts() {
        instances.forEach(instance => {
            [...instance.openTabs, instance.gitReview.messageDraft, instance.aura.field].forEach(owner => {
                if (!owner) return;
                clearTimeout(owner.draftTimer);
                owner.draftSince = 0;
                owner.draft = null;
            });
        });
        emitToAll('drafts', {});
    }

    /* ---- Who shows which text ---- */

    // The unsaved texts of this page by their key: { key: [{ instance, owner }] }. Text that came back from the copy of another
    // page also has the key of that page, until it is written here.
    function draftOwners() {
        const owners = new Map();
        const add = (own, instance, owner) => new Set([own, owner.draft ? owner.draft.key : own]).forEach(key => {
            owners.set(key, [...(owners.get(key) || []), { instance, owner }]);
        });
        instances.forEach(instance => {
            instance.openTabs.forEach(tab => { if (tab.modified && mayHaveDraft(tab)) add(draftKey(instance, 'file', tab.path), instance, tab); });
            const { messageDraft } = instance.gitReview;
            if (messageDraft && hasCommitText(instance)) add(draftKey(instance, 'commit', instance.gitRepository), instance, messageDraft);
            if (hasAuraDraft(instance)) add(draftKey(instance, 'aura', String(instance.sessionPlace)), instance, instance.aura.field);
        });
        return owners;
    }

    function draftKey(instance, kind, path) { return DRAFTS.keyOf(kind, instance.workspaceId, draftPage(), path); }

    // Those of the keys whose text is on screen in this page or in another one.
    async function shownDrafts(keys) {
        const owners = draftOwners();
        const shown = new Set(keys.filter(key => owners.has(key)));
        const { channel } = draftStore;
        const open = keys.filter(key => !shown.has(key));
        if (!channel || !open.length) return shown;
        const question = newDraftId();
        draftStore.questions.set(question, found => found.forEach(key => shown.add(key)));
        channel.postMessage({ question, keys: open });
        await new Promise(resolve => setTimeout(resolve, DRAFTS_ASK_MS));
        draftStore.questions.delete(question);
        return shown;
    }

    function listenToDraftPages() {
        if (draftStore.channel || typeof BroadcastChannel !== 'function') return;
        const channel = draftStore.channel = new BroadcastChannel(DRAFTS_NAME);
        channel.onmessage = ({ data }) => {
            if (!data || typeof data !== 'object') return;
            if (data.question) {
                const owners = draftOwners();
                const found = data.keys.filter(key => owners.has(key));
                if (found.length) channel.postMessage({ answer: data.question, keys: found });
            } else if (data.answer && draftStore.questions.has(data.answer)) {
                draftStore.questions.get(data.answer)(data.keys);
            } else if (data.gone) {
                rewriteDraft(data.gone);
            } else if (data.cleared) {
                forgetWrittenDrafts();
            } else if (data.hello === draftPage()) {
                channel.postMessage({ taken: data.hello, by: data.load });
            } else if (data.taken && data.by === draftStore.load) {
                renewDraftPage();
            }
        };
        // Somebody duplicated a tab of the browser: both have the same id then, and the new one takes another.
        draftStore.load = newDraftId();
        channel.postMessage({ hello: draftPage(), load: draftStore.load });
    }

    // The copy with this key is gone. A window of this page that still has unsaved text under it writes it again, at once: that
    // text may be old, and nothing has it but the page.
    function rewriteDraft(key) {
        (draftOwners().get(key) || []).slice(-1).forEach(({ instance, owner }) => {
            owner.draft = null;
            runWithInstance(instance, () => (owner === instance.gitReview.messageDraft ? writeCommitDraft() : owner === instance.aura.field ? writeAuraDraft() : writeTabDraft(owner)));
        });
    }

    /* ---- The text of a tab ---- */

    function draftsWanted() { return editorSettings().drafts; }

    function mayHaveDraft(tab) {
        return isSourceTab(tab) && !tab.problem && !window.CodeStudioSensitiveModel.isSensitivePath(tab.path);
    }

    // Called with every key, so it only sets a timer.
    function followDraft(tab) {
        if (!tab.modified) {
            dropDraft(tab);
            return;
        }
        if (!draftsWanted() || !mayHaveDraft(tab) || !isLiveInstance(state)) return;
        const { draft } = tab;
        if (draft && draft.sha === tab.sha && draft.revision === (tab.revision || 0) && draft.key === draftKey(state, 'file', tab.path)) return;
        scheduleDraft(tab, () => writeTabDraft(tab));
    }

    function scheduleDraft(owner, write) {
        const now = performance.now();
        owner.draftSince = owner.draftSince || now;
        clearTimeout(owner.draftTimer);
        owner.draftTimer = setTimeout(bind(() => {
            // Making the string of a long file must not meet the next key.
            if (typeof requestIdleCallback === 'function') requestIdleCallback(bind(write), { timeout: DRAFTS.REST_MS });
            else write();
        }), DRAFTS.delay(owner.draftSince, now));
    }

    function writeTabDraft(tab) {
        clearTimeout(tab.draftTimer);
        tab.draftSince = 0;
        if (!tab.modified || !state.openTabs.includes(tab) || !draftsWanted() || !mayHaveDraft(tab)) return;
        writeDraft(tab, 'file', tab.path, tab.content, { sha: tab.sha, eol: tab.eol, mixed: tab.mixed });
    }

    // One copy for each text: when it gets another key, because the file was renamed or the text came from another page, the
    // old copy goes after the new one is written.
    function writeDraft(owner, kind, path, content, version) {
        const before = owner.draft;
        const draft = {
            key: draftKey(state, kind, path), kind, workspace: state.workspaceId, path, page: draftPage(), ...version, at: Date.now(), size: content.length, id: newDraftId()
        };
        owner.draft = { key: draft.key, id: draft.id, sha: draft.sha, revision: owner.revision || 0 };
        putDraft(draft, content);
        if (before && before.key !== draft.key) removeDraft(before);
    }

    function dropDraft(owner) {
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const { draft } = owner;
        owner.draft = owner.restored = null;
        if (draft) removeDraft(draft);
    }

    // The page is hidden, left or closed: what still waits for a pause is written now.
    function flushDrafts() {
        instances.forEach(instance => runWithInstance(instance, writeWaitingDrafts));
        leaveDrafts();
    }

    function writeWaitingDrafts() {
        state.openTabs.forEach(tab => { if (tab.draftSince) writeTabDraft(tab); });
        leaveCommitDraft();
        leaveAuraDraft();
    }

    document.addEventListener('visibilitychange', () => { if (document.hidden) flushDrafts(); });
    window.addEventListener('beforeunload', flushDrafts);
    window.addEventListener('pagehide', flushDrafts);

    /* ---- Coming back ---- */

    async function draftsFor(target, kind, paths) {
        const { workspaceId } = target;
        const wanted = (await listDrafts()).filter(draft => draft.kind === kind && draft.workspace === workspaceId && (!paths || paths.includes(draft.path)));
        if (!wanted.length) return new Map();
        const shown = await shownDrafts(wanted.map(draft => draft.key));
        const { chosen, older } = DRAFTS.choose(wanted.filter(draft => !shown.has(draft.key)), draftPage());
        const found = new Map();
        for (const draft of chosen) {
            const text = await inDraftStore('readonly', (_drafts, texts) => texts.get(draft.key)).catch(() => null);
            if (typeof text === 'string') found.set(draft.path, { draft, text });
        }
        older.forEach(removeDraft);
        return found;
    }

    // A file that is opened: { read, draft }, what is on disk and the unsaved text of last time. That one needs a text to be
    // compared with, also when the file is usually seen as a picture.
    async function readWithDraft(target, path, asText = false) {
        const [read, drafts] = await Promise.all([runWithInstance(target, () => readTabFile(target, path, asText)), draftsFor(target, 'file', [path])]);
        const draft = drafts.get(path);
        const isView = !!draft && !!read && !!read.problem && read.problem.kind === 'view';
        return { read: isView ? await readTabFile(target, path, true) : read, draft };
    }

    // The tab has its unsaved text again, with everything a save needs to know about the version it comes from.
    function takeDraft(tab, { draft, text }) {
        tab.problem = null;
        if (VIEWER.hasSource(tab.path)) tab.asText = true;
        tab.text = state.editorType === 'textarea' ? DOC.plainText(text).text : text;
        tab.saved = null;
        tab.sha = draft.sha;
        tab.eol = draft.eol || '\n';
        tab.mixed = !!draft.mixed;
        tab.size = text.length;
        tab.preview = false;
        tab.restored = { at: draft.at };
        tab.draft = { key: draft.key, id: draft.id, sha: draft.sha, revision: tab.revision || 0 };
        updateTabModified(tab);
    }

    // read: what the disk has, see readTabFile(). It decides whether the tab asks.
    function tabFromDraft(path, read, found) {
        const tab = newFileTab(path, '');
        takeDraft(tab, found);
        takeDiskState(tab, read);
        return tab;
    }

    // Text without a tab: the page ended before it had remembered the tab, or the window that had it did not come back. Every
    // window that is still starting may want its own first.
    async function adoptDrafts(target) {
        const here = sameWorkspace(target);
        do await new Promise(resolve => setTimeout(resolve, DRAFTS_ADOPT_MS));
        while (here() && Array.from(instances.values()).some(instance => !instance.booted && instance.phase !== 'error'));
        if (!here()) return;
        const found = await draftsFor(target, 'file');
        if (!here() || !target.booted) return;
        const tabs = runWithInstance(target, () => Array.from(found.values()).filter(({ draft }) => !state.openTabs.some(tab => tab.path === draft.path && tab.modified)).map(item => {
            let tab = state.openTabs.find(other => other.path === item.draft.path && !isVirtualTab(other));
            if (tab && (tab.view || tab.viewPage)) return null; // It is on screen as it is on disk. The copy waits until it is opened again.
            const open = !!tab;
            if (!open) state.openTabs.push(tab = newFileTab(item.draft.path, ''));
            takeDraft(tab, item);
            emit(open ? 'file-change' : 'file-open', { tab, path: tab.path, restored: true }); // A comparison may show the file.
            return tab;
        }).filter(Boolean));
        if (!tabs.length) return;
        runWithInstance(target, () => {
            if (state.activeTabIndex < 0) activateTab(state.openTabs.indexOf(tabs[0]));
            renderTabs();
            saveState();
            showNotice({
                text: tr('codeStudio.draftsFound', 'Unsaved text from last time is back'), detail: fileNames(tabs), stays: true,
                actions: [{ id: 'show', label: tr('codeStudio.show', 'Show'), run: () => { if (state.openTabs.includes(tabs[0])) activateTab(state.openTabs.indexOf(tabs[0])); } }]
            });
        });
        tabs.forEach(tab => { reloadCleanTabFromDisk(target, tab); });
    }

    on('workspace', (_detail, instance) => {
        adoptDrafts(instance).catch(err => reportExtensionError('looking for drafts', err));
        takeCommitDraft(instance);
    });

    // The unsaved text goes away and the one on disk is shown. One undo brings it back. Nobody can tell what is on disk while
    // the file cannot be read; then there is nothing to undo either, and it is asked first.
    async function discardDraft(tab) {
        const target = state;
        if (tab.saved !== null) {
            applyTabText(tab, String(tab.saved));
            flashStatus(tr('codeStudio.draftDiscarded', 'This is the file on disk again. {{keys}} brings your text back.', { keys: shortcutText('Ctrl+Z') }), 6000);
            focusEditor();
            return;
        }
        const question = tr('codeStudio.draftDiscardAsk', 'Discard the unsaved text of {{name}}? This cannot be undone.', { name: baseName(tab.path) });
        if (!await confirmValue(question, { confirmLabel: tr('codeStudio.discard', 'Discard') }) || !isLiveInstance(target) || !target.openTabs.includes(tab)) return;
        runWithInstance(target, () => {
            dropDraft(tab);
            tab.text = tab.saved = '';
            tab.modified = false;
            tab.conflict = tab.saveError = null;
            tab.problem = { kind: 'unread' };
            showReplacedTab(tab);
        });
    }

    /* ---- The message of a commit ---- */

    // The message belongs to the repository that is shown; the owner of its copy is gitReview.messageDraft. While the last
    // commit is corrected (git-amend.js) the copy also has the message that waits behind the correction.
    function hasCommitText(instance) { return !!(instance.gitCommitMessage || (instance.gitReview.amend && instance.gitReview.amend.draft)); }

    function followCommitDraft() {
        const owner = state.gitReview.messageDraft = state.gitReview.messageDraft || {};
        if (!hasCommitText(state)) dropDraft(owner);
        else if (draftsWanted()) scheduleDraft(owner, writeCommitDraft);
    }

    function writeCommitDraft() {
        const owner = state.gitReview.messageDraft;
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const { amend } = state.gitReview;
        if (hasCommitText(state) && draftsWanted()) writeDraft(owner, 'commit', state.gitRepository, state.gitCommitMessage || '', amend ? { amend: { ...amend } } : {});
    }

    // Before the window shows another repository or workspace: the copy stays and waits there.
    function leaveCommitDraft() {
        const { messageDraft } = state.gitReview;
        if (messageDraft && messageDraft.draftSince) writeCommitDraft();
    }

    async function takeCommitDraft(target) {
        const repository = target.gitRepository;
        const here = sameWorkspace(target);
        const found = (await draftsFor(target, 'commit', [repository])).get(repository);
        if (!found || !here() || target.gitRepository !== repository) return;
        runWithInstance(target, () => {
            // The message Git prepared for a merge is no text of the user.
            if (state.gitCommitMessage && state.gitCommitMessage !== state.gitReview.prepared) return;
            state.gitCommitMessage = found.text;
            state.gitReview.amend = found.draft.amend || null;
            state.gitReview.messageDraft = { draft: { key: found.draft.key, id: found.draft.id } };
            renderGitCommit();
        });
    }

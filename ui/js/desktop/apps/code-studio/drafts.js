    // Drafts: what somebody typed outlives a crash, a reload and a closed browser. Every tab with unsaved text, every commit
    // message and every message to Aura has a locked copy in this browser: about a second after the last key, every five seconds
    // while somebody goes on typing, and at once when the page is hidden or left. The copy goes when the text is on disk, taken
    // back or given up. The rules are in drafts-model.js, the storage is in drafts-store.js.
    //
    //   followDraft(tab)             the text, the version on disk or the name of a tab is another one: write or delete
    //   dropDraft(tab)               the text was given up
    //   draftsFor(target, kind, paths)   Map of path to { draft, text }, for text that no window has on screen
    //   takeDraft(tab, found)        the tab gets the text back; the caller then compares it with the disk
    //
    // Each page (tab of the browser) writes copies of its own and asks the others over a channel whether they still show one,
    // so nobody takes or deletes text that is on screen somewhere else. Files that hold secrets get no copy. Where nothing can
    // be kept, the page has them as long as it lives, also those of closed windows; the settings say it, and the browser asks
    // before the page goes.

    const DRAFTS_PAGE_KEY = 'aurago.codeStudio.page';
    const DRAFTS_ASK_MS = 120;
    const DRAFTS_ADOPT_MS = 1500;
    const DRAFTS_REPLACED = 8;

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

    // Unsaved text of a workspace that leaves the list. Nobody would find it again.
    async function draftsOfWorkspace(workspaceId) { return (await listDrafts()).filter(draft => draft.workspace === workspaceId); }

    async function deleteDraftsOfWorkspace(workspaceId) {
        const drafts = await draftsOfWorkspace(workspaceId);
        const shown = await shownDrafts(drafts.map(draft => draft.key));
        await Promise.all(drafts.filter(draft => !shown.has(draft.key)).map(removeDraft));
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
            instance.openTabs.forEach(tab => { if (tab.modified && mayHaveDraft(tab)) add(draftKey(instance, 'file', tab.path, tab), instance, tab); });
            const { messageDraft } = instance.gitReview;
            if (messageDraft && hasCommitText(instance)) add(draftKey(instance, 'commit', instance.gitRepository), instance, messageDraft);
            if (hasAuraDraft(instance)) add(draftKey(instance, 'aura', String(instance.sessionPlace)), instance, instance.aura.field);
        });
        return owners;
    }

    function draftKey(instance, kind, path, owner) { return DRAFTS.keyOf(kind, instance.workspaceId, owner?.draftPage || draftPage(), path); }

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

    // The copies that another one has replaced, unless somebody shows their text.
    async function retireDrafts(replaced) {
        if (!replaced?.length) return;
        const shown = await shownDrafts(replaced.map(old => old.key));
        for (const old of replaced) if (!shown.has(old.key)) await removeDraft(old);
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
        // Opening a copy from another page is a read. Only an edit, rename or new base needs a new record.
        if (draft && draft.sha === tab.sha && draft.revision === (tab.revision || 0) && draft.key === DRAFTS.keyOf('file', state.workspaceId, draft.page, tab.path)) return;
        scheduleDraft(tab, () => writeTabDraft(tab));
    }

    function scheduleDraft(owner, write) {
        const now = performance.now();
        if (!owner.draftSince) {
            owner.draftSince = now;
            keepRoomToLeave();
        }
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
        const content = tab.content;
        tab.draftExcluded = window.CodeStudioSensitiveModel.hasPrivateKey(content);
        if (tab.draftExcluded) {
            emit('drafts', {});
            return;
        }
        writeDraft(tab, 'file', tab.path, content, { sha: tab.sha, eol: tab.eol, mixed: tab.mixed });
    }

    // One copy for each text: when it gets another key, because the file was renamed or the text came from another page, the
    // old copy goes after the new one is written. The new copy names it in "replaces", because the page may end before that.
    function writeDraft(owner, kind, path, content, version) {
        const before = owner.draft;
        // Two windows on this page can edit one file independently. Keep the second key stable across writes.
        if (kind === 'file' && !owner.draftPage) {
            const key = draftKey(state, kind, path);
            if (windowsOnWorkspace(state.workspaceId).some(win => win !== state && win.openTabs.some(tab => tab.draft?.key === key))) owner.draftPage = newDraftId();
        }
        const draft = {
            key: draftKey(state, kind, path, owner), kind, workspace: state.workspaceId, path, page: owner.draftPage || draftPage(), ...version, at: Date.now(), size: content.length, id: newDraftId()
        };
        const replaces = [...(before?.replaces || []), ...(before && before.key !== draft.key ? [{ key: before.key, id: before.id }] : [])]
            .filter(old => old.key !== draft.key).slice(-DRAFTS_REPLACED);
        if (replaces.length) draft.replaces = replaces;
        owner.draft = { key: draft.key, page: draft.page, id: draft.id, sha: draft.sha, revision: owner.revision || 0, replaces };
        putDraft(draft, content);
    }

    function dropDraft(owner) {
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const { draft } = owner;
        owner.draft = owner.restored = null;
        owner.draftExcluded = false;
        if (!draft) return;
        removeDraft(draft);
        retireDrafts(draft.replaces);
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
    window.addEventListener('beforeunload', event => {
        flushDrafts();
        if (!draftStore.unconfirmed.size || !(sealTrouble() || draftStore.trouble)) return;
        event.preventDefault();
        event.returnValue = '';
    });
    window.addEventListener('pagehide', flushDrafts);

    /* ---- Coming back ---- */

    async function draftsFor(target, kind, paths) {
        const { workspaceId } = target;
        const wanted = (await listDrafts()).filter(draft => draft.kind === kind && draft.workspace === workspaceId && (!paths || paths.includes(draft.path)));
        if (!wanted.length) return new Map();
        const shown = await shownDrafts(wanted.map(draft => draft.key));
        const candidates = DRAFTS.candidates(wanted.filter(draft => !shown.has(draft.key)), draftPage());
        const found = new Map();
        for (const draft of candidates) {
            if (found.has(draft.path)) {
                found.get(draft.path).alternatives++;
                continue;
            }
            const text = await readDraftText(draft);
            if (text !== null) found.set(draft.path, { draft, text, alternatives: 0 });
        }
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
    function takeDraft(tab, { draft, text, alternatives }) {
        tab.problem = null;
        if (VIEWER.hasSource(tab.path)) tab.asText = true;
        tab.text = state.editorType === 'textarea' ? DOC.plainText(text).text : text;
        tab.saved = null;
        tab.sha = draft.sha;
        tab.eol = draft.eol || '\n';
        tab.mixed = !!draft.mixed;
        tab.size = text.length;
        tab.preview = false;
        tab.restored = { at: draft.at, alternatives };
        tab.draft = { key: draft.key, page: draft.page, id: draft.id, sha: draft.sha, revision: tab.revision || 0, replaces: draft.replaces };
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

    function lookForDrafts(instance) {
        adoptDrafts(instance).catch(err => reportExtensionError('looking for drafts', err));
        takeCommitDraft(instance);
    }

    on('workspace', (_detail, instance) => { lookForDrafts(instance); });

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
    // commit is corrected (git-amend.js) the copy also has the message that waits behind the correction, and while a merge waits
    // (git-message.js) the one that waits for its end.
    function hasCommitText({ gitCommitMessage, gitReview: { amend, laidMessage } }) { return !!(gitCommitMessage || laidMessage || (amend && amend.draft)); }

    function followCommitDraft() {
        state.gitReview.typedFor = state.gitReview.operation;
        const owner = state.gitReview.messageDraft = state.gitReview.messageDraft || {};
        if (!hasCommitText(state)) dropDraft(owner);
        else if (draftsWanted()) scheduleDraft(owner, writeCommitDraft);
    }

    function writeCommitDraft() {
        const owner = state.gitReview.messageDraft;
        clearTimeout(owner.draftTimer);
        owner.draftSince = 0;
        const { amend, laidMessage: laid, typedFor } = state.gitReview;
        if (hasCommitText(state) && draftsWanted()) writeDraft(owner, 'commit', state.gitRepository, state.gitCommitMessage || '', { typedFor, laid, ...(amend && { amend: { ...amend } }) });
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
            const review = state.gitReview;
            // The message Git prepared for a merge is no text of the user.
            if (state.gitCommitMessage && state.gitCommitMessage !== review.prepared) return;
            const { amend = null, typedFor = '', laid = '', key, id } = found.draft;
            state.gitCommitMessage = found.text;
            Object.assign(review, { amend, typedFor, laidMessage: laid, messageDraft: { draft: { key, id } } });
            if (review.loaded) takeGitMessage(review.running); // Else the first look at the repository does it.
            renderGitCommit();
        });
    }

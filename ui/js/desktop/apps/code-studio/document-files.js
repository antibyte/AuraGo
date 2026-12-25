    // A tab and its file on disk: reading, saving, and noticing that something else wrote the file. Two rules hold here:
    // a save never replaces a version of the file that the user has not seen, and no answer of the server is taken for
    // "the file is empty". The rules for line ends and errors are in document-model.js, what the user sees of them is in
    // document-notice.js.
    //
    // A file tab has: path, content (the text, always with "\n"), text (the same, as string or as document of CodeMirror),
    //   saved     the text that is on disk, null when there is none or nobody knows,
    //   sent      a text that is on its way to the disk, or that may have arrived although no answer came,
    //   sha       the version on disk that this text comes from; undefined when the server did not say,
    //   eol       the line end on disk, mixed for a file with several,
    //   problem   { kind, size, limit } instead of a text: this tab shows a page and is never saved. The kind 'unread' is a
    //             file of last time whose tab was not opened yet, see tab-restore.js,
    //   conflict  { kind: 'changed' | 'deleted', sha, kept } while the user has to decide; no save happens until then. The file
    //             of a tab can also be gone while nobody has typed in it: such a tab is not unsaved, see tabIsLeftOver(),
    //   saveError the kind of the last failed save,
    //   draft     the copy of the unsaved text in this browser, restored { at } when the text came from it, see drafts.js,
    //   preview   true for a tab that the next preview replaces.

    const DOC = window.CodeStudioDocumentModel;
    const DISK_CHECK_GAP_MS = 2500;

    /* ---- The text of a tab ---- */

    function newFileTab(path, content) {
        const tab = { path, modified: false, language: languageForPath(path), view: null, views: [], eol: '\n', mixed: false, sha: undefined, size: 0, stamp: '' };
        let text = String(content || '');
        let string = text;
        // The editor hands over its document on every key. The string of a long file is only made when somebody reads it.
        Object.defineProperties(tab, {
            binary: { get: () => !!tab.problem }, // Without a text there is nothing to send by mail either.
            text: { get: () => text, set(value) { text = value; string = typeof value === 'string' ? value : null; } },
            content: {
                enumerable: true,
                get() { return string === null ? (string = text.toString()) : string; },
                set(value) { text = string = String(value == null ? '' : value); }
            }
        });
        tab.saved = text;
        return tab;
    }

    // The tab got another text. It is unsaved while the text differs from the one on disk: undoing every change clears the mark.
    // changes: what has led there, for whoever follows the text step by step; without them it is another text.
    function noteTabText(tab, text, changes) {
        tab.revision = (tab.revision || 0) + 1;
        tab.text = text;
        const was = tab.modified;
        updateTabModified(tab);
        if (tab.modified) tab.preview = false;
        if (was !== tab.modified && tab.conflict) renderTabNotice(tab); // It matters now whether there is a file.
        if (tab.restored) {
            tab.restored = null; // Whoever goes on typing has taken the text back.
            renderTabNotice(tab);
        }
        if (was && !tab.modified && tab.conflict) setTimeout(bind(() => { reloadCleanTabFromDisk(state, tab); }), 0); // Nothing of the user is left to protect.
        if (!tab.secondaryView) tab.secondaryEditorSnapshot = null;
        updateSuggestionStatus();
        scheduleDocumentCheck();
        emit('file-change', { tab, path: tab.path, changes });
    }

    function updateTabContent(tab, content) {
        if (tab.content !== content) noteTabText(tab, content);
    }

    // While a save is on its way, or may have arrived without an answer, the disk has one of two texts. The tab is only
    // saved when it holds both.
    function updateTabModified(tab) {
        const uncertain = tab.sent !== undefined && tab.sent !== null && !DOC.sameText(tab.text, tab.sent);
        tab.modified = uncertain || !DOC.sameText(tab.text, tab.saved);
        if (!tab.modified) tab.saved = tab.text; // From now on both share their parts, which makes the next comparison cheap.
        followDraft(tab);
    }

    // Everything that writes the file of a tab, renames it or takes it away just now: promises that end without an error.
    function tabWork(tab) {
        return [tab.saving, tab.savingLater, tab.pendingSave, tab.pathMutation].filter(Boolean);
    }

    // The document of an open editor, else the text of the tab.
    function tabDocument(tab) {
        return tab.view && tab.view.state && tab.view.state.doc ? tab.view.state.doc : editorValue(tab);
    }

    function tabHasLocalState(tab) {
        return !tab || isVirtualTab(tab) || tab.modified || tabWork(tab).length > 0;
    }

    /* ---- Reading ---- */

    // { file } with the answer of the server, { gone: true } when a listing confirms that the file does not exist, or
    // { problem } when it cannot be shown or read now. null: the window has closed meanwhile.
    // A picture and everything else with a view of its own is not read, see viewer-source.js; asText wants its text all the same.
    async function readTabFile(target, path, asText = false) {
        try {
            const viewed = await readViewedFile(target, path, asText);
            if (viewed) return viewed;
            const file = await runAsyncStep(target, () => apiClient.file(path));
            if (!file) return null;
            return file.binary === true ? { problem: { kind: 'binary', size: Number(file.size) || 0 }, file } : { file };
        } catch (err) {
            const kind = DOC.readErrorKind(err);
            if (kind === 'gone') return { gone: true };
            if (kind === 'missing') {
                const gone = await DOC.fileIsGone(path, WORKSPACE_ROOT, folder => runAsyncStep(target, () => apiClient.files(folder)));
                if (gone) return { gone: true };
            }
            const body = err && err.body || {};
            return { problem: { kind: kind === 'missing' ? 'other' : kind, size: Number(body.size) || 0, limit: Number(body.limit) || 0 } };
        }
    }

    function tabFromRead(path, read) {
        const tab = newFileTab(path, '');
        takeReadResult(tab, read);
        return tab;
    }

    // Writes what was read into a tab without an editor.
    function takeReadResult(tab, read) {
        tab.problem = read.problem || (read.gone ? { kind: 'gone' } : null);
        if (tab.problem) {
            tab.size = tab.problem.size || 0;
            if (tabView(tab)) tab.stamp = tab.problem.stamp || (read.file ? DOC.fileStamp(read.file.entry) : '');
            tab.text = tab.saved = '';
            tab.modified = false;
            return;
        }
        tab.text = tab.saved = takeFileVersion(tab, read.file);
        tab.modified = false;
    }

    // Takes over the marks of the version on disk and returns its text for the editor.
    function takeFileVersion(tab, file) {
        const content = typeof file.content === 'string' ? file.content : '';
        const read = state.editorType === 'textarea' ? DOC.plainText(content) : DOC.splitDiskText(content);
        tab.eol = read.eol;
        tab.mixed = read.mixed;
        tab.sha = typeof file.sha === 'string' ? file.sha : undefined;
        tab.size = Number(file.size) || 0;
        tab.stamp = DOC.fileStamp(file.entry);
        tab.checkedAt = Date.now();
        return read.text;
    }

    /* ---- The file changed on disk ---- */

    // Reads the file of an open tab again. A tab without local changes takes the new text as one step that can be undone, so
    // that the caret and the place in the file stay. A tab with changes keeps its text and asks.
    async function reloadCleanTabFromDisk(target, tab) {
        if (tabIsUnread(tab)) return tab.reading || undefined; // It is read when it is opened.
        if (!tab || isVirtualTab(tab) || tab.pathMutation || tab.pendingSave) return;
        if (tab.modified && tab.sha === undefined) return; // Nothing tells whether the file on disk is another one.
        const path = tab.path;
        const request = tab.diskRequest = Symbol();
        const read = await readForAllWindows(target, path);
        if (!read || !isLiveInstance(target) || !target.openTabs.includes(tab) || tab.path !== path || tab.diskRequest !== request || tab.pathMutation || tab.pendingSave) return;
        runWithInstance(target, () => takeDiskState(tab, read));
    }

    // Windows that ask for the same file at the same moment get one answer. Whoever asks later may mean a later version.
    const readsOfThisMoment = new Map();

    async function readForAllWindows(target, path) {
        const key = target.workspaceId + '\n' + path;
        if (!readsOfThisMoment.has(key)) {
            readsOfThisMoment.set(key, readTabFile(target, path));
            queueMicrotask(() => readsOfThisMoment.delete(key));
        }
        // Without an answer the window that has asked was closed.
        return await readsOfThisMoment.get(key) || (isLiveInstance(target) ? readTabFile(target, path) : null);
    }

    function takeDiskState(tab, read) {
        if (tab.problem) {
            if (tabView(tab) && read.problem && !tabView(read) && DOC.canRetry(read.problem.kind)) return; // What is seen is worth more than a page about the connection.
            const before = JSON.stringify(tab.problem);
            takeReadResult(tab, read);
            if (!tab.problem || JSON.stringify(tab.problem) !== before) showReplacedTab(tab);
            return;
        }
        if (read.gone) {
            tab.stamp = tab.stamp || 'gone';
            if (!tab.conflict || tab.conflict.kind !== 'deleted') setTabConflict(tab, { kind: 'deleted', sha: '', kept: true });
            return;
        }
        if (read.problem) {
            // The text in the editor is worth more than none. Only a file that is no text any more takes its place.
            if (!tab.modified && read.file) {
                takeReadResult(tab, read);
                showReplacedTab(tab);
            }
            return;
        }
        if (!tab.modified) {
            applyDiskText(tab, read.file);
            return;
        }
        const disk = typeof read.file.content === 'string' ? read.file.content : '';
        if (DOC.joinDiskText(tab.content, tab.eol) === disk) {
            applyDiskText(tab, read.file);
        } else if (read.file.sha === tab.sha) {
            tab.sent = tab.unconfirmed = null; // It did not arrive.
            const saved = takeFileVersion(tab, read.file);
            if (tab.saved === null) tab.saved = typeof tab.text === 'string' ? saved : state.cmModule.Text.of(saved.split('\n'));
            updateTabModified(tab);
            if (tab.conflict) setTabConflict(tab, null); // Somebody put the old version back.
            else {
                renderTabs();
                renderTabNotice(tab);
                emit('file-disk', { tab, path: tab.path, ends: false });
            }
        } else {
            tab.stamp = DOC.fileStamp(read.file.entry) || 'other'; // The next look only reads what came after it. Text of last time had none.
            if (!tab.conflict || tab.conflict.sha !== read.file.sha) setTabConflict(tab, { kind: 'changed', sha: read.file.sha, kept: null });
        }
    }

    // The text on disk becomes the text of the tab.
    function applyDiskText(tab, file) {
        const { mixed, eol } = tab;
        const text = takeFileVersion(tab, file);
        const waited = !!(tab.conflict || tab.saveError);
        tab.conflict = tab.saveError = tab.unconfirmed = tab.sent = null;
        tab.saved = text;
        if (tab.mixed !== mixed) {
            // How the editor splits lines is fixed when it is built.
            tab.text = text;
            updateTabModified(tab);
            showReplacedTab(tab);
            return;
        }
        const changed = applyTabText(tab, text);
        updateTabModified(tab);
        emit('file-disk', { tab, path: tab.path, ends: tab.eol !== eol });
        if (!changed && !waited) return;
        renderTabs();
        renderTabNotice(tab);
        renderStatus();
    }

    // The tab holds something else now: a text instead of a page, or the other way round.
    function showReplacedTab(tab) {
        destroyTabView(tab, true);
        tab.revision = (tab.revision || 0) + 1;
        renderTabs();
        if (tabIsShown(tab)) {
            renderBreadcrumbs();
            renderEditor();
        }
        renderStatus();
        updateSuggestionStatus();
        scheduleDocumentCheck();
        emit('file-change', { tab, path: tab.path });
    }

    function tabIsShown(tab) {
        return !!tab && (tab === activeTab() || (!!state.splitMode && (tab === state.splitPrimaryTab || tab === state.splitSecondaryTab)));
    }

    function setTabConflict(tab, conflict) {
        tab.conflict = conflict;
        tab.saveError = tab.sent = null; // The answer is known: the disk has something else.
        // What somebody has typed is only here now. A text that nobody has touched stays the one that was on disk: it goes without
        // a question and comes back to no disk by itself, or switching a branch would bring files of the other one along.
        if (conflict && conflict.kind === 'deleted' && tab.modified) tab.saved = null;
        updateTabModified(tab);
        if (tab.modified) tab.preview = false;
        renderTabs();
        renderTabNotice(tab);
        renderStatus();
        emit('file-disk', { tab, path: tab.path, ends: false });
    }

    // The file is gone and the tab holds nothing but its last text.
    function tabIsLeftOver(tab) { return !!tab.conflict && tab.conflict.kind === 'deleted' && !tab.modified; }

    // Looks whether the files on screen were written by something else: a command in the terminal, Git, another window. One
    // listing per folder is enough, the text is only read when the file is another one.
    async function checkShownTabs() {
        const target = state;
        if (!isLiveInstance(target) || !target.booted || document.hidden || target.workspaceSwitching) return;
        const now = Date.now();
        await checkListedTabs(target, target.openTabs.filter(tab => isSourceTab(tab) && tabIsSeen(tab) && !(now - tab.checkedAt < DISK_CHECK_GAP_MS)));
    }

    function tabIsSeen(tab) { return tabIsShown(tab) || tabIsCompared(tab); }

    // since: the tree may have read a folder after this moment, then its answer counts here, too.
    async function checkListedTabs(target, wanted, since = Infinity) {
        const tabs = wanted.filter(tab => tab.stamp && !tab.pendingSave && !tab.pathMutation);
        const folders = new Set(tabs.map(tab => parentPath(tab.path)));
        tabs.forEach(tab => { tab.checkedAt = Date.now(); });
        for (const folder of folders) {
            let entries = runWithInstance(target, () => (fileTree().readAt.get(folder) >= since ? state.treeCache[folder] : null));
            try {
                if (!entries) entries = (await runAsyncStep(target, () => apiClient.files(folder))).files;
            } catch (_) {
                continue;
            }
            if (!isLiveInstance(target) || !Array.isArray(entries)) return;
            tabs.filter(tab => target.openTabs.includes(tab) && parentPath(tab.path) === folder).forEach(tab => {
                const entry = entries.find(item => item && item.path === tab.path);
                const deleted = !!tab.conflict && tab.conflict.kind === 'deleted';
                if (entry ? deleted || DOC.fileStamp(entry) !== tab.stamp : !deleted) reloadCleanTabFromDisk(target, tab);
            });
        }
    }

    on('editor-focus', () => { checkShownTabs(); });

    // Something else than a tab has written files. The tabs of the window show it, or ask where text is unsaved. paths: files, or
    // folders with everything in them. Without paths it may be any file: what is on screen is read, the others only when the
    // listing has another version of them.
    function lookAgain(paths) {
        const target = state;
        const tabs = target.openTabs.filter(isSourceTab);
        const read = tab => { reloadCleanTabFromDisk(target, tab); };
        if (paths) {
            tabs.filter(tab => paths.some(path => tab.path === path || TREE_MODEL.isInside(tab.path, path))).forEach(read);
            return;
        }
        tabs.filter(tabIsSeen).forEach(read);
        const since = Date.now();
        const here = sameWorkspace(target);
        treeIsRead().then(() => { if (here()) runWithInstance(target, () => checkListedTabs(target, state.openTabs.filter(tab => isSourceTab(tab) && !tabIsSeen(tab)), since)); });
    }

    // A tab whose file was deleted here has its message already.
    const tabKnowsItsFileIsGone = (tab, path) => !!tab.conflict && tab.conflict.kind === 'deleted' && FILE_MOVES.isWithin(tab.path, path);

    on('files-changed', (change, instance) => {
        const paths = textsToRead(change);
        lookAgain(paths && paths.filter(path => !change.gone.includes(path) || !instance.openTabs.some(tab => tabKnowsItsFileIsGone(tab, path))));
    });

    // For the other windows a file that was saved here is one that something else has written.
    on('file-save', ({ path }, instance) => windowsOnWorkspace(instance.workspaceId).filter(other => other !== instance).forEach(other => filesChangedOnDisk([path], { only: other })));

    on('workspace', (_detail, instance) => {
        if (instance.fileGuards) return;
        instance.fileGuards = true;
        const look = bindInstance(instance, () => { checkShownTabs(); });
        // The browser asks before it leaves the page with text that is saved nowhere, or with something that ends with the page.
        const leave = event => {
            if (!instance.openTabs.some(tab => tab.modified) && !whatEnds(instance, { reload: true }).length) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('focus', look);
        window.addEventListener('beforeunload', leave);
        addDisposer(instance, () => {
            runWithInstance(instance, settleDraftsOfWindow);
            window.removeEventListener('focus', look);
            window.removeEventListener('beforeunload', leave);
        });
    });

    /* ---- Saving ---- */

    // Saves the text as it is now. Saves of one tab follow each other. true: the text in the tab is on disk. options:
    // { overwrite: true } replaces the version the user was asked about.
    function saveTab(target, tab, options) {
        const overwrite = !!(options && options.overwrite);
        if (!canWrite(target) || !tab || isVirtualTab(tab) || !target.openTabs.includes(tab) || tab.problem) return Promise.resolve(false);
        if (tab.conflict && !overwrite) return Promise.resolve(false);
        if (tab.pathMutation) return saveAfterMove(target, tab, options);
        const text = tabDocument(tab);
        const path = tab.path;
        const mine = () => canWrite(target) && target.openTabs.includes(tab) && tab.path === path;
        const pending = (tab.pendingSave || Promise.resolve()).then(async () => {
            if (!mine() || (tab.conflict && !overwrite)) return false;
            tab.sent = text;
            runWithInstance(target, () => updateTabModified(tab));
            const outcome = await writeTabFile(target, tab, path, text, overwrite && tab.conflict ? tab.conflict.sha : tab.sha);
            if (!mine()) return false;
            return runWithInstance(target, () => {
                // Menu eligibility must see the acknowledged write, but never clear a newer queued save.
                if (tab.pendingSave === pending) tab.pendingSave = null;
                return outcome.file ? takeSavedFile(tab, path, text, outcome.file) : takeSaveFailure(tab, outcome);
            });
        });
        tab.pendingSave = pending;
        pending.finally(() => { if (tab.pendingSave === pending) tab.pendingSave = null; }).catch(() => {});
        return pending;
    }

    // The file gets another name or goes just now. What is in the tab afterwards is saved then, under the name it has by then.
    function saveAfterMove(target, tab, options) {
        const here = sameWorkspace(target);
        if (!tab.savingLater) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.savesAfterMove', '{{name}} is saved as soon as it has its new place.', { name: baseName(tab.path) }), 4000));
            tab.savingLater = tab.pathMutation.then(() => (here() ? runWithInstance(target, () => saveTab(target, tab, options)) : false))
                .finally(() => { tab.savingLater = null; });
        }
        return tab.savingLater;
    }

    // Writes one version of the text: { file } with the new marks, { conflict } or { error, limit }.
    async function writeTabFile(target, tab, path, text, expected, again) {
        const content = DOC.joinDiskText(text, tab.eol);
        try {
            return { file: Object.assign({ content }, await runAsyncStep(target, () => putFile(path, content, expected))) };
        } catch (err) {
            const kind = DOC.saveErrorKind(err);
            const body = err && err.body || {};
            if (kind !== 'file_changed') {
                // Without an answer the text may have arrived all the same. The next save recognises it.
                if (kind === 'offline' || kind === 'connection') tab.unconfirmed = content;
                return { error: kind, limit: Number(body.limit) || 0 };
            }
            if (!body.current_sha) return { conflict: { kind: 'deleted', sha: '', kept: true } };
            const read = await readTabFile(target, path);
            const disk = read && read.file && !read.problem ? read.file : null;
            if (read && read.problem && !read.file && DOC.canRetry(read.problem.kind)) {
                tab.unconfirmed = content; // The connection broke in between, and the browser may have sent the save twice.
                return { error: read.problem.kind };
            }
            if (disk && disk.content === content) return { file: disk }; // The same text is there already.
            // The tab is gone when the window shows another workspace by now.
            if (disk && !again && target.openTabs.includes(tab) && disk.content === tab.unconfirmed) return writeTabFile(target, tab, path, text, disk.sha, true); // Our own save.
            return { conflict: { kind: 'changed', sha: body.current_sha, kept: body.kept !== false } };
        }
    }

    // expected: the version on disk that may be replaced, '' when there must be none, undefined when nobody knows.
    function putFile(path, content, expected) {
        const body = { path, content };
        if (expected !== undefined) body.expected_sha = expected;
        return api('/api/code-studio/file', { method: 'PUT', body: JSON.stringify(body) });
    }

    function takeSavedFile(tab, path, text, file) {
        const waited = !!(tab.conflict || tab.saveError);
        tab.sha = typeof file.sha === 'string' ? file.sha : undefined;
        tab.size = Number(file.size) || 0;
        tab.stamp = DOC.fileStamp(file.entry) || (tab.sha ? 'saved' : ''); // The next look at the folder learns the time.
        tab.saved = text;
        tab.conflict = tab.saveError = tab.unconfirmed = tab.sent = null;
        updateTabModified(tab);
        tab.preview = false;
        scheduleGitRefresh();
        lspNotifyFilesChanged([{ path, type: 2 }]); // DidSave + didChangeWatchedFiles
        renderTabs();
        if (waited) renderTabNotice(tab);
        if (!tab.modified) flashStatus(tr('codeStudio.saved', 'Saved'));
        saveState();
        emit('file-save', { tab, path });
        return !tab.modified;
    }

    // The tab stays unsaved and says why. A tab that is not on screen says it in the status bar.
    function takeSaveFailure(tab, outcome) {
        tab.saveLimit = outcome.limit || 0;
        if (outcome.conflict) setTabConflict(tab, outcome.conflict);
        else {
            tab.saveError = outcome.error;
            if (!tab.unconfirmed) tab.sent = null;
            updateTabModified(tab);
            renderTabs();
            renderTabNotice(tab);
            renderStatus();
        }
        if (!tabIsShown(tab)) flashStatus(saveFailureLine(tab), 8000);
        return false;
    }

    // "Take the version on disk": the text of the user stays one undo step away. Where that is not possible, it is asked first.
    async function reloadConflictedTab(tab) {
        const target = state;
        const path = tab.path;
        const still = () => isLiveInstance(target) && target.openTabs.includes(tab) && tab.path === path && !!tab.conflict;
        const read = await readTabFile(target, path);
        if (!read || !still()) return;
        if (read.gone) {
            runWithInstance(target, () => setTabConflict(tab, { kind: 'deleted', sha: '', kept: true }));
            return;
        }
        if (read.problem) {
            // A page in place of the editor would throw away what the user wrote.
            runWithInstance(target, () => flashStatus(read.file ? tr('codeStudio.reloadIsBinary', '{{name}} is not a text file any more. Your text stays here.', { name: baseName(path) })
                : readProblemLine(tab, read.problem), 8000));
            return;
        }
        const undo = !!(tab.view && tab.view.state) && DOC.splitDiskText(read.file.content).mixed === tab.mixed;
        if (!undo && !await runWithInstance(target, () => confirmValue(tr('codeStudio.reloadLosesText', 'Load {{name}} from disk? Your changes are lost.', { name: baseName(path) }),
            { confirmLabel: tr('codeStudio.reloadFromDisk', 'Load from disk'), confirmIcon: 'refresh', danger: true }))) return;
        if (!still()) return;
        runWithInstance(target, () => {
            applyDiskText(tab, read.file);
            keepTab(tab);
            flashStatus(undo ? tr('codeStudio.reloadedUndo', 'Loaded from disk. {{keys}} brings your text back.', { keys: shortcutText('Ctrl+Z') }) : tr('codeStudio.reloaded', 'Loaded from disk'), 6000);
            focusEditor();
        });
    }

    // "Keep mine". Whether the server keeps a copy of the version on disk is only known after it refused a save; without a
    // copy the user is asked again, now with that in the text.
    async function overwriteConflictedTab(tab) {
        const target = state;
        if (!tab.conflict || !canWrite(target)) return false;
        if (tab.conflict.kind === 'changed' && tab.conflict.kept === null) {
            const known = tab.conflict;
            tab.conflict = null;
            const done = await runWithInstance(target, () => saveTab(target, tab));
            if (done || !isLiveInstance(target) || !target.openTabs.includes(tab)) return done;
            if (!tab.conflict) {
                if (!tab.modified) return true;
                if (!tab.saveError) tab.conflict = known;
                runWithInstance(target, () => { renderTabs(); renderTabNotice(tab); });
                return false;
            }
            if (tab.conflict.kept === false) return false;
        }
        return runWithInstance(target, () => saveTab(target, tab, { overwrite: true }));
    }

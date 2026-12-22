// KaggleNotebook(host, options): the notebook editor of the Kaggle app. This file owns the document, its drafts
// and revisions, the kernel session and the runs. kaggle/notebook-cell.js draws the cells, notebook-output.js
// the outputs and notebook-model.js holds the pure document rules.
(function () {
    'use strict';
    let mirror;
    const LINES_KEY = 'aurago.kaggle.notebook.lines';
    const COMPLETION_PATIENCE = 12000;

    // Large drafts and localStorage quota failures use a transactional fallback.
    let database;
    function draftDatabase() {
        if (!database) {
            database = new Promise((resolve, reject) => {
                const open = indexedDB.open('aurago.kaggle', 1);
                open.onupgradeneeded = () => open.result.createObjectStore('drafts');
                open.onsuccess = () => {
                    open.result.onversionchange = () => { open.result.close(); database = null; };
                    resolve(open.result);
                };
                open.onerror = () => reject(open.error);
                open.onblocked = () => reject(Error('blocked'));
            }).catch(error => { database = null; throw error; });
        }
        return database;
    }
    async function draftTransaction(mode, action) {
        const db = await draftDatabase();
        return new Promise((resolve, reject) => {
            const tx = db.transaction('drafts', mode);
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error);
            action(tx.objectStore('drafts'));
        });
    }

    window.KaggleNotebook = async function (host, options) {
        const { project, file, windowId } = options;
        const model = window.KaggleNotebookModel;
        const root = document.createElement('section');
        root.className = 'kg-notebook';
        root.dataset.state = 'loading';
        host.replaceChildren(root);
        // The workbench passes its kit. A bare host (tests, harness pages) gets one of its own.
        const ownKit = options.kit ? null : window.KaggleKit.create({ ctx: { t: key => options.t(key.slice('kaggle.'.length)), api: options.api }, root, windowId });
        const kit = options.kit || ownKit;
        const api = options.api || kit.api;
        const t = (key, ...args) => kit.t(key, ...args);
        const h = kit.h;

        let doc, revision, session, disposed = false, dirty = false, contentVersion = 0, running = null;
        let restoredDraft = null, draftTimer, lastDraft, draftSequence = 0, useDatabase = false;
        let eventSource, savePending = null;
        let executing = false, runtimeEpoch = 0, lastFailure = false, reconnecting = false;
        let pendingCommand = false, startPending = false, startPromise = null, earlyBytes = 0;
        // Cells that wait for their turn, and the one loop that works through them.
        const queue = [];
        let pump = null, completing = null;
        let kernelWaiters = [];
        // How often the source of a cell was changed here. A run belongs to one of these states.
        const sourceEdits = new WeakMap();
        const editsOf = cell => sourceEdits.get(cell) || 0;
        let trash = null, undoToast = null, frame = 0;
        const completionWaiters = new Map();
        const earlyEvents = new Map(), earlySessions = new Map(), subscriptions = [];
        const stale = new Set();
        const prefix = 'aurago.kaggle.draft.' + project + '.' + file + '.';
        const draftKey = prefix + windowId + '.' + model.newId();
        const path = '/projects/' + encodeURIComponent(project) + '/notebooks/' + encodeURIComponent(file);
        const blocked = grant => options.unavailable?.({ grant }) || '';
        // The workbench dialogs of notebook-page.js, unless the caller brings its own.
        const selectFiles = options.selectFiles || (id => window.KaggleNotebookPage.selectFiles(kit, id, file));
        const remote = options.remote || ((content, contentRevision) => window.KaggleNotebookPage.remoteRun(kit, { project, file, doc: content, revision: contentRevision }));

        const outputs = window.KaggleNotebookOutput.create({ kit, model });
        const cells = window.KaggleNotebookCells.create({
            kit,
            model,
            outputs,
            blocked,
            on: {
                doc: () => doc,
                change: (cell, value) => {
                    model.setSource(cell, value);
                    sourceEdits.set(cell, editsOf(cell) + 1);
                    edited();
                    detachRun(cell);
                },
                run: (cell, mode) => run(cell, mode).catch(showError),
                interrupt: () => interrupt().catch(showError),
                insert,
                move,
                remove,
                setType,
                clearOutputs,
                complete: context => complete(context)
            }
        });

        // ---- the bar -----------------------------------------------------------------------------------------------

        // A grant that is missing disables a command and becomes its explanation. The action runs inside
        // the click, so its first step (a save, a run) happens at once.
        function barButton({ action, icon, text, label, grant, variant, onClick, extra }) {
            const reason = grant ? blocked(grant) : '';
            const classes = 'kg-btn' + (variant ? ' is-' + variant : '') + (text ? '' : ' is-icon') + (extra ? ' ' + extra : '');
            const button = h('button', { type: 'button', class: classes, title: reason || label, 'aria-label': label, data: { action } },
                icon ? kit.icon(icon) : null, text ? h('span', { class: 'kg-btn-label', text }) : null);
            if (reason) {
                button.disabled = true;
                button.dataset.blocked = 'true';
            }
            button.addEventListener('click', () => {
                try {
                    Promise.resolve(onClick()).catch(showError);
                } catch (error) {
                    showError(error);
                }
            });
            return button;
        }

        const back = barButton({ action: 'back', icon: 'back', text: options.projectTitle || project, label: t('back') + (options.projectTitle ? ': ' + options.projectTitle : ''), extra: 'kg-crumb', onClick: () => options.exit?.() });
        const crumbs = h('div', { class: 'kg-nb-crumbs' }, back, kit.icon('chev'), h('h2', { class: 'kg-nb-file', text: file, title: file }));
        const saveState = h('span', { class: 'kg-savestate' });
        const saveButton = barButton({ action: 'save', icon: 'save', label: t('save'), grant: 'write', variant: 'quiet', onClick: save });
        const menuButton = barButton({ action: 'notebook_menu', icon: 'more', label: t('nb_more_actions'), variant: 'quiet', onClick: openMenu });
        const kernelLabel = barButton({ action: 'local', icon: 'power', text: t('nb_kernel_start'), label: t('nb_kernel_title'), grant: 'local', variant: 'quiet', extra: 'kg-kernel-label', onClick: () => (kernelLive() ? null : start()) });
        const kernelDot = h('i', { class: 'kg-kernel-dot', 'aria-hidden': 'true' });
        kernelLabel.prepend(kernelDot);
        const restartButton = barButton({ action: 'restart', icon: 'restart', label: t('restart'), grant: 'local', variant: 'quiet', onClick: restart });
        const interruptButton = barButton({ action: 'interrupt', icon: 'stop', label: t('interrupt'), grant: 'local', variant: 'quiet', onClick: interrupt });
        const stopButton = barButton({ action: 'stop_kernel', icon: 'power', label: t('stop_kernel'), variant: 'quiet', onClick: stop });
        const kernel = h('span', { class: 'kg-kernel', role: 'group', 'aria-label': t('kernel'), data: { tone: 'off' } }, kernelLabel, restartButton, interruptButton, stopButton);
        const runAllButton = barButton({ action: 'run_all', icon: 'play', text: t('nb_run_all_short'), label: t('run_all'), grant: 'local', onClick: runAll });
        const remoteButton = barButton({
            action: 'kaggle_run', icon: 'cloud', text: t('kaggle_run'), label: t('kaggle_run'), grant: 'execute', variant: 'primary',
            onClick: () => doc && remote(model.clone(doc), revision)
        });
        // Where the bar gets tight the primary button keeps a shorter name.
        remoteButton.append(h('span', { class: 'kg-btn-short', 'aria-hidden': 'true', text: t('nb_on_kaggle') }));
        const actions = h('div', { class: 'kg-nb-actions' }, saveState, saveButton, menuButton, h('span', { class: 'kg-nb-sep' }), kernel, runAllButton, remoteButton);
        const bar = h('header', { class: 'kg-nbbar' }, crumbs, actions);
        const state = h('p', { class: 'kg-state', role: 'status' });
        const warning = h('p', { class: 'kg-error kg-storage', role: 'alert', text: t('draft_storage_full'), hidden: true });
        const warningExport = barButton({ action: 'export', icon: 'down', text: t('export'), label: t('export'), extra: 'kg-storage-export', onClick: exportNotebook });
        warningExport.hidden = true;
        // Somebody else saved this notebook. The line stays until one of the two versions is chosen.
        const conflict = h('div', { class: 'kg-nb-conflict', role: 'alert', hidden: true });
        const conflictText = h('span', { text: t('nb_conflict') });
        const keepButton = barButton({ action: 'conflict_keep', icon: 'save', text: t('nb_conflict_keep'), label: t('nb_conflict_keep'), grant: 'write', onClick: keepMine });
        const loadButton = barButton({ action: 'conflict_load', icon: 'refresh', text: t('nb_conflict_load'), label: t('nb_conflict_load'), onClick: loadSaved });
        const body = h('div', { class: 'kg-nb-scroll' });
        root.prepend(bar, state, conflict, warning, warningExport, body);

        function setStatus(value, tone = 'info') {
            if (disposed) return;
            state.textContent = value;
            state.dataset.tone = tone;
            state.setAttribute('role', 'status');
        }
        function showConflict(visible) {
            // Filled on demand, so that the alert is read aloud.
            if (visible === !conflict.hidden) return;
            conflict.hidden = !visible;
            conflict.replaceChildren(...(visible ? [kit.icon('warn'), conflictText, keepButton, loadButton] : []));
        }
        function showError(error) {
            if (disposed) return;
            if (error.stale) { setStatus(''); return; }
            state.textContent = t('error') + ': ' + error.message;
            state.dataset.tone = 'error';
            state.setAttribute('role', 'alert');
        }
        function showStorageWarning(visible) {
            warning.hidden = !visible;
            warningExport.hidden = !visible;
        }
        function syncSaveState(saving) {
            saveState.textContent = saving ? t('nb_saving') : dirty ? t('nb_not_saved') : t('saved');
            saveState.dataset.dirty = String(dirty && !saving);
        }

        const kernelLive = () => !!session && session.status !== 'stopped';
        function syncKernel() {
            const status = session?.status;
            const live = kernelLive();
            const tone = !live || status === 'stopping' ? 'off' : status === 'idle' && !running ? 'ready' : status === 'error' ? 'bad' : 'busy';
            let label;
            if (!live) label = t('nb_kernel_start');
            else if (status === 'idle' && !running) label = t('kernel_ready');
            else if (status === 'starting') label = t('nb_kernel_starting');
            else if (status === 'stopping') label = t('nb_kernel_stopping');
            else label = status === 'error' ? t('error') : t('nb_kernel_busy');
            kernel.dataset.tone = tone;
            kernelLabel.querySelector('.kg-btn-label').textContent = label;
            kernelLabel.setAttribute('aria-label', label);
            // With a live kernel this is a status display; it keeps the focus it may have.
            kernelLabel.setAttribute('aria-disabled', String(live));
        }
        function syncRuntime() {
            const busy = !!running || pendingCommand || !!pump || session?.status === 'busy';
            const live = kernelLive();
            stopButton.disabled = !live || session.status === 'stopping';
            stopButton.hidden = !live;
            restartButton.hidden = !live;
            interruptButton.disabled = interruptButton.dataset.blocked === 'true' || !executing;
            interruptButton.hidden = !executing;
            runAllButton.disabled = runAllButton.dataset.blocked === 'true' || busy;
            syncKernel();
        }

        // ---- drafts ------------------------------------------------------------------------------------------------

        function draft() {
            clearTimeout(draftTimer);
            draftTimer = setTimeout(flushDraft, 220);
        }
        function persistedDraft(seq) {
            if (seq !== draftSequence) return;
            showStorageWarning(false);
            // Do not accumulate superseded recovered copies across window IDs.
            retireDraft(restoredDraft); restoredDraft = null;
        }
        function flushDraft() {
            clearTimeout(draftTimer);
            if (!doc || !dirty) return;
            const seq = ++draftSequence;
            const raw = JSON.stringify({ doc, revision, dirty, at: Date.now(), file });
            if (!useDatabase && raw.length < 1024 * 1024) {
                try {
                    localStorage.setItem(draftKey, raw);
                    lastDraft = { key: draftKey, raw }; persistedDraft(seq);
                    return;
                } catch (_) {}
            }
            useDatabase = true;
            const small = lastDraft?.db ? null : lastDraft;
            lastDraft = { key: draftKey, raw, db: true };
            draftTransaction('readwrite', store => store.put(raw, draftKey)).then(() => {
                if (small) retireDraft(small);
                persistedDraft(seq);
            }).catch(() => {
                if (seq !== draftSequence) return;
                try {
                    localStorage.setItem(draftKey, raw);
                    lastDraft = { key: draftKey, raw }; persistedDraft(seq);
                } catch (_) { showStorageWarning(true); }
            });
        }
        function retireDraft(record) {
            if (!record) return;
            if (!record.db) {
                try { if (localStorage.getItem(record.key) === record.raw) localStorage.removeItem(record.key); } catch (_) {}
                return;
            }
            draftTransaction('readwrite', store => {
                const read = store.get(record.key);
                read.onsuccess = () => { if (read.result === record.raw) store.delete(record.key); };
            }).catch(() => { showStorageWarning(true); });
        }
        async function recoverDraft() {
            let stored;
            const consider = (key, raw, db) => {
                try {
                    const value = JSON.parse(raw);
                    if (!value?.dirty || (value.file && value.file !== file) || !value.revision || (stored && stored.at >= value.at)) return;
                    if (!model.normalizeCells(value.doc)) return;
                    stored = value; restoredDraft = { key, raw, db };
                } catch (_) {}
            };
            try {
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key?.startsWith(prefix)) consider(key, localStorage.getItem(key), false);
                }
            } catch (_) {}
            try {
                await draftTransaction('readonly', store => {
                    const records = store.openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
                    records.onsuccess = () => {
                        const cursor = records.result;
                        if (cursor) { consider(cursor.key, cursor.value, true); cursor.continue(); }
                    };
                });
            } catch (_) {}
            return stored;
        }
        function edited() {
            dirty = true;
            contentVersion++;
            draft();
            syncSaveState();
            // A conflict or failure stays readable while the user keeps typing.
            if (state.dataset.tone !== 'error') setStatus(t('unsaved'), 'info');
        }

        // ---- loading -----------------------------------------------------------------------------------------------

        async function load() {
            root.dataset.state = 'loading';
            // No command exists before there is a document.
            actions.hidden = true;
            body.replaceChildren(h('div', { class: 'kg-nb-loading', 'aria-busy': 'true' }, kit.skeleton('text', 3), kit.skeleton('row', 2)));
            try {
                await open();
            } catch (error) {
                if (disposed || options.isClosed?.()) return;
                doc = undefined;
                dirty = false;
                root.dataset.state = 'failed';
                // The failure view says it all; a second banner above it would only repeat the message.
                setStatus('');
                body.replaceChildren(kit.failure(error, load));
            }
        }
        async function open() {
            const loaded = await api(path); if (disposed || options.isClosed?.()) return;
            let next = loaded.content; revision = loaded.revision;
            let stored = await recoverDraft();
            if (disposed || options.isClosed?.()) return;
            const outdated = !!stored && stored.revision !== loaded.revision;
            if (outdated && isSaved(stored.doc, loaded)) {
                // The save had arrived, only its answer got lost.
                retireDraft(restoredDraft); restoredDraft = null;
                stored = null;
            }
            if (stored) { next = stored.doc; revision = stored.revision; }
            if (!model.normalizeCells(next, stored ? null : loaded.cell_ids)) throw Error(t('load_failed'));
            doc = next;
            model.mergeStoredStreams(doc);
            dirty = !!stored;
            showConflict(!!stored && outdated);
            if (stored) setStatus(t('draft_restored'), outdated ? 'info' : 'warn');
            else setStatus(t('saved'), 'ok');
            syncSaveState();
            window.addEventListener('pagehide', flushDraft);
            try { mirror = mirror || await import('/js/vendor/codemirror-bundle.esm.js'); } catch (_) { setStatus(t('editor_fallback'), 'warn'); }
            if (disposed || options.isClosed?.()) { window.removeEventListener('pagehide', flushDraft); return; }
            cells.setEditor(mirror);
            body.replaceChildren(cells.element);
            root.dataset.state = 'ready';
            actions.hidden = false;
            cells.reset();
            connectEvents();
            // The document is usable from here; a failing session list must not take it away.
            try {
                const sessions = await api('/runtime', { method: 'POST', body: { operation: 'sessions' } });
                if (disposed) return;
                session = sessions.find(s => s.project_id === project && s.file === file && s.status !== 'stopped');
                syncRuntime();
                if (session) applySession(earlySessions.get(session.id) || session);
            } catch (error) {
                showError(error);
            }
        }

        function isSaved(draftDoc, loaded) {
            const saved = model.clone(loaded.content);
            if (!model.normalizeCells(saved, loaded.cell_ids)) return false;
            model.mergeStoredStreams(saved);
            return model.sameDocument(saved, draftDoc);
        }

        // ---- cell commands -----------------------------------------------------------------------------------------

        function insert(kind, index, mode = 'edit') {
            const cell = model.newCell(kind);
            model.insertCell(doc, index, cell);
            edited();
            cells.add(cell);
            cells.focus(cell.id, mode);
        }
        function move(cell, delta) {
            if (model.moveCell(doc, doc.cells.indexOf(cell), delta) < 0) return;
            edited();
            cells.moved(cell, delta);
            // A button that just became the first or last position gave up its focus.
            if (!root.contains(document.activeElement)) cells.focus(cell.id, 'command');
        }
        function remove(cell) {
            const index = doc.cells.indexOf(cell);
            const record = model.removeCell(doc, index);
            if (!record) return;
            cells.discard(trash?.view);
            trash = { record, view: cells.detach(cell.id) };
            edited();
            const next = doc.cells[index] || doc.cells[index - 1];
            if (next) cells.focus(next.id, 'command');
            else cells.element.querySelector('.is-end button')?.focus({ preventScroll: true });
            undoToast = kit.toast(t('nb_cell_deleted'), { action: { label: t('nb_undo'), run: undoRemove } });
        }
        function undoRemove() {
            if (disposed || !trash || model.restoreCell(doc, trash.record) < 0) return;
            const { view } = trash;
            trash = null;
            edited();
            cells.attach(view);
            // The cell may have started or finished its run while it was away.
            cells.setRunning(view.cell.id, running?.cell === view.cell ? 'running' : false);
            cells.focus(view.cell.id, 'command');
            undoToast?.dismiss();
        }
        function setType(cell, kind, mode = 'command') {
            if (cell.cell_type === kind) return;
            if (running?.cell === cell) throw Error(t('busy'));
            const index = doc.cells.indexOf(cell);
            const next = model.changeType(cell, kind);
            doc.cells[index] = next;
            edited();
            cells.replace(next);
            cells.focus(next.id, mode);
            if (!cell.outputs?.length) return;
            const restore = () => {
                const at = doc.cells.indexOf(next);
                if (disposed || at < 0) return;
                cell.source = next.source;
                doc.cells[at] = cell;
                edited();
                cells.replace(cell);
                cells.focus(cell.id, 'command');
            };
            undoToast = kit.toast(t('nb_type_changed'), { action: { label: t('nb_undo'), run: restore } });
        }
        function clearOutputs(cell) {
            cell.outputs = [];
            cell.execution_count = null;
            edited();
            cells.sync(cell);
        }
        function clearAllOutputs() {
            const used = doc.cells.filter(cell => cell.cell_type === 'code' && (cell.outputs?.length || cell.execution_count != null));
            if (!used.length) return;
            used.forEach(cell => { cell.outputs = []; cell.execution_count = null; });
            edited();
            used.forEach(cell => cells.sync(cell));
        }

        // ---- saving ------------------------------------------------------------------------------------------------

        async function save() {
            if (!doc) return;
            if (savePending) return savePending;
            const savedVersion = contentVersion, snapshot = model.clone(doc);
            syncSaveState(true);
            savePending = api(path, { method: 'PUT', headers: { 'If-Match': '"' + revision + '"' }, body: snapshot, outlive: true }).then(result => {
                revision = result.revision;
                showConflict(false);
                // Retire only the exact recovered draft. Another window may have
                // advanced its own draft while this save was in flight.
                retireDraft(restoredDraft);
                restoredDraft = null;
                if (contentVersion === savedVersion) {
                    dirty = false;
                    draftSequence++;
                    clearTimeout(draftTimer);
                    showStorageWarning(false);
                    retireDraft(lastDraft);
                    lastDraft = null;
                    setStatus(t('saved'), 'ok');
                }
                else {
                    dirty = true;
                    flushDraft();
                    setStatus(t('unsaved'), 'info');
                }
                syncSaveState();
                return result;
            }).catch(error => {
                flushDraft();
                syncSaveState();
                if (error.status === 409) {
                    error.stale = true;
                    showConflict(true);
                }
                throw error;
            }).finally(() => { savePending = null; });
            return savePending;
        }
        // The way out of a conflict: save over the newer version ...
        async function keepMine() {
            const loaded = await api(path);
            if (disposed) return;
            revision = loaded.revision;
            await save();
            if (!disposed) saveButton.focus({ preventScroll: true });
        }
        // ... or drop the changes of this window.
        async function loadSaved() {
            if (running || pendingCommand || savePending) throw Error(t('busy'));
            // Without own changes there is nothing to lose and nothing to ask.
            const saved = !dirty ? await api(path) : await kit.dialog({
                title: t('nb_conflict_load'),
                body: h('p', { text: t('nb_conflict_load_text') }),
                submit: { key: 'nb_conflict_load', variant: 'danger', action: 'conflict_load_confirm', run: () => api(path) }
            });
            if (disposed || !saved) return;
            if (!model.normalizeCells(saved.content, saved.cell_ids)) throw Error(t('load_failed'));
            clearTimeout(draftTimer);
            draftSequence++;
            retireDraft(restoredDraft); restoredDraft = null;
            retireDraft(lastDraft); lastDraft = null;
            undoToast?.dismiss();
            cells.discard(trash?.view);
            trash = null;
            doc = saved.content;
            model.mergeStoredStreams(doc);
            revision = saved.revision;
            contentVersion++;
            dirty = false;
            cells.reset();
            showConflict(false);
            showStorageWarning(false);
            setStatus(t('saved'), 'ok');
            syncSaveState();
            body.focus({ preventScroll: true });
        }
        function exportNotebook() {
            if (!doc) return;
            const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/x-ipynb+json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = file;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        // ---- kernel ------------------------------------------------------------------------------------------------

        function start() {
            if (startPromise) return startPromise;
            if (startPending || !doc) return Promise.resolve();
            lastFailure = false;
            if (session?.status === 'idle') { setStatus(t('kernel_ready'), 'ok'); return Promise.resolve(); }
            if (session && session.status !== 'stopped') return Promise.reject(Error(session.error || t(session.status === 'starting' ? 'starting' : 'busy')));
            startPending = true;
            startPromise = (async () => {
                if (dirty) await save();
                const files = await selectFiles(project); if (!files || disposed) return;
                session = await api('/runtime', { method: 'POST', body: { operation: 'start', project_id: project, file, files, internet: false } });
                if (disposed) return;
                setStatus(t('starting'), 'busy');
                syncRuntime();
                applySession(earlySessions.get(session.id) || session);
            })().finally(() => { startPending = false; startPromise = null; });
            return startPromise;
        }
        // Resolves true with an idle kernel, false when the user cancelled the start.
        async function ensureKernel() {
            if (startPromise || !session || session.status === 'stopped') await start();
            if (disposed || !session || session.status === 'stopped') return false;
            if (session.status === 'idle') return true;
            if (session.status !== 'starting') throw Error(session.error || t('busy'));
            return new Promise((resolve, reject) => kernelWaiters.push({ resolve, reject }));
        }
        function settleKernelWaiters(error) {
            const waiting = kernelWaiters;
            kernelWaiters = [];
            waiting.forEach(waiter => (error ? waiter.reject(error) : waiter.resolve(!disposed)));
        }

        // ---- running -----------------------------------------------------------------------------------------------

        async function run(cell, mode) {
            if (mode === 'advance') advance(cell);
            if (cell.cell_type !== 'code') { cells.render(cell.id); return; }
            const reason = blocked('local');
            if (reason) throw Error(reason);
            await enqueue([cell]);
        }
        // Cells started while another one runs wait for their turn, as in Jupyter.
        function enqueue(list) {
            for (const cell of list) {
                if (queue.includes(cell) || running?.cell === cell) continue;
                queue.push(cell);
                cells.setRunning(cell.id, 'queued');
            }
            if (!pump) pump = Promise.resolve().then(drain);
            syncRuntime();
            return pump;
        }
        // A failure, an interrupt or a lost kernel empties the queue.
        async function drain() {
            try {
                if ((!session || session.status !== 'idle') && !await ensureKernel()) return;
                while (queue.length && !disposed) {
                    // A completion occupies the kernel for a moment.
                    await completing;
                    const cell = queue.shift();
                    if (cell && doc.cells.includes(cell)) await execute(cell);
                }
            } finally {
                pump = null;
                dropQueue();
                if (!disposed) syncRuntime();
            }
        }
        function dropQueue() {
            queue.splice(0).forEach(cell => cells.setRunning(cell.id, false));
        }
        // A changed cell takes no more output of its older text. The run itself goes on.
        function detachRun(cell) {
            if (running?.cell !== cell || running.detached) return;
            running.detached = true;
            setStatus(t('nb_run_detached'), 'warn');
        }
        // Shift+Enter: the next cell gets the focus; after the last one a new cell opens.
        function advance(cell) {
            const index = doc.cells.indexOf(cell);
            cells.render(cell.id);
            const next = doc.cells[index + 1];
            if (next) cells.focus(next.id, 'command');
            else if (!blocked('write')) insert('code', index + 1);
        }
        async function execute(cell) {
            if (running || pendingCommand) throw Error(t('busy'));
            if (!session || session.status !== 'idle') throw Error(t('start_kernel_first'));
            const edits = editsOf(cell), epoch = runtimeEpoch, sessionID = session.id;
            earlyEvents.clear(); earlyBytes = 0; lastFailure = false;
            pendingCommand = true; executing = true; let response, runRevision;
            cells.setRunning(cell.id, 'running'); syncRuntime();
            try {
                // A save that is already on its way may hold an older text of this cell.
                if (savePending) await savePending;
                if (dirty) await save();
                if (disposed || !doc.cells.includes(cell) || editsOf(cell) !== edits) throw Error(t('unsaved'));
                if (epoch !== runtimeEpoch || session?.id !== sessionID || session.status !== 'idle') throw Error(t('state_lost'));
                runRevision = revision;
                response = await api('/runtime', { method: 'POST', body: { operation: 'execute', session_id: session.id, revision: runRevision, cell_id: cell.id } });
                if (epoch !== runtimeEpoch || session?.id !== sessionID || !response.execution_id) throw Error(t('state_lost'));
            } catch (error) {
                pendingCommand = false;
                executing = false;
                earlyEvents.clear();
                cells.setRunning(cell.id, false);
                syncRuntime();
                throw error;
            }
            if (disposed) {
                pendingCommand = false;
                earlyEvents.clear();
                return;
            }
            const promise = new Promise((resolve, reject) => {
                running = { id: response.execution_id, cell, revision: runRevision, output: {}, detached: editsOf(cell) !== edits, resolve, reject };
            });
            if (!running.detached) {
                cell.outputs = [];
                cell.execution_count = null;
                contentVersion++;
                dirty = true;
                draft();
                syncSaveState();
                cells.sync(cell);
            }
            cells.setRunning(cell.id, 'running');
            session.status = 'busy';
            setStatus(t('running_local'), 'busy');
            pendingCommand = false;
            syncRuntime();
            drainEarly(response.execution_id);
            return promise;
        }
        async function runAll() {
            if (!doc) return;
            if (running || pump) throw Error(t('busy'));
            doc.cells.filter(cell => cell.cell_type === 'markdown').forEach(cell => cells.render(cell.id));
            await enqueue(doc.cells.filter(cell => cell.cell_type === 'code'));
        }
        async function restartAndRunAll() {
            await restart();
            await pump?.catch(() => {});
            if (kernelLive()) await runAll();
        }
        // The user ends the run: what follows is no failure of the cell.
        async function endRun(operation) {
            const ended = running;
            dropQueue();
            if (ended) ended.interrupted = true;
            try {
                return await api('/runtime', { method: 'POST', body: { operation, session_id: session.id } });
            } catch (error) {
                if (ended) ended.interrupted = false;
                throw error;
            }
        }
        async function interrupt() {
            if (session) await endRun('interrupt');
        }
        async function stop() {
            if (!session || startPending) return;
            const sessionID = session.id;
            stopButton.disabled = true;
            try {
                await endRun('stop');
                if (session?.id === sessionID && session.status !== 'stopped') applySession({ ...session, status: 'stopped' });
            } finally { syncRuntime(); }
        }
        async function restart() {
            if (!session) return start();
            if (startPending) return;
            startPending = true;
            try {
                session = await endRun('restart');
                // The stop event of the old session may arrive late, and then it no longer matches.
                if (running) loseExecution('state_lost');
                applySession(earlySessions.get(session.id) || session);
                setStatus(t('state_lost') + (session.status === 'idle' ? ' ' + t('kernel_ready') : ''), 'warn');
                syncRuntime();
            } finally { startPending = false; }
        }
        function complete(context) {
            if (!session || session.status !== 'idle' || running || pendingCommand || pump) return null;
            if (!context.explicit && !context.matchBefore(/[\w.]$/)) return null;
            const request = requestCompletion(context);
            completing = request;
            return request;
        }
        async function requestCompletion(context) {
            const code = context.state.doc.toString();
            pendingCommand = true;
            earlyBytes = 0;
            earlyEvents.clear();
            let result;
            try {
                const cursor = [...code.slice(0, context.pos)].length;
                result = await api('/runtime', { method: 'POST', body: { operation: 'complete', session_id: session.id, code, cursor } });
            } catch (_) {
                pendingCommand = false;
                earlyEvents.clear();
                syncRuntime();
                return null;
            }
            if (disposed) {
                pendingCommand = false;
                earlyEvents.clear();
                return null;
            }
            return new Promise(resolve => {
                const timer = setTimeout(() => {
                    completionWaiters.delete(result.execution_id);
                    resolve(null);
                }, COMPLETION_PATIENCE);
                completionWaiters.set(result.execution_id, { resolve, timer, code });
                pendingCommand = false;
                syncRuntime();
                drainEarly(result.execution_id);
            });
        }

        // ---- events ------------------------------------------------------------------------------------------------

        function connectEvents() {
            if (eventSource) return;
            eventSource = options.events || new EventSource('/api/kaggle/events');
            const listen = (kind, listener) => {
                eventSource.addEventListener(kind, listener);
                subscriptions.push(() => eventSource.removeEventListener?.(kind, listener));
            };
            listen('session', event => applySession(JSON.parse(event.data)));
            listen('cell', event => handleCell(JSON.parse(event.data), event.data.length));
            listen('reset', () => {
                loseExecution('output_limited');
                setStatus(t('output_limited'), 'warn');
                const sessionID = session?.id;
                lastFailure = true;
                if (sessionID) api('/runtime', { method: 'POST', body: { operation: 'sessions' } }).then(all => {
                    if (disposed || session?.id !== sessionID) return;
                    applySession(all.find(s => s.id === sessionID) || { ...session, status: 'stopped' });
                }).catch(showError);
            });
            listen('error', () => {
                if (lastFailure) return;
                reconnecting = true;
                setStatus(t('reconnecting'), 'warn');
            });
            listen('open', () => {
                if (!reconnecting) return;
                reconnecting = false;
                if (state.textContent !== t('reconnecting')) return;
                if (running) setStatus(t('running_local'), 'busy');
                else setStatus(t(dirty ? 'unsaved' : session?.status === 'idle' ? 'kernel_ready' : 'saved'), dirty ? 'info' : 'ok');
            });
        }
        function loseExecution(reason) {
            dropQueue(); runtimeEpoch++; earlyEvents.clear();
            if (running) {
                const lost = running;
                running = null;
                cells.setRunning(lost.cell.id, false);
                if (lost.interrupted) lost.resolve();
                else lost.reject(Error(t(reason)));
            }
            executing = false; syncRuntime();
        }
        function applySession(value) {
            if (value.project_id !== project || value.file !== file || disposed) return;
            earlySessions.set(value.id, value);
            if (earlySessions.size > 32) earlySessions.delete(earlySessions.keys().next().value);
            if (!session || value.id !== session.id) return;
            session = value; syncRuntime();
            if (value.status === 'idle') {
                if (!lastFailure && !pendingCommand && !running) setStatus(dirty ? t('unsaved') : t('kernel_ready'), dirty ? 'info' : 'ok');
                settleKernelWaiters();
            }
            if (['stopped', 'stopping', 'error'].includes(value.status)) {
                loseExecution('state_lost');
                setStatus(t(value.status === 'stopping' ? 'state_cancel_requested' : 'state_lost') + (value.error ? ' ' + value.error : ''), 'warn');
                settleKernelWaiters(Error(value.error || t('state_lost')));
            }
        }
        // Keep completion separate from the bounded output queue. The HTTP
        // reply selects the execution to drain; never replay a command.
        function bufferEarly(value, size) {
            const key = value.execution_id;
            let group = earlyEvents.get(key);
            if (!group) {
                if (earlyEvents.size >= 8) earlyEvents.delete(earlyEvents.keys().next().value);
                group = { messages: [] }; earlyEvents.set(key, group);
            }
            if (['completion', 'done', 'error'].includes(value.kind)) group.terminal = value;
            else if (group.messages.length < 256 && earlyBytes + size <= 5 * 1024 * 1024) {
                earlyBytes += size; group.messages.push(value);
            } else {
                group.limited = true;
                if (value.output_type === 'error' || value.kind === 'timeout') group.failure = value;
            }
        }
        function drainEarly(key) {
            const group = earlyEvents.get(key);
            earlyEvents.clear(); earlyBytes = 0;
            if (!group) return;
            group.messages.forEach(value => handleCell(value));
            if (group.limited && running) {
                handleCell({ kind: 'truncated', execution_id: key, session_id: session.id, cell_id: running.cell.id, revision: running.revision });
            }
            if (group.failure) handleCell(group.failure);
            if (group.terminal) handleCell(group.terminal);
        }
        // The first change in a frame is drawn at once, the rest of a burst together with the next frame.
        function flushOutputs() {
            stale.forEach(cell => cells.sync(cell));
            stale.clear();
        }
        function drawOutputs(changed, urgent) {
            changed.forEach(cell => stale.add(cell));
            if (urgent || !frame) flushOutputs();
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; flushOutputs(); });
        }
        function handleCell(value, size = 0) {
            if (disposed || !session || value.session_id !== session.id || !value.execution_id) return;
            const waiter = completionWaiters.get(value.execution_id);
            if (waiter && value.kind === 'completion') {
                clearTimeout(waiter.timer); completionWaiters.delete(value.execution_id);
                const from = [...waiter.code].slice(0, value.content.cursor_start).join('').length;
                const matches = value.content.matches || [];
                waiter.resolve({ from, options: matches.map(label => ({ label, type: 'variable' })) });
                return;
            }
            if (pendingCommand) { bufferEarly(value, size); return; }
            if (!running || value.execution_id !== running.id) return;
            if ((value.cell_id && value.cell_id !== running.cell.id) || (value.revision && value.revision !== running.revision)) return;
            if (value.kind === 'done' || value.kind === 'error') {
                const finished = running; running = null; executing = false;
                flushOutputs();
                session.status = 'idle'; cells.setRunning(finished.cell.id, false); syncRuntime();
                lastFailure = !!finished.failed || value.kind === 'error';
                // The cell itself shows the KeyboardInterrupt; the user asked for it.
                if (lastFailure && finished.interrupted) { setStatus(t('nb_interrupted'), 'info'); finished.resolve(); }
                else if (lastFailure) finished.reject(Error(t('execution_failed')));
                else { setStatus(t('unsaved'), 'info'); finished.resolve(); }
                return;
            }
            if (value.revision !== running.revision || value.cell_id !== running.cell.id) return;
            const cell = running.cell, content = value.content || {};
            if (value.output_type === 'error' || value.kind === 'timeout') running.failed = true;
            if (value.kind === 'truncated' || value.kind === 'timeout') dropQueue();
            if (running.detached) return;
            let changed;
            if (value.output_type === 'execute_input') { cell.execution_count = content.execution_count; changed = [cell]; }
            else if (value.kind === 'output') changed = model.applyOutput(doc, cell, value.output_type, content, running.output);
            else if (value.kind === 'truncated' || value.kind === 'timeout') {
                const text = t(value.kind === 'timeout' ? 'cell_timed_out' : 'output_limited') + '\n';
                changed = model.applyOutput(doc, cell, 'stream', { name: 'stderr', text }, running.output);
            } else return;
            if (!changed.length) return;
            contentVersion++;
            dirty = true;
            draft();
            syncSaveState();
            drawOutputs(changed, value.output_type === 'error' || value.kind !== 'output');
        }

        // ---- menu and keys -----------------------------------------------------------------------------------------

        // New cells from the menu go below the selected one.
        function insertionPoint() {
            const index = doc.cells.findIndex(cell => cell.id === cells.selected());
            return index < 0 ? doc.cells.length : index + 1;
        }
        function toggleLines() {
            const shown = root.classList.toggle('has-lines');
            try { localStorage.setItem(LINES_KEY, shown ? '1' : ''); } catch (_) {}
        }
        function openMenu() {
            if (!doc) return;
            const write = blocked('write');
            const local = blocked('local');
            const live = kernelLive();
            kit.menu(menuButton, [
                { key: 'save', icon: 'save', action: 'save', reason: write, run: () => save().catch(showError) },
                { key: 'export', icon: 'down', action: 'export', run: exportNotebook },
                { key: 'add_code', icon: 'plus', action: 'add_code', reason: write, run: () => insert('code', insertionPoint()) },
                { key: 'add_markdown', icon: 'plus', action: 'add_markdown', reason: write, run: () => insert('markdown', insertionPoint()) },
                { key: 'nb_clear_all_outputs', icon: 'close', action: 'clear_all', reason: write, run: clearAllOutputs },
                { key: 'nb_restart_run_all', icon: 'refresh', action: 'restart_run_all', reason: local, run: () => restartAndRunAll().catch(showError) },
                live ? { key: 'restart', icon: 'restart', reason: local, run: () => restart().catch(showError) } : null,
                executing ? { key: 'interrupt', icon: 'stop', run: () => interrupt().catch(showError) } : null,
                live ? { key: 'stop_kernel', icon: 'power', run: () => stop().catch(showError) } : null,
                { key: root.classList.contains('has-lines') ? 'nb_hide_line_numbers' : 'nb_show_line_numbers', icon: 'filter', action: 'line_numbers', run: toggleLines },
                { key: 'nb_shortcuts', icon: 'info', action: 'shortcuts', run: showShortcuts }
            ]);
        }
        function showShortcuts() {
            const rows = [['Shift + Enter', 'nb_sc_run_advance'], ['Ctrl/⌘ + Enter', 'nb_sc_run'], ['Ctrl/⌘ + S', 'save'], ['Esc', 'nb_sc_leave'], ['Enter', 'nb_sc_edit'],
                ['↑ ↓  /  K J', 'nb_sc_select'], ['A  /  B', 'nb_sc_insert'], ['D D', 'remove_cell'], ['Z', 'nb_sc_undo'], ['M  /  Y', 'nb_sc_type'], ['?', 'nb_shortcuts']];
            kit.dialog({
                title: t('nb_shortcuts'),
                body: h('dl', { class: 'kg-shortcuts' }, rows.map(([keys, key]) => h('div', null, h('dt', null, h('kbd', { text: keys })), h('dd', { text: t(key) }))))
            });
        }
        root.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                event.preventDefault();
                const reason = blocked('write');
                if (reason) showError(Error(reason));
                else save().catch(showError);
                return;
            }
            if (event.defaultPrevented || event.target.closest('.cm-editor, textarea, input, select, dialog, .kg-menu')) return;
            const inCell = event.target.classList.contains('kg-cell');
            if (event.key === 'Escape') {
                event.preventDefault();
                // From a cell the first press only leaves the cell, the next one the notebook.
                if (inCell) body.focus({ preventScroll: true });
                else options.exit?.();
                return;
            }
            if (event.ctrlKey || event.metaKey || event.altKey || !doc) return;
            if (event.key === '?') { event.preventDefault(); showShortcuts(); }
            else if (event.key.toLowerCase() === 'z' && inCell) { event.preventDefault(); undoRemove(); }
        });
        body.tabIndex = -1;
        try { root.classList.toggle('has-lines', !!localStorage.getItem(LINES_KEY)); } catch (_) {}

        // Frames of HTML outputs copy the theme colours, so they are drawn again after a theme change.
        const themeObserver = new MutationObserver(() => outputs.retheme());
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'data-fruity-mode', 'data-accent'] });
        syncSaveState();
        syncRuntime();

        const instance = {
            dispose() {
                if (disposed) return;
                window.removeEventListener('pagehide', flushDraft);
                flushDraft();
                disposed = true;
                queue.length = 0;
                cancelAnimationFrame(frame);
                stale.clear();
                themeObserver.disconnect();
                subscriptions.forEach(unsubscribe => unsubscribe());
                if (!options.events) eventSource?.close();
                cells.discard(trash?.view);
                trash = null;
                cells.dispose();
                outputs.dispose();
                undoToast?.dismiss();
                completionWaiters.forEach(w => { clearTimeout(w.timer); w.resolve(null); });
                completionWaiters.clear();
                settleKernelWaiters();
                if (running) { running.reject(Error(t('window_closed'))); running = null; }
                ownKit?.dispose();
            },
            save
        };
        await load();
        return instance;
    };
})();

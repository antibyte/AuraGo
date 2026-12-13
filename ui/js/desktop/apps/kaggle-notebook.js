(function () {
    'use strict';
    let mirror;
    const copy = value => JSON.parse(JSON.stringify(value));
    const source = cell => Array.isArray(cell.source) ? cell.source.join('') : String(cell.source || '');
    const id = () => crypto.randomUUID().replaceAll('-', '');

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
    function normalizeCells(doc, cellIDs) {
        if (doc?.nbformat !== 4 || !Array.isArray(doc.cells) || doc.cells.length > 10000) return false;
        const ids = new Set();
        for (const cell of doc.cells) {
            if (!cell?.cell_type || typeof cell.cell_type !== 'string') return false;
            if (cell.source !== undefined && typeof cell.source !== 'string' && !(Array.isArray(cell.source) && cell.source.every(s => typeof s === 'string'))) return false;
            if (cell.outputs !== undefined && (!Array.isArray(cell.outputs) || cell.outputs.some(out => !out?.output_type || (out.traceback && !Array.isArray(out.traceback))))) return false;
            if (cell.id === undefined || cell.id === '' || cell.id === null) continue;
            if (typeof cell.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(cell.id) || ids.has(cell.id)) return false;
            ids.add(cell.id);
        }
        doc.cells.forEach((cell, index) => {
            if (cell.id) return;
            const base = 'cell-' + index;
            cell.id = base;
            for (let suffix = 1; ids.has(cell.id); suffix++) cell.id = base + '-' + suffix;
            ids.add(cell.id);
        });
        return !cellIDs || (cellIDs.length === doc.cells.length && doc.cells.every((cell, index) => cell.id === cellIDs[index]));
    }

    window.KaggleNotebook = async function (host, options) {
        const { api, t, project, file, windowId, notify } = options;
        let doc, revision, session, disposed = false, dirty = false, generation = 0, contentVersion = 0, running = null;
        let restoredDraft = null, draftTimer, lastDraft, draftSequence = 0, useDatabase = false;
        let editorViews = [], eventSource, savePending = null, runAllStopped = false;
        let interruptButton, runAllButton, stopButton, executing = false, runtimeEpoch = 0, lastFailure = false;
        const completionWaiters = new Map();
        const earlyEvents = new Map(), subscriptions = [];
        let pendingCommand = false, startPending = false, earlyBytes = 0;
        const earlySessions = new Map();
        const editorThemes = new Map();
        const lightTheme = () => document.body.dataset.scheme === 'light' || document.body.dataset.theme === 'fruity';
        const themeObserver = new MutationObserver(() => {
            editorThemes.forEach((theme, view) => view.dispatch({ effects: theme.reconfigure(lightTheme() ? [] : mirror.oneDark) }));
        });
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme'] });
        const prefix = 'aurago.kaggle.draft.' + project + '.' + file + '.';
        const draftKey = prefix + windowId + '.' + id();
        const path = '/projects/' + encodeURIComponent(project) + '/notebooks/' + encodeURIComponent(file);
        const endpoint = suffix => '/api/kaggle' + suffix;
        const root = document.createElement('section'); root.className = 'kg-notebook'; host.replaceChildren(root);
        const toolbar = document.createElement('div'); toolbar.className = 'kg-toolbar'; root.append(toolbar);
        const titleBar = document.createElement('div'); titleBar.className = 'kg-toolbar-title';
        // The way back leads the toolbar, so it stays the first stop for the keyboard.
        button('back', () => options.exit?.(), titleBar, 'quiet');
        const label = document.createElement('strong'); label.textContent = file; titleBar.append(label);
        const projectTag = document.createElement('span'); projectTag.className = 'kg-toolbar-project'; projectTag.textContent = t('project') + ' · ' + (options.projectTitle || project); titleBar.append(projectTag);
        const dirtyChip = document.createElement('span'); dirtyChip.className = 'kg-chip'; dirtyChip.dataset.tone = 'warn'; dirtyChip.hidden = true;
        const dirtyDot = document.createElement('span'); dirtyDot.className = 'kg-dot'; dirtyChip.append(dirtyDot);
        dirtyChip.setAttribute('aria-label', t('unsaved')); dirtyChip.title = t('unsaved'); titleBar.append(dirtyChip);
        const kernelChip = document.createElement('span'); kernelChip.className = 'kg-chip'; kernelChip.dataset.tone = 'muted'; kernelChip.title = t('kernel'); titleBar.append(kernelChip);
        const documentGroup = document.createElement('div'); documentGroup.className = 'kg-toolbar-group';
        const runtimeGroup = document.createElement('div'); runtimeGroup.className = 'kg-toolbar-group';
        const remoteGroup = document.createElement('div'); remoteGroup.className = 'kg-toolbar-group';
        toolbar.append(titleBar, documentGroup, runtimeGroup, remoteGroup);
        const state = document.createElement('p'); state.className = 'kg-state'; state.setAttribute('role', 'status'); root.append(state);
        const warning = document.createElement('p'); warning.className = 'kg-error'; warning.setAttribute('role', 'alert');
        warning.textContent = t('draft_storage_full'); warning.hidden = true; root.append(warning);
        const cells = document.createElement('div'); cells.className = 'kg-cells'; root.append(cells);
        function button(key, action, parent = toolbar, variant) { const b = document.createElement('button'); b.type = 'button'; b.textContent = t(key); b.dataset.action = key; b.title = t(key); if (variant) b.classList.add('kg-btn-' + variant); const local = ['local', 'run_all', 'restart', 'run_cell'].includes(key); const grant = local ? 'local' : key === 'kaggle_run' ? 'execute' : ['save', 'add_code', 'add_markdown', 'up', 'down', 'remove_cell'].includes(key) ? 'write' : ''; const reason = grant ? options.unavailable?.({ grant }) : ''; if (reason) { b.disabled = true; b.title = reason; b.dataset.blocked = 'true'; } b.addEventListener('click', () => Promise.resolve(action()).catch(showError)); parent.append(b); return b; }
        function setStatus(value, tone = 'info') { if (disposed) return; state.textContent = value; state.dataset.tone = tone; state.setAttribute('role', 'status'); state.classList.remove('kg-error'); }
        function showError(error) { if (disposed) return; state.textContent = t('error') + ': ' + error.message; state.dataset.tone = 'error'; state.setAttribute('role', 'alert'); state.classList.add('kg-error'); }
        function syncRuntime() {
            const busy = !!running || pendingCommand || session?.status === 'busy';
            if (stopButton) stopButton.disabled = !session || session.status === 'stopped' || session.status === 'stopping';
            if (interruptButton) interruptButton.disabled = interruptButton.dataset.blocked === 'true' || !executing;
            if (runAllButton) runAllButton.disabled = runAllButton.dataset.blocked === 'true' || busy;
        }
        function syncKernelChip() {
            if (!session) { kernelChip.dataset.tone = 'muted'; kernelChip.textContent = t('kernel'); return; }
            if (session.status === 'idle') { kernelChip.dataset.tone = 'ok'; kernelChip.textContent = t('kernel_ready'); return; }
            if (session.status === 'starting') { kernelChip.dataset.tone = 'busy'; kernelChip.textContent = t('starting'); return; }
            if (session.status === 'stopped' || session.status === 'stopping') { kernelChip.dataset.tone = 'muted'; kernelChip.textContent = t('kernel'); return; }
            kernelChip.dataset.tone = 'busy'; kernelChip.textContent = t('running_local');
        }
        function markRunning(cellId, isRunning) {
            const article = cells.querySelector('[data-cell-id="' + cellId + '"]');
            if (!article) return;
            article.dataset.running = isRunning ? 'true' : 'false';
            article.setAttribute('aria-busy', isRunning ? 'true' : 'false');
            const badge = article.querySelector('.kg-cell-running');
            if (badge) badge.hidden = !isRunning;
            const run = article.querySelector('[data-action="run_cell"]');
            if (run && run.dataset.blocked !== 'true') run.disabled = isRunning;
        }
        function draft() {
            clearTimeout(draftTimer);
            draftTimer = setTimeout(flushDraft, 220);
        }
        function persistedDraft(seq) {
            if (seq !== draftSequence) return;
            warning.hidden = true;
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
                } catch (_) { warning.hidden = false; }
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
            }).catch(() => { warning.hidden = false; });
        }
        async function recoverDraft() {
            let stored;
            const consider = (key, raw, db) => {
                try {
                    const value = JSON.parse(raw);
                    if (!value?.dirty || (value.file && value.file !== file) || !value.revision || (stored && stored.at >= value.at)) return;
                    if (!normalizeCells(value.doc)) return;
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
        function edited() { runAllStopped = true; dirty = true; generation++; contentVersion++; draft(); setStatus(t('unsaved'), 'warn'); dirtyChip.hidden = false; }
        async function load() {
            const loaded = await api(path); if (disposed || options.isClosed?.()) return;
            doc = loaded.content; revision = loaded.revision;
            const stored = await recoverDraft();
            if (disposed || options.isClosed?.()) return;
            if (stored) { doc = stored.doc; revision = stored.revision; dirty = true; dirtyChip.hidden = false; setStatus(t('draft_restored'), 'warn'); }
            else setStatus(t('saved'), 'ok');
            if (!normalizeCells(doc, stored ? null : loaded.cell_ids)) throw Error(t('load_failed'));
            window.addEventListener('pagehide', flushDraft);
            try { mirror = mirror || await import('/js/vendor/codemirror-bundle.esm.js'); } catch (_) { setStatus(t('editor_fallback'), 'warn'); }
            if (disposed || options.isClosed?.()) { window.removeEventListener('pagehide', flushDraft); return; }
            renderCells(); connectEvents();
            const sessions = await api('/runtime', { method: 'POST', body: { operation: 'sessions' } });
            session = sessions.find(s => s.project_id === project && s.file === file && s.status !== 'stopped');
            syncKernelChip(); syncRuntime();
            if (session) applySession(earlySessions.get(session.id) || session);
        }
        function outputHeader(box, label, kind, value) {
            const head = document.createElement('div'); head.className = 'kg-output-head';
            const tag = document.createElement('span'); tag.className = 'kg-badge'; tag.dataset.kind = kind; tag.textContent = label; head.append(tag);
            if (typeof value === 'string' && value) {
                const copyButton = document.createElement('button'); copyButton.type = 'button'; copyButton.className = 'kg-btn-quiet kg-output-copy'; copyButton.textContent = t('copy_output'); copyButton.title = t('copy_output'); copyButton.setAttribute('aria-label', t('copy_output'));
                copyButton.addEventListener('click', async () => { try { if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(value); copyButton.textContent = t('copied'); copyButton.dataset.confirmed = 'true'; setTimeout(() => { copyButton.textContent = t('copy_output'); delete copyButton.dataset.confirmed; }, 1600); } catch (_) {} });
                head.append(copyButton);
            }
            box.append(head);
        }
        function output(parent, out) {
            const box = document.createElement('div'); box.className = 'kg-output'; parent.append(box);
            if (out.output_type === 'stream') { const stream = Array.isArray(out.text) ? out.text.join('') : out.text || ''; outputHeader(box, out.name === 'stderr' ? t('stderr') : t('stdout'), out.name === 'stderr' ? 'error' : 'code', stream); const pre = document.createElement('pre'); pre.textContent = stream; box.append(pre); return; }
            if (out.output_type === 'error') { const trace = (out.traceback || [out.ename + ': ' + out.evalue]).join('\n').replace(/\x1b\[[0-9;]*m/g, ''); outputHeader(box, t('stderr'), 'error', trace); const pre = document.createElement('pre'); pre.textContent = trace; box.append(pre); return; }
            const data = out.data || {};
            for (const mime of ['image/png', 'image/jpeg']) if (typeof data[mime] === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(data[mime]) && data[mime].length < 2 * 1024 * 1024) { const img = document.createElement('img'); img.alt = t('cell_output'); img.src = 'data:' + mime + ';base64,' + data[mime].replace(/\s/g, ''); box.append(img); return; }
            if (data['text/html'] && window.DOMPurify) {
                const html = Array.isArray(data['text/html']) ? data['text/html'].join('') : data['text/html'];
                const frame = document.createElement('iframe'); frame.className = 'kg-html-output'; frame.setAttribute('sandbox', ''); frame.title = t('cell_output');
                const cleaned = window.DOMPurify.sanitize(html, { ALLOWED_TAGS: ['div', 'span', 'p', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'b', 'strong', 'em', 'i', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'br', 'hr'], ALLOWED_ATTR: ['colspan', 'rowspan'] });
                outputHeader(box, t('cell_output'), 'code', html);
                frame.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>body{font:14px system-ui;color:#253042}table{border-collapse:collapse}td,th{border:1px solid #ccd1da;padding:6px}pre{white-space:pre-wrap}</style>' + cleaned; box.append(frame); return;
            }
            const pre = document.createElement('pre'); const plain = data['text/plain']; const stream = Array.isArray(plain) ? plain.join('') : plain || t('inert_output'); outputHeader(box, t('cell_output'), 'code', stream); pre.textContent = stream; box.append(pre);
        }
        function renderOutputs(cell, parent, appended) {
            if (appended) output(parent, appended);
            else { parent.replaceChildren(); (cell.outputs || []).forEach(out => output(parent, out)); }
            const article = parent.closest('.kg-cell');
            const clear = article?.querySelector('[data-action="clear_output"]');
            if (clear) clear.hidden = !cell.outputs?.length;
            const count = article?.querySelector('.kg-execution-count');
            if (count) count.textContent = cell.execution_count == null ? '' : '[' + cell.execution_count + ']';
        }
        function focusTarget(key) {
            if (!key) return;
            const target = cells.querySelector('[data-focus="' + key + '"]');
            if (target) { target.focus({ preventScroll: true }); return; }
            cells.querySelector('[data-cell-id] .cm-content, [data-cell-id] textarea')?.focus({ preventScroll: true });
        }
        function focusCell(cellId) {
            const article = cells.querySelector('[data-cell-id="' + cellId + '"]');
            article?.querySelector('.cm-content, textarea')?.focus({ preventScroll: true });
        }
        function renderCells(focus) {
            editorViews.forEach(v => v.destroy()); editorViews = []; editorThemes.clear(); cells.replaceChildren();
            if (!doc.cells.length) {
                const empty = document.createElement('div'); empty.className = 'kg-empty';
                const hint = document.createElement('p'); hint.className = 'kg-empty-title'; hint.textContent = t('empty_notebook'); empty.append(hint);
                button('add_code', () => add('code'), empty, 'primary');
                cells.append(empty);
                return;
            }
            doc.cells.forEach((cell, index) => {
                const article = document.createElement('article'); article.className = 'kg-cell'; article.dataset.cellId = cell.id;
                const top = document.createElement('div'); top.className = 'kg-cell-toolbar'; article.append(top);
                const title = document.createElement('span'); title.className = 'kg-cell-title';
                const badge = document.createElement('span'); badge.className = 'kg-badge'; badge.dataset.kind = cell.cell_type === 'code' ? 'code' : 'markdown'; badge.textContent = cell.cell_type === 'code' ? 'Python' : 'Markdown';
                const position = document.createElement('span'); position.textContent = String(index + 1);
                title.append(badge, position);
                if (cell.cell_type === 'code') { const count = document.createElement('span'); count.className = 'kg-execution-count'; title.append(count); }
                const runningBadge = document.createElement('span'); runningBadge.className = 'kg-badge kg-cell-running'; runningBadge.dataset.kind = 'running'; runningBadge.textContent = t('cell_running'); runningBadge.hidden = true; title.append(runningBadge);
                top.append(title);
                const cellLabel = (cell.cell_type === 'code' ? 'Python' : 'Markdown') + ' · ' + (index + 1);
                if (cell.cell_type === 'code') button('run_cell', () => run(cell), top, 'primary');
                const up = button('up', () => move(index, -1), top, 'quiet'); up.dataset.focus = cell.id + ':up';
                const down = button('down', () => move(index, 1), top, 'quiet'); down.dataset.focus = cell.id + ':down';
                if (cell.cell_type === 'code' || cell.outputs?.length) button('clear_output', () => clearOutputs(cell), top, 'quiet');
                const remove = button('remove_cell', () => removeCell(index), top, 'quiet'); remove.dataset.focus = cell.id + ':remove';
                const editor = document.createElement('div'); editor.className = 'kg-cell-editor'; article.append(editor);
                const change = value => { cell.source = Array.isArray(cell.source) ? value.split(/(?<=\n)/) : value; edited(); };
                if (mirror) {
                    const theme = new mirror.Compartment();
                    const extensions = [mirror.lineNumbers(), mirror.history(), mirror.EditorView.contentAttributes.of({ 'aria-label': cellLabel }), mirror.keymap.of([...mirror.defaultKeymap, ...mirror.historyKeymap, mirror.indentWithTab, { key: 'Shift-Enter', run: () => { run(cell).catch(showError); return true; } }]), cell.cell_type === 'code' ? mirror.python() : mirror.markdown(), mirror.syntaxHighlighting(mirror.defaultHighlightStyle), mirror.EditorView.updateListener.of(update => { if (update.docChanged) change(update.state.doc.toString()); }), mirror.autocompletion({ override: cell.cell_type === 'code' ? [complete] : undefined }), mirror.EditorView.lineWrapping];
                    extensions.push(theme.of(lightTheme() ? [] : mirror.oneDark));
                    const view = new mirror.EditorView({ parent: editor, state: mirror.EditorState.create({ doc: source(cell), extensions }) });
                    editorViews.push(view); editorThemes.set(view, theme);
                } else { const input = document.createElement('textarea'); input.value = source(cell); input.setAttribute('aria-label', cellLabel); input.addEventListener('input', () => change(input.value)); editor.append(input); }
                const outputs = document.createElement('div'); outputs.className = 'kg-outputs'; article.append(outputs); renderOutputs(cell, outputs); cells.append(article);
            });
            if (running) markRunning(running.cell.id, true);
            if (focus) focusTarget(focus);
        }
        function add(kind) { const cell = { id: id(), cell_type: kind, metadata: {}, source: '' }; if (kind === 'code') Object.assign(cell, { execution_count: null, outputs: [] }); doc.cells.push(cell); edited(); renderCells(); focusCell(cell.id); }
        function move(index, delta) { const target = index + delta; if (target < 0 || target >= doc.cells.length) return; const moved = doc.cells[target].id; [doc.cells[index], doc.cells[target]] = [doc.cells[target], doc.cells[index]]; edited(); renderCells(); focusTarget(moved + ':' + (delta < 0 ? 'up' : 'down')); }
        function removeCell(index) { doc.cells.splice(index, 1); edited(); renderCells(); const next = doc.cells[index] || doc.cells[index - 1]; if (next) focusTarget(next.id + ':down'); else cells.querySelector('.kg-empty button')?.focus({ preventScroll: true }); }
        async function save() {
            if (savePending) return savePending;
            const savedVersion = contentVersion, snapshot = copy(doc);
            savePending = api(path, { method: 'PUT', headers: { 'If-Match': '"' + revision + '"' }, body: snapshot }).then(result => {
                revision = result.revision;
                // Retire only the exact recovered draft. Another window may have
                // advanced its own draft while this save was in flight.
                retireDraft(restoredDraft);
                restoredDraft = null;
                if (contentVersion === savedVersion) { dirty = false; draftSequence++; clearTimeout(draftTimer); warning.hidden = true; retireDraft(lastDraft); lastDraft = null; setStatus(t('saved'), 'ok'); dirtyChip.hidden = true; }
                else { dirty = true; flushDraft(); setStatus(t('unsaved'), 'warn'); dirtyChip.hidden = false; }
                return result;
            }).catch(error => { flushDraft(); throw error; }).finally(() => { savePending = null; });
            return savePending;
        }
        async function start() {
            if (startPending) return;
            lastFailure = false;
            if (session?.status === 'idle') { setStatus(t('kernel_ready'), 'ok'); return; }
            if (session && session.status !== 'stopped') throw Error(session.error || t(session.status === 'starting' ? 'starting' : 'busy'));
            startPending = true;
            try {
            if (dirty) await save();
            const files = await options.selectFiles(project); if (!files) return;
            session = await api('/runtime', { method: 'POST', body: { operation: 'start', project_id: project, file, files, internet: false } });
            setStatus(t('starting'), 'busy');
            syncKernelChip();
            applySession(earlySessions.get(session.id) || session);
            } finally { startPending = false; }
        }
        async function run(cell) {
            if (cell.cell_type !== 'code') return;
            if (running || pendingCommand) throw Error(t('busy'));
            if (!session || session.status !== 'idle') throw Error(t('start_kernel_first'));
            const runGeneration = generation, epoch = runtimeEpoch, sessionID = session.id;
            earlyEvents.clear(); earlyBytes = 0; lastFailure = false;
            pendingCommand = true; executing = true; let response, runRevision;
            markRunning(cell.id, true); syncRuntime();
            try {
                if (dirty) await save();
                if (disposed || dirty || generation !== runGeneration) throw Error(t('unsaved'));
                if (epoch !== runtimeEpoch || session?.id !== sessionID || session.status !== 'idle') throw Error(t('state_lost'));
                runRevision = revision;
                response = await api('/runtime', { method: 'POST', body: { operation: 'execute', session_id: session.id, revision: runRevision, cell_id: cell.id } });
                if (epoch !== runtimeEpoch || session?.id !== sessionID || !response.execution_id) throw Error(t('state_lost'));
            } catch (error) { pendingCommand = false; executing = false; earlyEvents.clear(); markRunning(cell.id, false); syncRuntime(); throw error; }
            if (disposed) { pendingCommand = false; earlyEvents.clear(); return; }
            const promise = new Promise((resolve, reject) => { running = { id: response.execution_id, cell, generation: runGeneration, revision: runRevision, resolve, reject }; });
            if (generation === runGeneration) { cell.outputs = []; cell.execution_count = null; contentVersion++; dirty = true; draft(); dirtyChip.hidden = false; const article = [...cells.children].find(c => c.dataset.cellId === cell.id); if (article) renderOutputs(cell, article.querySelector('.kg-outputs')); }
            markRunning(cell.id, true);
            session.status = 'busy'; syncKernelChip(); setStatus(t('running_local'), 'busy'); pendingCommand = false; syncRuntime(); drainEarly(response.execution_id); return promise;
        }
        async function runAll() { runAllStopped = false; for (const cell of [...doc.cells]) { if (runAllStopped || disposed) break; if (cell.cell_type === 'code') await run(cell); } }
        async function interrupt() { runAllStopped = true; if (session) await api('/runtime', { method: 'POST', body: { operation: 'interrupt', session_id: session.id } }); }
        async function stop() {
            if (!session || startPending) return;
            runAllStopped = true;
            const sessionID = session.id;
            stopButton.disabled = true;
            try {
                await api('/runtime', { method: 'POST', body: { operation: 'stop', session_id: sessionID } });
                if (session?.id === sessionID && session.status !== 'stopped') applySession({ ...session, status: 'stopped' });
            } finally { syncRuntime(); }
        }
        async function restart() {
            runAllStopped = true;
            if (!session) return start();
            if (startPending) return;
            startPending = true;
            try {
                session = await api('/runtime', { method: 'POST', body: { operation: 'restart', session_id: session.id } });
                syncKernelChip();
                applySession(earlySessions.get(session.id) || session);
                setStatus(t('state_lost') + (session.status === 'idle' ? ' ' + t('kernel_ready') : ''), 'warn');
            } finally { startPending = false; }
        }
        async function complete(context) {
            if (!session || session.status !== 'idle' || running || pendingCommand) return null;
            const code = context.state.doc.toString(); pendingCommand = true; earlyBytes = 0; earlyEvents.clear(); let result;
            try { result = await api('/runtime', { method: 'POST', body: { operation: 'complete', session_id: session.id, code, cursor: [...code.slice(0, context.pos)].length } }); } catch (_) { pendingCommand = false; earlyEvents.clear(); syncRuntime(); return null; }
            if (disposed) { pendingCommand = false; earlyEvents.clear(); return null; }
            return new Promise(resolve => { const timer = setTimeout(() => { completionWaiters.delete(result.execution_id); resolve(null); }, 12000); completionWaiters.set(result.execution_id, { resolve, timer, code }); pendingCommand = false; syncRuntime(); drainEarly(result.execution_id); });
        }
        function connectEvents() {
            eventSource = options.events || new EventSource(endpoint('/events'));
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
            listen('error', () => { if (!lastFailure) setStatus(t('reconnecting'), 'warn'); });
        }
        function loseExecution(reason) {
            runAllStopped = true; runtimeEpoch++; earlyEvents.clear();
            if (running) {
                markRunning(running.cell.id, false);
                running.reject(Error(t(reason))); running = null;
            }
            executing = false; syncRuntime();
        }
        function applySession(value) {
            if (value.project_id !== project || value.file !== file || disposed) return;
            earlySessions.set(value.id, value);
            if (earlySessions.size > 32) earlySessions.delete(earlySessions.keys().next().value);
            if (!session || value.id !== session.id) return;
            session = value; syncKernelChip(); syncRuntime();
            if (value.status === 'idle' && !lastFailure && !pendingCommand && !running) setStatus(dirty ? t('unsaved') : t('kernel_ready'), dirty ? 'warn' : 'ok');
            if (['stopped', 'stopping', 'error'].includes(value.status)) {
                loseExecution('state_lost');
                setStatus(t(value.status === 'stopping' ? 'state_cancel_requested' : 'state_lost') + (value.error ? ' ' + value.error : ''), 'warn');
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
                runAllStopped = true;
                handleCell({ kind: 'truncated', execution_id: key, session_id: session.id, cell_id: running.cell.id, revision: running.revision });
            }
            if (group.failure) handleCell(group.failure);
            if (group.terminal) handleCell(group.terminal);
        }
        function handleCell(value, size = 0) {
            if (disposed || !session || value.session_id !== session.id || !value.execution_id) return;
            const waiter = completionWaiters.get(value.execution_id);
            if (waiter && value.kind === 'completion') {
                clearTimeout(waiter.timer); completionWaiters.delete(value.execution_id);
                waiter.resolve({ from: [...waiter.code].slice(0, value.content.cursor_start).join('').length, options: (value.content.matches || []).map(label => ({ label, type: 'variable' })) }); return;
            }
            if (pendingCommand) { bufferEarly(value, size); return; }
            if (!running || value.execution_id !== running.id) return;
            if ((value.cell_id && value.cell_id !== running.cell.id) || (value.revision && value.revision !== running.revision)) return;
            if (value.kind === 'done' || value.kind === 'error') {
                const finished = running; running = null; executing = false;
                session.status = 'idle'; syncKernelChip(); syncRuntime(); markRunning(finished.cell.id, false);
                lastFailure = !!finished.failed || value.kind === 'error';
                if (lastFailure) { runAllStopped = true; finished.reject(Error(t('execution_failed'))); }
                else { setStatus(t('unsaved'), 'warn'); finished.resolve(); }
                return;
            }
            if (running.generation !== generation || value.revision !== running.revision || value.cell_id !== running.cell.id) return;
            const cell = running.cell, content = value.content || {};
            if (value.output_type === 'error' || value.kind === 'timeout') { running.failed = true; runAllStopped = true; }
            let appended;
            if (value.output_type === 'clear_output') cell.outputs = [];
            else if (value.output_type === 'execute_input') cell.execution_count = content.execution_count;
            else if (value.kind === 'output') {
                appended = copy(content);
                appended.output_type = value.output_type === 'update_display_data' ? 'display_data' : value.output_type;
                delete appended.transient;
            } else if (value.kind === 'truncated' || value.kind === 'timeout') {
                runAllStopped = true;
                appended = { output_type: 'stream', name: 'stderr', text: t(value.kind === 'timeout' ? 'cell_timed_out' : 'output_limited') };
            } else return;
            if (appended) cell.outputs.push(appended);
            contentVersion++; dirty = true; draft(); dirtyChip.hidden = false;
            const article = cells.querySelector('[data-cell-id="' + cell.id + '"]');
            if (article) renderOutputs(cell, article.querySelector('.kg-outputs'), appended);
        }
        function exportNotebook() { const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/x-ipynb+json' })); const link = document.createElement('a'); link.href = url; link.download = file; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
        function clearOutputs(cell) { cell.outputs = []; cell.execution_count = null; edited(); const article = cells.querySelector('[data-cell-id="' + cell.id + '"]'); if (!article) return; renderOutputs(cell, article.querySelector('.kg-outputs')); const action = article.querySelector('[data-action="clear_output"]'); if (action) action.hidden = true; }
        button('save', save, documentGroup, 'primary'); button('export', () => exportNotebook(), documentGroup);
        button('add_code', () => add('code'), documentGroup); button('add_markdown', () => add('markdown'), documentGroup);
        button('local', start, runtimeGroup); runAllButton = button('run_all', runAll, runtimeGroup); interruptButton = button('interrupt', interrupt, runtimeGroup); button('restart', restart, runtimeGroup); stopButton = button('stop_kernel', stop, runtimeGroup);
        button('kaggle_run', () => options.remote(copy(doc), revision), remoteGroup);
        syncRuntime();
        root.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save().catch(showError); return; }
            if (event.key === 'Escape' && !event.target.closest('.cm-editor, textarea, input, dialog')) { event.preventDefault(); options.exit?.(); }
        });
        const instance = { dispose() { if (disposed) return; window.removeEventListener('pagehide', flushDraft); flushDraft(); disposed = true; runAllStopped = true; themeObserver.disconnect(); subscriptions.forEach(unsubscribe => unsubscribe()); if (!options.events) eventSource?.close(); editorViews.forEach(v => v.destroy()); editorThemes.clear(); completionWaiters.forEach(w => { clearTimeout(w.timer); w.resolve(null); }); completionWaiters.clear(); if (running) { running.reject(Error(t('window_closed'))); running = null; } }, save };
        await load().catch(showError); return instance;
    };
})();

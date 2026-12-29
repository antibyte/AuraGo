    const fileDialogDefaultRoots = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Photos', 'Music', 'Videos', 'Apps', 'Widgets', 'Shared'];

    function mountDesktopDialog(overlay) {
        const mount = () => {
            // Above an open picker (a native modal dialog) only its own subtree is interactive.
            const pickers = document.querySelectorAll('dialog.vd-file-dialog-backdrop[open]');
            const picker = pickers.length ? pickers[pickers.length - 1] : null;
            const host = (picker && picker !== overlay && !picker.contains(overlay) ? picker : null) || document.fullscreenElement || document.body;
            if (overlay.parentElement === host) return;
            const focused = overlay.contains(document.activeElement) ? document.activeElement : null;
            host.appendChild(overlay);
            focused?.focus();
        };
        mount();
        document.addEventListener('fullscreenchange', mount);
        return () => document.removeEventListener('fullscreenchange', mount);
    }

    function fileDialogText(key, fallback, vars) {
        let value = '';
        if (typeof t === 'function') {
            try { value = t(key); } catch (_) { value = ''; }
        }
        if (!value || value === key) value = fallback || key;
        Object.entries(vars || {}).forEach(([name, replacement]) => {
            value = value.replaceAll('{{' + name + '}}', String(replacement == null ? '' : replacement));
        });
        return value;
    }

    function fileDialogEscape(value) {
        return typeof esc === 'function' ? esc(value) : String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[ch]));
    }

    function fileDialogNotify(message) {
        if (typeof showDesktopNotification === 'function') {
            showDesktopNotification({ title: fileDialogText('desktop.notification', 'Notification'), message });
        }
    }

    function normalizeFileDialogPath(path) {
        return String(path || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/').replace(/\/+$/, '');
    }

    function fileDialogJoinPath(base, name) {
        const left = normalizeFileDialogPath(base);
        const right = normalizeFileDialogPath(name);
        return left ? (right ? left + '/' + right : left) : right;
    }

    function fileDialogBaseName(path) {
        const parts = normalizeFileDialogPath(path).split('/').filter(Boolean);
        return parts.pop() || '';
    }

    function fileDialogDirName(path) {
        const parts = normalizeFileDialogPath(path).split('/').filter(Boolean);
        parts.pop();
        return parts.join('/');
    }

    function fileDialogHasExtension(name) {
        // A suffix is an extension only when it is 1-10 letters or digits with at least one letter:
        // "Meeting 2.5" and "Dr. Smith" have none, ".mp3" and ".7z" do.
        const match = /\.([a-z0-9]{1,10})$/i.exec(fileDialogBaseName(name));
        return !!match && /[a-z]/i.test(match[1]);
    }

    function normalizeFileDialogExtension(ext) {
        const value = String(ext || '').trim().toLowerCase();
        if (!value) return '';
        return value.startsWith('.') ? value : '.' + value;
    }

    function normalizeFileDialogFilters(filters) {
        return (Array.isArray(filters) ? filters : []).map((filter, index) => {
            const extensions = (filter.extensions || filter.ext || []).map(normalizeFileDialogExtension).filter(Boolean);
            const mimeTypes = (filter.mimeTypes || filter.mime_types || []).map(item => String(item || '').toLowerCase()).filter(Boolean);
            const label = filter.label || filter.name || (extensions.length ? extensions.join(', ') : fileDialogText('desktop.file_dialog_filter', 'Filter')) || String(index + 1);
            return { label, extensions, mimeTypes };
        }).filter(filter => filter.extensions.length || filter.mimeTypes.length || filter.label);
    }

    function fileDialogAcceptFromFilters(filters, accept) {
        if (accept) return String(accept);
        const parts = [];
        (filters || []).forEach(filter => {
            parts.push(...(filter.extensions || []), ...(filter.mimeTypes || []));
        });
        return [...new Set(parts)].join(',');
    }

    function fileDialogEntryPath(entry, currentPath) {
        return normalizeFileDialogPath(entry.path || entry.full_path || fileDialogJoinPath(currentPath, entry.name));
    }

    function fileDialogEntryType(entry) {
        return String(entry.type || entry.kind || '').toLowerCase();
    }

    function fileDialogIsDirectory(entry) {
        const type = fileDialogEntryType(entry);
        return type === 'directory' || type === 'folder' || entry.is_dir === true || entry.directory === true;
    }

    function fileDialogEntryMime(entry) {
        return String(entry.mime_type || entry.mimeType || entry.mime || '').toLowerCase();
    }

    function fileDialogEntryMatchesFilter(entry, filter) {
        if (!filter || fileDialogIsDirectory(entry)) return true;
        const name = String(entry.name || fileDialogBaseName(entry.path)).toLowerCase();
        const mime = fileDialogEntryMime(entry);
        if ((filter.mimeTypes || []).some(item => item === mime || (item.endsWith('/*') && mime.startsWith(item.slice(0, -1))))) return true;
        return (filter.extensions || []).some(ext => name.endsWith(ext));
    }

    function fileDialogSortEntries(entries) {
        return [...(entries || [])].sort((a, b) => {
            const ad = fileDialogIsDirectory(a) ? 0 : 1;
            const bd = fileDialogIsDirectory(b) ? 0 : 1;
            if (ad !== bd) return ad - bd;
            return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
        });
    }

    function fileDialogRoots() {
        const boot = state.bootstrap || {};
        const candidates = [];
        const add = value => {
            const path = normalizeFileDialogPath(typeof value === 'string' ? value : (value && (value.path || value.name)));
            if (path && !candidates.some(item => item.toLowerCase() === path.toLowerCase())) candidates.push(path);
        };
        (boot.workspace_directories || boot.workspaceDirectories || boot.directories || []).forEach(add);
        fileDialogDefaultRoots.forEach(add);
        return candidates;
    }

    function fileDialogReadonly(options) {
        return !!(options && options.readonly) || !!((state.bootstrap || {}).readonly);
    }

    function ensureFileDialogExtension(name, defaultExtension, force) {
        const ext = normalizeFileDialogExtension(defaultExtension);
        const value = String(name || '').trim();
        if (!value || !ext) return value;
        if (force) return value.toLowerCase().endsWith(ext) ? value : value + ext;
        if (fileDialogHasExtension(value)) return value;
        return value + ext;
    }

    function fileDialogTopPath(path) {
        return normalizeFileDialogPath(path).split('/').filter(Boolean)[0] || '';
    }

    function fileDialogIcon(entry, size) {
        const dir = fileDialogIsDirectory(entry);
        if (typeof iconForFile === 'function' && typeof iconMarkup === 'function') {
            return iconMarkup(iconForFile(entry), dir ? 'D' : 'F', 'vd-file-dialog-entry-icon-img', size || 18, dir ? 'folder' : 'icon');
        }
        return dir ? 'D' : 'F';
    }

    // Asks once before an existing file is replaced. The caller has already looked the name up.
    async function confirmOverwrite(path, options, signal) {
        if (options && options.confirmOverwrite === false) return true;
        const title = fileDialogText('desktop.file_dialog_overwrite_title', 'Overwrite file?');
        const message = fileDialogText('desktop.file_dialog_overwrite_message', 'A file named "{{name}}" already exists. Replace it?', { name: fileDialogBaseName(path) });
        if (typeof modalDialog === 'function') return !!(await modalDialog({ title, message, confirmOnly: true, signal }));
        if (typeof confirmDialog === 'function') return !!(await confirmDialog(title, message));
        return false;
    }

    function openDesktopFileDialog(options) {
        return showDesktopFileDialog(Object.assign({}, options || {}, {
            mode: options && options.multiple ? 'open-files' : ((options && options.mode) || 'open-file')
        }));
    }

    function saveDesktopFileDialog(options) {
        return showDesktopFileDialog(Object.assign({}, options || {}, { mode: 'save-file' }));
    }

    function fileDialogStartCandidates(options, source, mode) {
        const isSave = mode === 'save-file';
        const rootPath = source.style === 'absolute' ? '/' : '';
        const explicitRaw = typeof options.initialPath === 'string' ? options.initialPath
            : (typeof options.path === 'string' && options.path ? (isSave && fileDialogHasExtension(options.path) ? fileDialogDirName(options.path) : options.path) : '');
        const explicit = explicitRaw ? fileDialogStylePath(explicitRaw, source.style) : '';
        if (!source.workspace) {
            return [explicit, source.home, rootPath].filter((item, index, all) => typeof item === 'string' && all.indexOf(item) === index && (item || index === all.length - 1))
                .map(item => ({ path: item }));
        }
        const prefs = fileDialogReadPrefs();
        const remembered = options.remember !== false && options.app ? prefs.lastByApp[String(options.app)] : '';
        const fromFile = !isSave && options.initialFile ? fileDialogDirName(options.initialFile) : '';
        // A folder chooser starts where the caller points it (next to the archive, the current music folder).
        const ordered = isSave
            ? [{ path: explicit, missingOk: !!explicit }, { path: remembered }, { path: 'Documents' }]
            : mode === 'select-folder'
                ? [{ path: fromFile }, { path: explicit }, { path: remembered }, { path: 'Documents' }]
                : [{ path: fromFile }, { path: remembered }, { path: explicit }, { path: 'Documents' }];
        const seen = new Set();
        return ordered.filter(item => {
            const value = item.path ? normalizeFileDialogPath(item.path) : '';
            item.path = value;
            if (!value || seen.has(value)) return false;
            seen.add(value);
            return true;
        });
    }

    function showDesktopFileDialog(options) {
        options = options || {};
        const mode = options.mode || 'open-file';
        const isSave = mode === 'save-file';
        const isMulti = mode === 'open-files';
        const isFolder = mode === 'select-folder';
        const device = !!options.device;
        const filters = normalizeFileDialogFilters(options.filters);
        const source = fileDialogNormalizeSource(options.source, options);
        const readonly = fileDialogReadonly(options) || source.readonly;
        const app = options.app ? String(options.app) : '';
        const remember = options.remember !== false && source.workspace;
        const accept = fileDialogAcceptFromFilters(filters, options.accept);
        const ac = new AbortController();
        const opener = document.activeElement;
        const requestedDefaultFilterIndex = Number.isInteger(options.defaultFilterIndex) &&
            options.defaultFilterIndex >= 0 && options.defaultFilterIndex < filters.length
            ? String(options.defaultFilterIndex) : '';
        let activeFilterIndex = requestedDefaultFilterIndex || (filters.length && !isSave && !isFolder ? '0' : '');
        const confirmKey = isSave ? 'desktop.file_dialog_save' : (isFolder ? 'desktop.file_dialog_select_folder' : 'desktop.file_dialog_open');
        const confirmFallback = isSave ? 'Save' : (isFolder ? 'Select folder' : 'Open');
        const title = options.title || fileDialogText(confirmKey, confirmFallback);

        const overlay = document.createElement('dialog');
        overlay.className = 'vd-file-dialog-backdrop';
        overlay.setAttribute('role', 'presentation');
        overlay.innerHTML = `<form class="vd-file-dialog" role="dialog" aria-modal="true" aria-labelledby="vd-file-dialog-title" data-file-dialog-mode="${fileDialogEscape(mode)}" data-file-dialog-multi-select="${isMulti ? 'true' : 'false'}" novalidate>
            <header class="vd-file-dialog-header">
                <div class="vd-file-dialog-heading">
                    <div class="vd-file-dialog-title" id="vd-file-dialog-title">${fileDialogEscape(title)}</div>
                    <div class="vd-file-dialog-status" data-file-dialog-status role="status" aria-live="polite"></div>
                </div>
                <button type="button" class="vd-file-dialog-close" data-file-dialog-cancel aria-label="${fileDialogEscape(fileDialogText('desktop.cancel', 'Cancel'))}">${fileDialogGlyph('x', 'x')}</button>
            </header>
            <div class="vd-file-dialog-viewhost" data-file-dialog-view></div>
            <footer class="vd-file-dialog-footer">
                <div class="vd-file-dialog-name ${isSave ? '' : 'is-hidden'}">
                    <label for="vd-file-dialog-filename">${fileDialogEscape(fileDialogText('desktop.file_dialog_name', 'File name'))}</label>
                    <input id="vd-file-dialog-filename" data-file-dialog-filename type="text" autocomplete="off" inputmode="text" enterkeyhint="done" aria-describedby="vd-file-dialog-name-hint" value="${fileDialogEscape(options.defaultName || options.filename || fileDialogBaseName(options.path))}">
                    <div class="vd-file-dialog-name-hint" id="vd-file-dialog-name-hint" data-file-dialog-name-hint role="alert"></div>
                </div>
                <div class="vd-file-dialog-selection ${isSave ? 'is-hidden' : ''}" data-file-dialog-selection aria-hidden="true"></div>
                <select class="vd-file-dialog-filter" data-file-dialog-filter aria-label="${fileDialogEscape(fileDialogText('desktop.file_dialog_filter', 'Filter'))}"></select>
                <div class="vd-file-dialog-actions">
                    <button type="button" class="vd-button" data-file-dialog-import>${fileDialogEscape(fileDialogText('desktop.file_dialog_import', 'Import'))}</button>
                    <button type="button" class="vd-button" data-file-dialog-cancel>${fileDialogEscape(fileDialogText('desktop.cancel', 'Cancel'))}</button>
                    <button type="submit" class="vd-button vd-button-primary" data-file-dialog-confirm>${fileDialogEscape(fileDialogText(confirmKey, confirmFallback))}</button>
                </div>
            </footer>
        </form>`;
        document.body.appendChild(overlay);

        const form = overlay.querySelector('form');
        const filterSelect = overlay.querySelector('[data-file-dialog-filter]');
        const filenameInput = overlay.querySelector('[data-file-dialog-filename]');
        const nameHint = overlay.querySelector('[data-file-dialog-name-hint]');
        const selectionEl = overlay.querySelector('[data-file-dialog-selection]');
        const statusEl = overlay.querySelector('[data-file-dialog-status]');
        const importButton = overlay.querySelector('[data-file-dialog-import]');
        const confirmButton = overlay.querySelector('[data-file-dialog-confirm]');
        const cancelButtons = overlay.querySelectorAll('[data-file-dialog-cancel]');
        const readonlyText = fileDialogText('desktop.file_dialog_readonly', 'Read-only mode: saving and importing are disabled.');
        let view = null;
        let saving = false;
        let busy = false;
        let settled = false;
        let focusedOnce = false;
        let lastFilled = '';
        // A selected search hit from a subfolder saves next to itself while the name is the hit's name.
        let hit = null;
        let seenPath = '';
        const hitFolder = () => (hit && filenameInput.value.trim() === hit.name && hit.folder !== view.path ? hit.folder : '');
        const saveFolder = () => hitFolder() || view.path;
        let resolveDialog;
        const promise = new Promise(resolve => { resolveDialog = resolve; });

        function setStatus(message) { statusEl.textContent = message || ''; }
        if (readonly && (isSave || options.importDisabled)) setStatus(readonlyText);
        importButton.hidden = !source.workspace || device;
        importButton.disabled = readonly;

        function currentFilter() {
            return activeFilterIndex === '' ? null : filters[Number(activeFilterIndex)] || null;
        }

        function renderFilters() {
            filterSelect.innerHTML = `<option value="">${fileDialogEscape(fileDialogText('desktop.file_dialog_all_files', 'All files'))}</option>` +
                filters.map((filter, index) => `<option value="${index}">${fileDialogEscape(filter.label)}</option>`).join('');
            filterSelect.value = activeFilterIndex;
            filterSelect.hidden = !filters.length || isFolder;
        }

        function nameInfo() {
            const name = ensureFileDialogExtension(filenameInput.value, options.defaultExtension, options.forceExtension === true);
            const problem = fileDialogNameProblem(name);
            if (problem) return { name, problem, message: filenameInput.value.trim() && problem === 'invalid' ? fileDialogText('desktop.file_dialog_name_invalid', 'A name cannot contain / or \\ and cannot be . or ..') : '' };
            const clash = view && !hitFolder() && view.entries.find(entry => fileDialogIsDirectory(entry) && String(entry.name).toLowerCase() === name.toLowerCase());
            if (clash) return { name, problem: 'exists', message: fileDialogText('desktop.file_dialog_name_exists', 'An item with this name already exists.') };
            return { name, problem: '', message: '' };
        }

        function updateControls() {
            const info = view ? view.selection : [];
            let canConfirm = !busy;
            if (isSave) {
                const check = nameInfo();
                nameHint.textContent = check.message;
                filenameInput.setAttribute('aria-invalid', check.message ? 'true' : 'false');
                canConfirm = canConfirm && !readonly && !check.problem;
                const away = hitFolder();
                selectionEl.classList.toggle('is-hidden', !away);
                selectionEl.textContent = away ? away : '';
            } else if (!isFolder) {
                canConfirm = canConfirm && info.some(entry => !fileDialogIsDirectory(entry));
                selectionEl.textContent = info.length > 1 ? fileDialogText('desktop.file_dialog_selected_count', '{{count}} selected', { count: info.length }) : (info[0] ? info[0].name : '');
            } else {
                canConfirm = canConfirm && !(view && view.failed);
                const folder = info.find(fileDialogIsDirectory);
                confirmButton.textContent = fileDialogText(folder ? 'desktop.file_dialog_select_folder' : 'desktop.file_dialog_select_here', folder ? 'Select folder' : 'Use this folder');
                selectionEl.textContent = folder ? folder.name : (view ? (fileDialogBaseName(view.path) || view.path) : '');
            }
            confirmButton.disabled = !canConfirm;
        }

        function setBusy(on) {
            busy = on;
            updateControls();
        }

        function finish(result) {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onDocumentKeydown);
            if (options.signal) options.signal.removeEventListener('abort', onAbort);
            ac.abort();
            if (view) view.destroy();
            // A confirmation of another module that is still open must outlive this dialog.
            overlay.querySelectorAll(':scope > .vd-modal-backdrop').forEach(node => document.body.appendChild(node));
            try { if (overlay.open) overlay.close(); } catch (_) { /* already closed */ }
            overlay.remove();
            if (opener && typeof opener.focus === 'function' && opener.isConnected) { try { opener.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
            resolveDialog(result);
        }

        const cancel = () => { if (!saving) finish({ canceled: true }); };
        const onAbort = () => finish({ canceled: true });
        const onDocumentKeydown = event => { if (event.key === 'Escape') cancel(); };

        function finishDevice(files) {
            const accepted = files.filter(file => fileDialogFileMatchesAccept(file, accept));
            if (!accepted.length) { setStatus(fileDialogText('desktop.file_dialog_no_match', 'No matching files')); return; }
            const chosen = isMulti ? accepted : accepted.slice(0, 1);
            finish({ canceled: false, device: true, fileObjects: chosen, file: null, files: [], path: '', paths: [] });
        }

        async function finishSelection() {
            if (busy || settled) return;
            setBusy(true);
            try { await finishSelectionNow(); } finally { if (!settled) setBusy(false); }
        }

        async function finishSelectionNow() {
            await view.whenReady();
            if (settled) return;
            if (isSave) {
                if (readonly) { setStatus(readonlyText); return; }
                const check = nameInfo();
                if (check.problem === 'required') {
                    setStatus(fileDialogText('desktop.file_dialog_name_required', 'Enter a file name.'));
                    filenameInput.focus();
                    return;
                }
                if (check.problem) { setStatus(check.message); filenameInput.focus(); return; }
                const folder = saveFolder();
                let path = fileDialogStyleJoin(folder, check.name, source.style);
                let existing = folder === view.path
                    ? view.entries.find(entry => String(entry.name).toLowerCase() === check.name.toLowerCase())
                    : (view.selection.find(entry => entry.path === path) || undefined);
                if (options.confirmOverwrite !== false) {
                    try {
                        existing = (await fileDialogSourceList(source, folder, ac.signal)).entries.find(entry => String(entry.name).toLowerCase() === check.name.toLowerCase());
                    } catch (_) { /* the view's listing has to do */ }
                    if (settled) return;
                }
                if (existing && fileDialogIsDirectory(existing)) { setStatus(fileDialogText('desktop.file_dialog_name_exists', 'An item with this name already exists.')); return; }
                const overwrite = !!existing;
                if (overwrite && options.confirmOverwrite !== false) {
                    const replace = await confirmOverwrite(path, options, ac.signal);
                    if (settled) return;
                    if (!replace) { filenameInput.focus(); return; }
                    if (source.workspace) rememberDesktopOverwrite(path);
                }
                if (typeof options.content === 'string' && source.workspace) {
                    saving = true;
                    cancelButtons.forEach(btn => { btn.disabled = true; });
                    setStatus(fileDialogText('desktop.loading', 'Loading...'));
                    let wrote = false;
                    try {
                        const saved = await api(options.fileEndpoint || '/api/desktop/file', {
                            method: 'PUT',
                            signal: options.signal,
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ path, content: options.content })
                        });
                        wrote = true;
                        if (options.signal && options.signal.aborted) return;
                        path = saved.path || path;
                    } finally {
                        // A confirmation belongs to a write that happened; a failed one must not excuse a later write.
                        if (!wrote && source.workspace && typeof forgetDesktopOverwrite === 'function') forgetDesktopOverwrite(path);
                        saving = false;
                        cancelButtons.forEach(btn => { btn.disabled = false; });
                        setStatus('');
                    }
                }
                if (remember) fileDialogRememberFolder(app, fileDialogDirName(path));
                finish({ canceled: false, path, name: fileDialogBaseName(path), overwrite });
                return;
            }
            if (isFolder) {
                const path = view.target;
                if (remember) fileDialogRememberFolder(app, view.path);
                finish({ canceled: false, path, folder: { path, name: fileDialogBaseName(path) || path } });
                return;
            }
            const files = view.selection.filter(entry => !fileDialogIsDirectory(entry));
            if (!files.length) {
                setStatus(fileDialogText('desktop.file_dialog_no_file_selected', 'Select a file.'));
                return;
            }
            const mapped = files.map(entry => Object.assign({}, entry, { path: entry.path }));
            const result = { canceled: false, file: mapped[0] || null, files: isMulti ? mapped : mapped.slice(0, 1), path: mapped[0] ? mapped[0].path : '', paths: mapped.map(item => item.path) };
            if (options.asFiles) {
                const objects = [];
                for (const entry of (isMulti ? mapped : mapped.slice(0, 1))) {
                    setStatus(fileDialogText('desktop.file_dialog_reading', 'Reading {{name}}', { name: entry.name }));
                    try { objects.push(await fileDialogFetchFile(entry, ac.signal)); } catch (err) {
                        if (settled) return;
                        setStatus(fileDialogText('desktop.file_dialog_read_error', 'Could not read {{name}}.', { name: entry.name }));
                        return;
                    }
                    if (settled) return;
                }
                result.fileObjects = objects;
                setStatus('');
            }
            if (remember) fileDialogRememberFolder(app, view.path);
            finish(result);
        }

        const viewHost = overlay.querySelector('[data-file-dialog-view]');
        view = createFileDialogView(viewHost, {
            source, mode, readonly, device,
            getFilter: currentFilter,
            onStatus: message => { if (message || !readonly) setStatus(message); },
            onChange: () => {
                if (view && view.path !== seenPath) { seenPath = view.path; hit = null; }
                if (!focusedOnce && view && view.reported) { focusedOnce = true; if (!isSave) view.focus(); }
                if (isSave && view.selection.length === 1 && !fileDialogIsDirectory(view.selection[0]) && view.selection[0].path !== lastFilled) {
                    lastFilled = view.selection[0].path;
                    filenameInput.value = view.selection[0].name;
                    hit = { name: view.selection[0].name, folder: fileDialogStyleParent(view.selection[0].path, source.style) };
                }
                updateControls();
            },
            onActivate: () => { if (!busy) finishSelection().catch(err => setStatus(err.message || fileDialogText('desktop.file_dialog_error', 'File dialog failed.'))); },
            onDevice: async () => {
                const files = await fileDialogPickNative({ accept, multiple: isMulti, signal: ac.signal });
                if (files.length && !settled) finishDevice(files);
            },
            onDropFiles: files => { if (!settled && files.length) finishDevice(files); }
        });

        renderFilters();
        updateControls();
        // A cancelled <input type=file> inside the overlay bubbles its own cancel event: only the dialog's counts,
        // and not while a confirmation of another module is open above the picker.
        overlay.addEventListener('cancel', event => {
            if (event.target !== overlay) return;
            event.preventDefault();
            if (!overlay.querySelector(':scope > .vd-modal-backdrop')) cancel();
        });
        let downOnBackdrop = false;
        overlay.addEventListener('pointerdown', event => { downOnBackdrop = event.target === overlay; });
        overlay.addEventListener('click', event => { if (event.target === overlay && downOnBackdrop) cancel(); });
        // Keys typed here belong to the picker: apps and shell shortcuts underneath must not see them.
        form.addEventListener('keydown', event => {
            if (event.key === 'Escape') { event.preventDefault(); cancel(); }
            event.stopPropagation();
        });
        overlay.addEventListener('keydown', event => event.stopPropagation());
        overlay.addEventListener('keyup', event => event.stopPropagation());
        overlay.addEventListener('keypress', event => event.stopPropagation());
        // A file dropped beside the list must not navigate the page to it.
        overlay.addEventListener('dragover', event => event.preventDefault());
        overlay.addEventListener('drop', event => { if (!event.defaultPrevented) event.preventDefault(); });
        document.addEventListener('keydown', onDocumentKeydown);
        if (options.signal) {
            if (options.signal.aborted) { finish({ canceled: true }); return promise; }
            options.signal.addEventListener('abort', onAbort, { once: true });
        }
        cancelButtons.forEach(btn => btn.addEventListener('click', cancel));
        form.addEventListener('submit', event => {
            event.preventDefault();
            finishSelection().catch(err => { setStatus(err.message || fileDialogText('desktop.file_dialog_error', 'File dialog failed.')); });
        });
        filterSelect.addEventListener('change', () => {
            activeFilterIndex = filterSelect.value || '';
            view.rerender();
        });
        filenameInput.addEventListener('input', () => { lastFilled = ''; updateControls(); });
        importButton.addEventListener('click', async () => {
            if (readonly) { setStatus(readonlyText); return; }
            const files = await fileDialogPickNative({ accept, multiple: true, signal: ac.signal });
            if (files.length && !settled) view.uploadFiles(files);
        });

        try { overlay.showModal(); } catch (_) { overlay.setAttribute('open', ''); }
        view.startSoon(fileDialogStartCandidates(Object.assign({}, options, { app }), source, mode));
        if (isSave) {
            window.setTimeout(() => {
                if (settled) return;
                filenameInput.focus();
                const base = filenameInput.value;
                const dot = base.lastIndexOf('.');
                filenameInput.setSelectionRange(0, dot > 0 ? dot : base.length);
            }, 0);
        }
        return promise;
    }

    // Inline picker body for apps that have their own surrounding UI (for example a folder step of a wizard).
    function embedDesktopFilePicker(host, options) {
        options = options || {};
        const requested = String(options.mode || 'open-file');
        const mode = /folder/.test(requested) ? 'select-folder' : (/files|multi/.test(requested) ? 'open-files' : (/save/.test(requested) ? 'save-file' : 'open-file'));
        const source = fileDialogNormalizeSource(options.source, options);
        const recent = (Array.isArray(options.recent) ? options.recent : []).filter(item => item && typeof item.path === 'string')
            .map(item => ({ path: fileDialogStylePath(item.path, source.style), label: String(item.label || fileDialogBaseName(item.path) || item.path) }));
        const guard = fn => typeof fn === 'function' ? (...args) => { try { return fn(...args); } catch (err) { console.warn('File picker callback failed', err); return undefined; } } : undefined;
        const view = createFileDialogView(host, {
            source, mode, embed: true, compact: options.compact !== false && !!options.compact, recent: recent.length ? recent : undefined,
            readonly: !!options.readonly || fileDialogReadonly(options), noUpload: true,
            getFilter: () => null,
            onChange: guard(options.onChange), onActivate: guard(options.onActivate), onError: guard(options.onError)
        });
        const rootPath = source.style === 'absolute' ? '/' : '';
        const candidates = [options.initialPath, source.home, rootPath].filter(item => typeof item === 'string')
            .map(item => ({ path: item })).filter((item, index, all) => all.findIndex(other => other.path === item.path) === index);
        view.startSoon(candidates);
        return {
            get path() { return view.path; },
            get selection() { return view.selection; },
            get target() { return view.target; },
            navigate: target => view.navigate(target),
            refresh: () => view.refresh(),
            destroy: () => view.destroy()
        };
    }

    function importHostFiles(options) {
        options = options || {};
        if (fileDialogReadonly(options)) {
            const message = fileDialogText('desktop.file_dialog_readonly', 'Read-only mode: saving and importing are disabled.');
            fileDialogNotify(message);
            return Promise.resolve({ canceled: true, error: message });
        }
        const directory = normalizeFileDialogPath(options.path ?? (options.initialPath || state.filesPath || 'Documents'));
        const checkDirectory = typeof options.canUpload === 'function';
        const filters = normalizeFileDialogFilters(options.filters);
        const input = document.createElement('input');
        input.type = 'file';
        input.hidden = true;
        if (options.multiple !== false) input.multiple = true;
        input.accept = fileDialogAcceptFromFilters(filters, options.accept);
        document.body.appendChild(input);
        return new Promise(resolve => {
            let settled = false;
            const uploaded = [];
            const finish = result => {
                if (settled) return;
                settled = true;
                window.removeEventListener('focus', onFocus);
                if (options.signal) options.signal.removeEventListener('abort', onAbort);
                input.remove();
                if (uploaded.length && typeof loadBootstrap === 'function') loadBootstrap().catch(() => {});
                if (checkDirectory && result.canceled && uploaded.length) result.files = uploaded;
                resolve(result);
            };
            const onAbort = () => finish({ canceled: true });
            const onFocus = () => {
                window.setTimeout(() => {
                    if (!settled && (!input.files || !input.files.length)) finish({ canceled: true });
                }, 400);
            };
            input.addEventListener('change', async () => {
                if (settled) return;
                const files = Array.from(input.files || []);
                if (!files.length) {
                    finish({ canceled: true });
                    return;
                }
                try {
                    for (const file of files) {
                        if (options.signal && options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                        if (checkDirectory && !options.canUpload()) return finish({ canceled: true });
                        const form = new FormData();
                        form.append('path', directory);
                        form.append('file', file);
                        const headers = checkDirectory ? { 'X-AuraGo-Require-Directory': '1' } : undefined;
                        const saved = await api(options.uploadURL || options.uploadEndpoint || '/api/desktop/upload', { method: 'POST', body: form, signal: options.signal, headers });
                        if (options.signal && options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                        const path = saved.path || fileDialogJoinPath(directory, file.name);
                        uploaded.push({ name: fileDialogBaseName(path), path, version: saved.version, size: file.size, type: file.type });
                    }
                    if (options.signal && options.signal.aborted) return finish({ canceled: true });
                    finish({ canceled: false, files: uploaded, paths: uploaded.map(item => item.path) });
                } catch (err) {
                    fileDialogNotify(err.message || fileDialogText('desktop.file_dialog_upload_error', 'Import failed.'));
                    finish({ canceled: true, error: err.message || String(err) });
                }
            }, { once: true });
            window.addEventListener('focus', onFocus);
            if (options.signal) {
                if (options.signal.aborted) return onAbort();
                else options.signal.addEventListener('abort', onAbort, { once: true });
            }
            input.click();
        });
    }

    function exportWorkspaceFile(options) {
        const opts = typeof options === 'string' ? { path: options } : (options || {});
        const path = normalizeFileDialogPath(opts.path || opts.workspacePath || '');
        const url = opts.url || opts.href || ('/api/desktop/download?path=' + encodeURIComponent(path));
        const link = document.createElement('a');
        link.href = url;
        link.download = opts.name || opts.filename || fileDialogBaseName(path) || '';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        return Promise.resolve({ exported: true, path, url });
    }

    window.AuraDesktopFileDialogs = {
        open: openDesktopFileDialog,
        save: saveDesktopFileDialog,
        importHostFiles,
        exportWorkspaceFile,
        embed: embedDesktopFilePicker
    };

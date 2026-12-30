(function () {
    const Pixel = window.AuraPixelApp = window.AuraPixelApp || {};

    // Controls a focus trap may move the focus to. Hidden nodes are filtered out by the caller.
    const DIALOG_FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    let dialogSeq = 0;

    function dialogFocusables(root) {
        if (!root || typeof root.querySelectorAll !== 'function') return [];
        const found = Array.from(root.querySelectorAll(DIALOG_FOCUSABLE) || []);
        return found.filter(node => {
            if (!node || node.hidden) return false;
            if (node.getAttribute && node.getAttribute('aria-hidden') === 'true') return false;
            if (typeof node.getClientRects === 'function') {
                const rects = node.getClientRects();
                if (rects && typeof rects.length === 'number') return rects.length > 0;
            }
            return true;
        });
    }

    Pixel.installActions = function installActions(runtime) {
        Object.assign(runtime, {
            // Appends a modal/menu element to document.body and tracks it, so closing the window removes it too.
            // An element that contains [role="dialog"] also gets the modal keyboard contract: it takes the focus,
            // keeps Tab inside, closes on Escape and gives the focus back where it came from. The keys are caught on the
            // document: a click on the dialog text moves the focus to <body>, and keydown then never passes through el.
            // Returns the close function (idempotent); onClose runs once when the element is closed or the window is disposed.
            openDialog: Pixel.bindRuntime(runtime, function openDialog(el, onClose) {
                                const open = this.state.openDialogs || (this.state.openDialogs = new Set());
                                const entry = { el, onClose, onKeydown: null };
                                open.add(entry);
                                // A pointer click released the focus of the control that opened the dialog (see pixel.js),
                                // so the remembered control is the one to return to.
                                const active = document.activeElement;
                                const prevFocus = active && active !== document.body ? active : (this.state.lastPointerControl || null);
                                this.state.lastPointerControl = null;
                                let onKeydown = null;
                                const closeDialog = () => {
                                    if (!open.delete(entry)) return;
                                    if (entry.onKeydown) document.removeEventListener('keydown', entry.onKeydown);
                                    try { if (onClose) onClose(); } catch (_) {}
                                    el.remove();
                                    // Back to the control that opened the dialog, if it still exists.
                                    if (prevFocus && prevFocus !== document.body && typeof prevFocus.focus === 'function'
                                        && (!document.contains || document.contains(prevFocus))) {
                                        try { prevFocus.focus(); } catch (_) {}
                                    }
                                };
                                document.body.appendChild(el);
                                // The dialog lives in <body>, so no pointer or focus event inside the window marks it
                                // active. Without this the shortcuts of this window stay dead once the dialog closes.
                                if (typeof this.markActiveWindow === 'function') this.markActiveWindow();
                                else Pixel.activeInstance = this.state;
                                const modal = el.querySelector ? el.querySelector('[role="dialog"]') : null;
                                if (modal) {
                                    if (!modal.getAttribute('aria-modal')) modal.setAttribute('aria-modal', 'true');
                                    const title = el.querySelector('.vd-modal-title');
                                    if (title && !modal.getAttribute('aria-label') && !modal.getAttribute('aria-labelledby')) {
                                        const titleId = 'pixel-dialog-title-' + (++dialogSeq);
                                        title.id = titleId;
                                        modal.setAttribute('aria-labelledby', titleId);
                                    }
                                    onKeydown = entry.onKeydown = e => {
                                        // Only the topmost dialog reacts, so Escape closes one layer at a time.
                                        let top = null;
                                        open.forEach(candidate => { top = candidate; });
                                        if (top !== entry) return;
                                        if (e.key === 'Escape') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            closeDialog();
                                            return;
                                        }
                                        if (e.key !== 'Tab') return;
                                        const focusables = dialogFocusables(el);
                                        if (!focusables.length) { e.preventDefault(); return; }
                                        const first = focusables[0];
                                        const last = focusables[focusables.length - 1];
                                        const active = document.activeElement;
                                        const inside = el.contains && el.contains(active);
                                        if (e.shiftKey) {
                                            if (!inside || active === first) { e.preventDefault(); last.focus(); }
                                        } else if (!inside || active === last) {
                                            e.preventDefault();
                                            first.focus();
                                        }
                                    };
                                    document.addEventListener('keydown', onKeydown);
                                    // Start focus: the first control, else the dialog itself, so Escape and Tab reach it.
                                    // Dialogs that focus a control themselves do that after this call and win.
                                    const start = dialogFocusables(el)[0] || modal;
                                    if (start && typeof start.focus === 'function' && !(el.contains && el.contains(document.activeElement))) {
                                        if (start === modal && !modal.getAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
                                        start.focus();
                                    }
                                }
                                return closeDialog;
            }),
            closeAllDialogs: Pixel.bindRuntime(runtime, function closeAllDialogs() {
                                const open = this.state.openDialogs;
                                if (!open) return;
                                Array.from(open).forEach(entry => {
                                    open.delete(entry);
                    if (entry.onKeydown) document.removeEventListener('keydown', entry.onKeydown);
                                    try { if (entry.onClose) entry.onClose(); } catch (_) {}
                                    entry.el.remove();
                                });
            }),
            showNewImageDialog: Pixel.bindRuntime(runtime, function showNewImageDialog() {
                                const dlg = document.createElement('div');
                                dlg.className = 'vd-modal-backdrop';
                                dlg.innerHTML = `<form class="vd-modal" role="dialog">
                                    <div class="vd-modal-title">${this.esc(this.t('pixel.new_image'))}</div>
                                    <div class="pixel-resize-form">
                                        <label class="pixel-label">${this.esc(this.t('pixel.width'))}</label>
                                        <input class="vd-modal-input" type="number" data-new-w value="1024" min="1" max="8192">
                                        <label class="pixel-label">${this.esc(this.t('pixel.height'))}</label>
                                        <input class="vd-modal-input" type="number" data-new-h value="1024" min="1" max="8192">
                                    </div>
                                    <div class="vd-modal-actions">
                                        <button type="button" class="vd-button" data-cancel>${this.esc(this.t('pixel.cancel'))}</button>
                                        <button type="submit" class="vd-button vd-button-primary">${this.esc(this.t('pixel.create'))}</button>
                                    </div>
                                </form>`;
                                const close = this.openDialog(dlg);
                                dlg.querySelector('form').addEventListener('submit', e => {
                                    e.preventDefault();
                                    (async () => {
                                        const w = parseInt(dlg.querySelector('[data-new-w]').value) || 1024;
                                        const h = parseInt(dlg.querySelector('[data-new-h]').value) || 1024;
                                        if (await this.createNewDocument(Math.max(1, Math.min(w, 8192)), Math.max(1, Math.min(h, 8192)))) close();
                                    })().catch(() => {});
                                });
                                dlg.querySelector('[data-cancel]').addEventListener('click', close);
                                dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
            }),
            loadRecentFiles: Pixel.bindRuntime(runtime, function loadRecentFiles() {
                                try {
                                    const stored = localStorage.getItem('pixel_recent_files');
                                    return stored ? JSON.parse(stored) : [];
                                } catch (_) { return []; }
            }),
            saveRecentFile: Pixel.bindRuntime(runtime, function saveRecentFile(path) {
                                let recent = this.loadRecentFiles().filter(p => p !== path);
                                recent.unshift(path);
                                if (recent.length > 5) recent = recent.slice(0, 5);
                                try { localStorage.setItem('pixel_recent_files', JSON.stringify(recent)); } catch (_) {}
            }),
            renderRecentFiles: Pixel.bindRuntime(runtime, function renderRecentFiles() {
                                const recent = this.loadRecentFiles();
                                const container = this.host.querySelector('[data-recent-files]');
                                if (!container || !recent.length) { if (container) container.innerHTML = ''; return; }
                                container.innerHTML = `<span class="pixel-label">${this.esc(this.t('pixel.recent_files'))}</span>` +
                                    recent.map(p => `<button class="pixel-recent-file-btn" type="button" data-recent-path="${this.esc(p)}" title="${this.esc(p)}">${this.esc(p.split('/').pop())}</button>`).join('');
            }),
            loadDesktopImagePath: Pixel.bindRuntime(runtime, async function loadDesktopImagePath(path, options) {
                                const nextPath = String(path || '').trim();
                                if (!nextPath) return;
                                if (this.isDirty && !await this.confirmBeforeLeave()) return false;
                                // Layered OpenRaster projects are fetched and decoded by pixel-ora.js.
                                if (/\.ora$/i.test(nextPath) && this.loadOraProject) return this.loadOraProject(nextPath, options);
                                this.state.imageRead?.abort();
                                const controller = new AbortController();
                                this.state.imageRead = controller;
                                let objectURL = '';
                                try {
                                    const response = await fetch('/api/desktop/preview?path=' + encodeURIComponent(nextPath), { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
                                    if (!response.ok) throw new Error('image');
                                    objectURL = URL.createObjectURL(await response.blob());
                                    const current = () => !controller.signal.aborted && !this.state.disposed && this.state.imageRead === controller;
                                    if (!await this.loadImageToCanvas(objectURL, current)) return;
                                    this.filePath = nextPath;
                                    this.fileName = nextPath.split('/').pop();
                                    this.state.fileVersion = response.headers.get('ETag') || '';
                                    this.state.versionPath = nextPath;
                                    // The content revision that is now on disk: undo/redo compare against it for the unsaved marker.
                                    this.state.savedRev = this.history && this.history[this.historyIdx] ? this.history[this.historyIdx].rev : undefined;
                                    this.isDirty = false;
                                    if (!options || options.saveRecent !== false) this.saveRecentFile(nextPath);
                                    this.updateStatus();
                                } catch (err) {
                                    if (err.name !== 'AbortError' && !this.state.disposed) this.notify({ type: 'error', message: this.t('pixel.error_load') });
                                } finally { if (objectURL) URL.revokeObjectURL(objectURL); }
            }),
            loadPhotos: Pixel.bindRuntime(runtime, async function loadPhotos() {
                                const grid = this.host.querySelector('[data-photos-grid]');
                                if (!grid) return;
                                try {
                                    const resp = await this.api('/api/desktop/files?path=Pictures&recursive=true&limit=30');
                                    if (!resp || !resp.files || !resp.files.length) { grid.innerHTML = `<span class="pixel-photos-empty">${this.esc(this.t('pixel.no_photos'))}</span>`; return; }
                                    // .ora projects have no raster preview, so they stay out of the photo thumbnails (they open from the dialog and the recent list).
                                    const imageFiles = resp.files.filter(f => f.is_dir === false && this.IMAGE_EXTS.some(ext => ext !== 'ora' && (f.name || '').toLowerCase().endsWith('.' + ext)));
                                    if (!imageFiles.length) { grid.innerHTML = `<span class="pixel-photos-empty">${this.esc(this.t('pixel.no_photos'))}</span>`; return; }
                                    grid.innerHTML = imageFiles.slice(0, 12).map(f => {
                                        const name = f.name || f.path || '';
                                        const previewUrl = '/api/desktop/preview?path=' + encodeURIComponent(f.path) + '&thumb=1';
                                        return `<button class="pixel-photo-thumb" type="button" data-photo-path="${this.esc(f.path)}" title="${this.esc(name)}"><img src="${this.esc(previewUrl)}" alt="${this.esc(name)}" loading="lazy"><span class="pixel-photo-name">${this.esc(name)}</span></button>`;
                                    }).join('');
                                } catch (_) { grid.innerHTML = ''; }
            }),
            openFile: Pixel.bindRuntime(runtime, async function openFile() {
                                if (!this.ctx.openFileDialog) return;
                                const filters = [{ label: this.t('desktop.file_dialog_images'), extensions: this.IMAGE_EXTS }];
                                if (this.loadOraProject) filters.push({ label: (this.oraText || this.t).call(this, 'desktop.file_dialog_ora', 'OpenRaster project (.ora)'), extensions: ['ora'] });
                                const result = await this.ctx.openFileDialog({ title: this.t('pixel.open'), initialPath: 'Photos', filters });
                                if (result && !result.canceled && result.path) {
                                    await this.loadDesktopImagePath(result.path);
                                }
            }),
            saveFile: Pixel.bindRuntime(runtime, async function saveFile(destination) {
                                if (!this.canvas.width || this.ctx.readonly || this.state.saveBusy) return;
                                const explicitDestination = typeof destination === 'string';
                                const path = explicitDestination ? destination : this.filePath;
                                if (this.hasUnsupportedProjectContent?.() && (!explicitDestination || /\.ora$/i.test(path))) {
                                    this.notify({ type: 'error', message: this.t('pixel.ora_close_unsupported', 'This image contains grouped layers or metadata that OpenRaster cannot preserve. Keep Pixel open and export or flatten it explicitly.') });
                                    return;
                                }
                                if (!explicitDestination && path && this.hasLayerStack?.() && !/\.ora$/i.test(path)) {
                                    await this.saveFileAs({ projectOnly: true });
                                    return;
                                }
                                if (!path || /^(Photos|Music|Videos|AuraGo Documents)\//i.test(path)) { await this.saveFileAs(); return; }
                                const previousPath = this.filePath;
                                const historyEntry = this.history[this.historyIdx];
                                const version = this.state.versionPath === path ? this.state.fileVersion : '';
                                const ext = (path.split('.').pop() || 'png').toLowerCase();
                                const isJPEG = ext === 'jpg' || ext === 'jpeg';
                                // .ora keeps layers, masks and blend modes (pixel-ora.js); PNG/JPEG save the flattened picture.
                                const isORA = ext === 'ora' && !!this.oraDataURL;
                                this.state.saveBusy = true;
                                this.setStatus(this.t('pixel.status_saving'));
                                try {
                                    const dataURL = isORA ? await this.oraDataURL() : (isJPEG ? this.flattenToDataURL('image/jpeg', 0.92) : this.flattenToDataURL('image/png'));
                                    const saved = await this.api('/api/pixel/save', {
                                        method: 'POST',
                                        headers: Object.assign({ 'Content-Type': 'application/json' }, version ? { 'If-Match': version } : { 'If-None-Match': '*' }),
                                        body: JSON.stringify({ path, data: dataURL, format: isORA ? 'ora' : (isJPEG ? 'jpeg' : 'png') })
                                    });
                                    if (this.state.disposed || this.filePath !== previousPath) return;
                                    this.filePath = saved.path || path;
                                    this.fileName = this.filePath.split('/').pop();
                                    this.state.fileVersion = saved.version || '';
                                    this.state.versionPath = this.filePath;
                                    // The content revision that went to disk: undo/redo compare against it for the unsaved marker.
                                    this.state.savedRev = historyEntry ? historyEntry.rev : undefined;
                                    this.isDirty = !historyEntry || this.history[this.historyIdx].rev !== historyEntry.rev;
                                    this.updateStatus();
                                    this.notify({ type: 'success', message: this.t('pixel.saved') });
                                    if (!isORA && this.noteFlattenedLayers) this.noteFlattenedLayers();
                                } catch (err) {
                                    if (err.name === 'AbortError' || this.state.disposed) return;
                                    const failure = isORA && this.oraErrorMessage ? this.oraErrorMessage(err, 'save') : this.t('pixel.error_save');
                                    this.notify({ type: 'error', message: failure });
                                    this.setStatus(failure);
                                } finally { this.state.saveBusy = false; }
            }),
            saveFileAs: Pixel.bindRuntime(runtime, async function saveFileAs(options) {
                                if (!this.canvas.width || this.ctx.readonly || this.state.saveBusy) return;
                                if (!this.ctx.saveFileDialog) return;
                                const project = { label: (this.oraText || this.t).call(this, 'desktop.file_dialog_ora', 'OpenRaster project (.ora)'), extensions: ['ora'] };
                                const projectOnly = !!(options && options.projectOnly);
                                if (projectOnly && !this.oraDataURL) {
                                    this.notify({ type: 'error', message: this.t('pixel.ora_close_unsupported', 'This image cannot be saved as a layered OpenRaster project without losing unsupported data. Keep Pixel open and export or flatten it explicitly.') });
                                    return;
                                }
                                const filters = projectOnly ? [project] : [
                                    { label: this.t('desktop.file_dialog_png'), extensions: ['png'] },
                                    { label: this.t('desktop.file_dialog_jpeg'), extensions: ['jpg', 'jpeg'] }
                                ];
                                if (!projectOnly && this.oraDataURL) {
                                    // A document with layers or masks offers the project format first, so it is the default type.
                                    if (this.layers.length > 1 || this.layers.some(layer => layer.maskCanvas)) filters.unshift(project); else filters.push(project);
                                }
                                // A name typed without an extension gets the extension of the first (default) type.
                                const defaultExtension = filters[0].extensions[0];
                                const fallbackProjectName = this.t('pixel.new_image', 'New image');
                                const projectName = String(this.fileName || fallbackProjectName).replace(/\.[^.]+$/, '') || fallbackProjectName;
                                const result = await this.ctx.saveFileDialog({
                                    initialPath: 'Pictures',
                                    defaultName: projectOnly ? projectName + '.ora' : undefined,
                                    defaultExtension,
                                    defaultFilterIndex: projectOnly ? 0 : undefined,
                                    forceExtension: projectOnly,
                                    filters
                                });
                                if (result && !result.canceled && result.path) {
                                    if (projectOnly && !/\.ora$/i.test(result.path)) {
                                        this.notify({ type: 'error', message: this.t('pixel.ora_close_unsupported', 'This image cannot be saved as a layered OpenRaster project without losing unsupported data. Keep Pixel open and export or flatten it explicitly.') });
                                        return;
                                    }
                                    await this.saveFile(result.path);
                                }
            }),
            exportFile: Pixel.bindRuntime(runtime, function exportFile() {
                                this.showExportDialog();
            }),
            showExportDialog: Pixel.bindRuntime(runtime, function showExportDialog() {
                                if (!this.canvas.width) return;
                                const dlg = document.createElement('div');
                                dlg.className = 'vd-modal-backdrop';
                                dlg.innerHTML = `<form class="vd-modal" role="dialog">
                                    <div class="vd-modal-title">${this.esc(this.t('pixel.export'))}</div>
                                    <div class="pixel-resize-form">
                                        <label class="pixel-label" for="pixel-export-format-${this.esc(this.windowId)}">${this.esc(this.t('pixel.export_format'))}</label>
                                        <select class="pixel-select" id="pixel-export-format-${this.esc(this.windowId)}" data-export-format>
                                            <option value="png">${this.esc(this.t('pixel.export_png'))}</option>
                                            <option value="jpeg">${this.esc(this.t('pixel.export_jpeg'))}</option>
                                            <option value="webp">${this.esc(this.t('pixel.export_webp'))}</option>
                                        </select>
                                        <label class="pixel-label" for="pixel-export-quality-${this.esc(this.windowId)}">${this.esc(this.t('pixel.export_quality'))}</label>
                                        <input class="vd-modal-input" id="pixel-export-quality-${this.esc(this.windowId)}" type="range" data-export-quality min="50" max="100" value="92" aria-describedby="pixel-export-quality-value-${this.esc(this.windowId)}">
                                        <span id="pixel-export-quality-value-${this.esc(this.windowId)}" data-export-quality-val aria-live="polite">92%</span>
                                    </div>
                                    <div class="vd-modal-actions">
                                        <button type="button" class="vd-button" data-cancel>${this.esc(this.t('pixel.cancel'))}</button>
                                        <button type="submit" class="vd-button vd-button-primary">${this.esc(this.t('pixel.export'))}</button>
                                    </div>
                                </form>`;
                                const close = this.openDialog(dlg);
                                const qSlider = dlg.querySelector('[data-export-quality]');
                                const qVal = dlg.querySelector('[data-export-quality-val]');
                                const format = dlg.querySelector('[data-export-format]');
                                const updateQuality = () => {
                                    qSlider.disabled = format.value === 'png';
                                    qSlider.setAttribute('aria-valuetext', qSlider.value + '%');
                                    qVal.textContent = qSlider.value + '%';
                                };
                                qSlider.addEventListener('input', updateQuality);
                                format.addEventListener('change', updateQuality);
                                updateQuality();
                                dlg.querySelector('form').addEventListener('submit', e => {
                                    e.preventDefault();
                                    const fmt = format.value;
                                    const quality = fmt === 'png' ? undefined : Number(qSlider.value) / 100;
                                    this.exportWithFormat(fmt, quality);
                                    close();
                                });
                                dlg.querySelector('[data-cancel]').addEventListener('click', close);
                                dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
            }),
            exportWithFormat: Pixel.bindRuntime(runtime, function exportWithFormat(format, quality) {
                                const mime = format === 'jpeg' ? 'image/jpeg' : (format === 'webp' ? 'image/webp' : 'image/png');
                                const ext = format === 'jpeg' ? 'jpg' : format;
                                const link = document.createElement('a');
                                link.download = (this.fileName || 'image').replace(/\.[^.]+$/, '') + '.' + ext;
                                link.href = this.flattenToDataURL(mime, quality || 0.92);
                                link.click();
            }),
            // PNG/JPEG/WebP data URL of the visible layers merged, without any adjust or filter preview.
            flattenToDataURL: Pixel.bindRuntime(runtime, function flattenToDataURL(mime, quality) {
                                const flat = this.flattenDocument(this.acquireTempCanvas(this.canvas.width, this.canvas.height));
                                const url = flat.toDataURL(mime || 'image/png', quality);
                                this.releaseTempCanvas(flat);
                                return url;
            }),
            // One AI request at a time: each job owns its AbortController and the document revision it started on.
            beginAIJob: Pixel.bindRuntime(runtime, function beginAIJob() {
                                if (this.state.aiBusy) {
                                    this.notify({ type: 'info', message: this.t('pixel.ai_busy') });
                                    return null;
                                }
                                this.state.aiBusy = true;
                                const controller = new AbortController();
                                this.abortCtrl = controller;
                                // The document revision (open/new) and the history position tell whether anything changed meanwhile.
                                return { controller, rev: this.state.documentRevision, histIdx: this.historyIdx, histEntry: this.history[this.historyIdx] };
            }),
            // Fence for loadImageToCanvas(url, current): it asks once before it resets the document (revision still the job's)
            // and again after its own load, when the revision has legitimately moved on (it checks that one itself).
            aiJobGuard: Pixel.bindRuntime(runtime, function aiJobGuard(job) {
                                let first = true;
                                return () => {
                                    const full = first;
                                    first = false;
                                    return !this.state.disposed && (!job.controller || !job.controller.signal.aborted) &&
                                        (!full || job.rev === this.state.documentRevision) &&
                                        job.histIdx === this.historyIdx && this.history[this.historyIdx] === job.histEntry;
                                };
            }),
            aiResultDiscarded: Pixel.bindRuntime(runtime, function aiResultDiscarded() {
                                if (!this.state.disposed) this.notify({ type: 'info', message: this.t('pixel.ai_result_discarded') });
            }),
            replaceAIResult: Pixel.bindRuntime(runtime, async function replaceAIResult(resp, job) {
                                if (!resp || !resp.url) return undefined;
                                if (!job) job = { rev: this.state.documentRevision, histIdx: this.historyIdx, histEntry: this.history[this.historyIdx] };
                                const documentIsCurrent = () => !this.state.disposed &&
                                    (!job.controller || !job.controller.signal.aborted) &&
                                    job.rev === this.state.documentRevision &&
                                    job.histIdx === this.historyIdx && this.history[this.historyIdx] === job.histEntry;
                                // The document may have become dirty while the request was running. Ask only
                                // after the job fence passes, then check the full revision again after the prompt.
                                if (!documentIsCurrent() || !await this.confirmBeforeLeave() || !documentIsCurrent()) return false;
                                // loadImageToCanvas needs its own one-shot fence because it changes the document revision.
                                const current = this.aiJobGuard(job);
                                if (!await this.loadImageToCanvas(resp.url, current)) return false;
                                this.filePath = resp.path || '';
                                this.fileName = this.filePath ? this.filePath.split('/').pop() : '';
                                return true;
            }),
            endAIJob: Pixel.bindRuntime(runtime, function endAIJob(job) {
                                if (this.abortCtrl === job.controller) this.abortCtrl = null;
                                this.state.aiBusy = false;
            }),
            applyAIResult: Pixel.bindRuntime(runtime, async function applyAIResult(resp, job) {
                                if (!resp || !resp.url) return undefined;
                                if (!job) job = { rev: this.state.documentRevision, histIdx: this.historyIdx, histEntry: this.history[this.historyIdx] };
                                const mode = (this.host.querySelector('[data-ai-result-mode]') || {}).value || 'layer';
                                if (mode === 'layer') {
                                    // "In new layer" never replaces the document. With a full layer stack the result is
                                    // refused: falling through to the replace path would drop every layer and the whole
                                    // undo stack without a warning.
                                    if (this.layers.length >= this.MAX_LAYERS) {
                                        this.notify({ type: 'error', message: this.t('pixel.layer_max', { n: this.MAX_LAYERS }) });
                                        return 'refused';
                                    }
                                    const img = await this.loadImage(resp.url);
                                    // Adding a layer keeps later edits, so only a replaced document invalidates it.
                                    if (this.state.disposed || job.rev !== this.state.documentRevision) return false;
                                    // Layers can be added while the image loads, so the limit is checked again.
                                    if (this.layers.length >= this.MAX_LAYERS) {
                                        this.notify({ type: 'error', message: this.t('pixel.layer_max', { n: this.MAX_LAYERS }) });
                                        return 'refused';
                                    }
                                    const nw = img.naturalWidth;
                                    const nh = img.naturalHeight;
                                    if (nw > this.canvas.width || nh > this.canvas.height) {
                                        this.expandCanvasToFit(nw, nh);
                                    }
                                    this.commitPendingPreviews();
                                    // Layers are document-sized, so the result is drawn at the origin after the document has grown.
                                    this.layers.push(this.createLayer({ name: this.t('pixel.ai_layer'), source: img }));
                                    this.activeLayerIdx = this.layers.length - 1;
                                    this.editMaskMode = false;
                                    this.layersStructureChanged();
                                    this.pushHistory('ai');
                                    return true;
                                }
                                // "Replace canvas": the result becomes the whole document, on purpose.
                                return this.replaceAIResult(resp, job);
            }),
            aiGenerate: Pixel.bindRuntime(runtime, async function aiGenerate() {
                                const prompt = (this.host.querySelector('[data-ai-prompt]') || {}).value || '';
                                if (!prompt.trim()) return;
                                const size = (this.host.querySelector('[data-ai-size]') || {}).value || '1024x1024';
                                const quality = (this.host.querySelector('[data-ai-quality]') || {}).value || 'standard';
                                const style = (this.host.querySelector('[data-ai-style]') || {}).value || 'vivid';
                                const statusEl = this.host.querySelector('[data-ai-status]');
                                const job = this.beginAIJob();
                                if (!job) return;
                                if (statusEl) statusEl.textContent = this.t('pixel.generating');
                                try {
                                    const resp = await this.api('/api/pixel/generate', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ prompt, size, quality, style }),
                                        signal: job.controller.signal
                                    });
                                    let applied = true;
                                    if (resp && resp.url) {
                                        applied = await this.replaceAIResult(resp, job);
                                        if (!applied) this.aiResultDiscarded();
                                    }
                                    if (statusEl) statusEl.textContent = '';
                                    if (applied) this.notify({ type: 'success', message: this.t('pixel.generated') });
                                } catch (err) {
                                    if (statusEl) statusEl.textContent = '';
                                    if (err.name !== 'AbortError') this.notify({ type: 'error', message: this.t('pixel.error_generate') });
                                } finally { this.endAIJob(job); }
            }),
            aiEnhance: Pixel.bindRuntime(runtime, async function aiEnhance() {
                                const prompt = (this.host.querySelector('[data-enhance-prompt]') || {}).value || '';
                                if (!this.canvas.width) return;
                                const statusEl = this.host.querySelector('[data-ai-status]');
                                const job = this.beginAIJob();
                                if (!job) return;
                                if (statusEl) statusEl.textContent = this.t('pixel.generating');
                                try {
                                    const dataURL = this.flattenToDataURL('image/png');
                                    const resp = await this.api('/api/pixel/enhance', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ source_data: dataURL, prompt }),
                                        signal: job.controller.signal
                                    });
                                    let applied = true;
                                    if (resp && resp.url) {
                                        applied = await this.replaceAIResult(resp, job);
                                        if (!applied) this.aiResultDiscarded();
                                    }
                                    if (statusEl) statusEl.textContent = '';
                                    if (applied) this.notify({ type: 'success', message: this.t('pixel.enhanced') });
                                } catch (err) {
                                    if (statusEl) statusEl.textContent = '';
                                    if (err.name !== 'AbortError') this.notify({ type: 'error', message: this.t('pixel.error_generate') });
                                } finally { this.endAIJob(job); }
            }),
            aiRemoveBG: Pixel.bindRuntime(runtime, async function aiRemoveBG() {
                                if (!this.canvas.width) return;
                                const statusEl = this.host.querySelector('[data-ai-status]');
                                const job = this.beginAIJob();
                                if (!job) return;
                                if (statusEl) statusEl.textContent = this.t('pixel.generating');
                                try {
                                    const dataURL = this.flattenToDataURL('image/png');
                                    const resp = await this.api('/api/pixel/remove-bg', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ source_data: dataURL }),
                                        signal: job.controller.signal
                                    });
                                    const applied = await this.applyAIResult(resp, job);
                                    if (statusEl) statusEl.textContent = '';
                                    // 'refused' already notified (layer limit), false means the document changed under the request.
                                    if (applied === true) this.notify({ type: 'success', message: this.t('pixel.remove_bg_done') });
                                    else if (applied === false) this.aiResultDiscarded();
                                } catch (err) {
                                    if (statusEl) statusEl.textContent = '';
                                    if (err.name !== 'AbortError') this.notify({ type: 'error', message: this.t('pixel.error_generate') });
                                } finally { this.endAIJob(job); }
            }),
            aiUpscale: Pixel.bindRuntime(runtime, async function aiUpscale() {
                                if (!this.canvas.width) return;
                                const statusEl = this.host.querySelector('[data-ai-status]');
                                const job = this.beginAIJob();
                                if (!job) return;
                                if (statusEl) statusEl.textContent = this.t('pixel.generating');
                                try {
                                    const dataURL = this.flattenToDataURL('image/png');
                                    const resp = await this.api('/api/pixel/upscale', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ source_data: dataURL, scale: 2 }),
                                        signal: job.controller.signal
                                    });
                                    const applied = await this.applyAIResult(resp, job);
                                    if (statusEl) statusEl.textContent = '';
                                    // 'refused' already notified (layer limit), false means the document changed under the request.
                                    if (applied === true) this.notify({ type: 'success', message: this.t('pixel.upscale_done') });
                                    else if (applied === false) this.aiResultDiscarded();
                                } catch (err) {
                                    if (statusEl) statusEl.textContent = '';
                                    if (err.name !== 'AbortError') this.notify({ type: 'error', message: this.t('pixel.error_generate') });
                                } finally { this.endAIJob(job); }
            }),
            checkAIConfig: Pixel.bindRuntime(runtime, async function checkAIConfig() {
                                try {
                                    const cfg = await this.api('/api/pixel/config');
                                    this.aiConfigured = cfg && cfg.enabled;
                                    this.aiSupportsRemoveBG = !!(cfg && cfg.supports_remove_bg);
                                    this.aiSupportsUpscale = !!(cfg && cfg.supports_upscale);
                                    const statusEl = this.host.querySelector('[data-ai-status]');
                                    if (!this.aiConfigured && statusEl) {
                                        statusEl.textContent = this.t('pixel.no_ai_config');
                                    }
                                    const removeBtn = this.host.querySelector('[data-ai-remove-bg]');
                                    const upscaleBtn = this.host.querySelector('[data-ai-upscale]');
                                    if (removeBtn) {
                                        // With the cutout module the button runs the local/AI-model engine, which needs no image provider.
                                        const usable = typeof this.removeBackground === 'function' || this.aiSupportsRemoveBG;
                                        removeBtn.disabled = !usable;
                                        removeBtn.title = usable ? '' : this.t('pixel.remove_bg_unavailable');
                                    }
                                    if (upscaleBtn) {
                                        upscaleBtn.disabled = !this.aiSupportsUpscale;
                                        upscaleBtn.title = this.aiSupportsUpscale ? '' : this.t('pixel.upscale_unavailable');
                                    }
                                } catch (_) {}
            })
        });
    };
})();

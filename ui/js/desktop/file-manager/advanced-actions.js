    // Advanced File Operations & Favorites for File Manager

    function propertiesViewSnapshot(instance) {
        const pane = instance.splitViewEnabled ? instance[instance.activePane + 'Pane'] : null;
        return {
            pane,
            path: normalizeFmPath(pane ? pane.currentPath : instance.currentPath),
            generation: pane ? pane.navigationGeneration : instance.navigationGeneration
        };
    }

    function propertiesViewStillMatches(instance, view) {
        if (!view) return false;
        if (view.pane) {
            return instance.splitViewEnabled &&
                (instance.leftPane === view.pane || instance.rightPane === view.pane) &&
                normalizeFmPath(view.pane.currentPath) === view.path &&
                view.pane.navigationGeneration === view.generation;
        }
        return !instance.splitViewEnabled && normalizeFmPath(instance.currentPath) === view.path &&
            instance.navigationGeneration === view.generation;
    }

    function refreshOpenPropertiesForFile(instance, directory, files) {
        const dialogs = instance && instance.propertiesDialogs;
        if (!(dialogs instanceof Set)) return;
        const directoryKey = normalizeFmPath(directory);
        const byPath = new Map((Array.isArray(files) ? files : []).map(file => [normalizeFmPath(file.path), file]));
        for (const record of dialogs) {
            if (!record.dialog.isConnected) {
                dialogs.delete(record);
                continue;
            }
            if (isRemote(record.view.pane || instance) || record.directory !== directoryKey || !propertiesViewStillMatches(instance, record.view)) continue;
            const file = byPath.get(record.path);
            if (!file) continue;
            const size = record.dialog.querySelector('[data-fm-prop="size"]');
            const modified = record.dialog.querySelector('[data-fm-prop="modified"]');
            if (size && file.type !== 'directory') size.textContent = fmtBytes(file.size);
            if (modified) modified.textContent = formatDate(file.modified);
        }
    }

    // Properties dialog
    async function showProperties(file) {
        const instance = fm;
        if (!file) return;
        const view = propertiesViewSnapshot(instance);
        const path = normalizeFmPath(file.path);
        const directory = normalizeFmPath(parentPath(file.path));
        const opener = document.activeElement;
        const isDir = file.type === 'directory';
        let itemCount = '';
        if (isDir) {
            try {
                const result = isRemote(instance) ? await storageJSON(storageURL('files', storageLocation(file.path, instance))) : await api('/api/desktop/files?path=' + encodeURIComponent(file.path));
                if (!isLiveInstance(instance) || !propertiesViewStillMatches(instance, view)) return;
                const count = Array.isArray(result.files) ? result.files.length : 0;
                itemCount = `<div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_items'))}</span><span class="fm-prop-value">${esc(count)}</span></div>`;
            } catch (_) {}
        }
        const mimeRow = file.mime_type ? `<div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_mime'))}</span><span class="fm-prop-value">${esc(file.mime_type)}</span></div>` : '';
        const modeRow = file.mode ? `<div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_permissions'))}</span><span class="fm-prop-value">${esc(file.mode)}</span></div>` : '';
        const createdRow = file.created ? `<div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_created'))}</span><span class="fm-prop-value">${esc(formatDate(file.created))}</span></div>` : '';

        const overlay = document.createElement('dialog');
        overlay.className = 'fm-modal-overlay';
        overlay.setAttribute('aria-modal', 'true');
        const typeLabel = isDir ? t('desktop.fm.prop_folder') : t('desktop.fm.prop_file');
        const titleId = 'fm-properties-title-' + Math.random().toString(36).slice(2);
        overlay.setAttribute('aria-labelledby', titleId);
        overlay.innerHTML = `<div class="fm-modal fm-properties">
            <div class="fm-modal-title" id="${titleId}">${esc(t('desktop.fm.properties_title'))}</div>
            <div class="fm-prop-body">
                <div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_name'))}</span><span class="fm-prop-value">${esc(file.name)}</span></div>
                <div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_type'))}</span><span class="fm-prop-value">${esc(typeLabel)}</span></div>
                <div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_size'))}</span><span class="fm-prop-value" data-fm-prop="size">${esc(isDir ? '\u2014' : fmtBytes(file.size))}</span></div>
                <div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_location'))}</span><span class="fm-prop-value">${esc(parentPath(file.path) || '/')}</span></div>
                ${mimeRow}
                ${modeRow}
                <div class="fm-prop-row"><span class="fm-prop-label">${esc(t('desktop.fm.prop_modified'))}</span><span class="fm-prop-value" data-fm-prop="modified">${esc(formatDate(file.modified))}</span></div>
                ${createdRow}
                ${itemCount}
            </div>
            <div class="fm-modal-actions">
                <button type="button" class="fm-btn primary" data-close>${esc(t('desktop.ok'))}</button>
            </div>
        </div>`;
        document.body.appendChild(overlay);
        const record = { dialog: overlay, path, directory, view };
        (instance.propertiesDialogs ||= new Set()).add(record);
        overlay.addEventListener('close', () => {
            instance.propertiesDialogs?.delete(record);
            overlay.remove();
            if (!isLiveInstance(instance)) return;
            if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
            else focusFileItem(file.path);
        }, { once: true });
        overlay.querySelector('[data-close]').addEventListener('click', () => overlay.close());
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.close(); });
        overlay.showModal();
        overlay.querySelector('[data-close]').focus();
    }

    function toggleFavorite(path) {
        const loc = storageLocation(path);
        if (!fm.favorites) fm.favorites = [];
        const idx = fm.favorites.findIndex(fav => locationKey(savedLocation(fav)) === locationKey(loc));
        if (idx === -1) {
            fm.favorites.push(loc);
        } else {
            fm.favorites.splice(idx, 1);
        }
        localStorage.setItem('aurago.fm.favorites', JSON.stringify(fm.favorites));
        renderAll();
    }

    let dragFavSourceIndex = null;
    
    function handleFavDragStart(e) {
        dragFavSourceIndex = parseInt(e.currentTarget.dataset.favIndex);
        e.dataTransfer.effectAllowed = 'move';
        e.stopPropagation();
    }
    
    function handleFavDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        e.stopPropagation();
    }
    
    function handleFavDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        const targetIndex = parseInt(e.currentTarget.dataset.favIndex);
        if (dragFavSourceIndex !== null && dragFavSourceIndex !== targetIndex) {
            const moved = fm.favorites.splice(dragFavSourceIndex, 1)[0];
            fm.favorites.splice(targetIndex, 0, moved);
            localStorage.setItem('aurago.fm.favorites', JSON.stringify(fm.favorites));
            renderAll();
        }
        dragFavSourceIndex = null;
    }

    function handleFavoritesSectionDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        e.stopPropagation();
    }
    
    function handleFavoritesSectionDrop(e) {
        if (isRemote()) return;
        e.preventDefault();
        e.stopPropagation();
        const payload = fileManagerDragPayloadFromEvent(e);
        if (payload) {
            let updated = false;
            payload.paths.forEach(p => {
                // If it's a directory in the files list, or we can check via type if it exists
                const file = fm.files.find(f => f.path === p);
                const isDir = file ? file.type === 'directory' : !p.includes('.'); // fallback check
                if (isDir && !fm.favorites.includes(p)) {
                    fm.favorites.push(p);
                    updated = true;
                }
            });
            if (updated) {
                localStorage.setItem('aurago.fm.favorites', JSON.stringify(fm.favorites));
                renderAll();
            }
        }
    }

    async function compressSelectionToZip() {
        if (isRemote() || isReadonly()) return;
        const instance = fm;
        const selected = getSelectedFiles().map(file => ({ path: file.path, name: file.name }));
        if (selected.length === 0) return;
        const currentPath = instance.currentPath;
        
        let defaultName = 'archive.zip';
        if (selected.length === 1) {
            const base = baseName(selected[0].path);
            defaultName = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) + '.zip' : base + '.zip';
        }
        
        const zipName = await promptDialog(t('desktop.fm.compress_zip'), defaultName);
        if (!zipName || unavailableLocalDestination(instance, currentPath)) return;
        
        const destPath = joinPath(currentPath, zipName);
        
        try {
            withInstance(instance, () => showNotification({ type: 'info', message: t('desktop.fm.copy_progress') }));
            const saved = await api('/api/desktop/archive', {
                method: 'POST',
                body: JSON.stringify({
                    paths: selected.map(f => f.path),
                    dest: destPath
                })
            });
            if (isLiveInstance(instance)) {
                withInstance(instance, () => showNotification({ type: 'success', message: t('desktop.fm.zip_created') }));
                instance.callbacks.refreshDesktop?.();
            }
            await refreshLocalFileMetadata(saved?.path || destPath).catch(() => {});
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (isLiveInstance(instance)) withInstance(instance, () => showNotification({ type: 'error', message: err.message || String(err) }));
        }
    }

    async function extractZip(file, extractHere = true) {
        if (isRemote() || isReadonly()) return;
        const instance = fm;
        const zipPath = file && file.path;
        const currentPath = instance.currentPath;
        if (!zipPath) return;
        let dest = currentPath || '.';
        if (!extractHere) {
            const dialogs = window.AuraDesktopFileDialogs;
            let chosen = '';
            if (dialogs && typeof dialogs.open === 'function') {
                const result = await dialogs.open({ mode: 'select-folder', app: 'files', title: t('desktop.fm.extract_zip_to'), initialPath: currentPath });
                chosen = result && !result.canceled ? (String(result.path || '') || '.') : '';
            } else {
                chosen = await promptDialog(t('desktop.fm.extract_zip_to'), currentPath);
            }
            if (!chosen) return;
            dest = chosen;
        }
        if (unavailableLocalDestination(instance, currentPath) || unavailableLocalDestination(instance, dest)) return;
        
        try {
            await api('/api/desktop/extract', {
                method: 'POST',
                body: JSON.stringify({
                    path: zipPath,
                    dest: dest
                })
            });
            if (isLiveInstance(instance)) {
                withInstance(instance, () => showNotification({ type: 'success', message: t('desktop.fm.zip_extracted') }));
                instance.callbacks.refreshDesktop?.();
            }
            await refreshLocalDirectory(dest).catch(() => {});
        } catch (err) {
            if (isLiveInstance(instance)) withInstance(instance, () => showNotification({ type: 'error', message: err.message || String(err) }));
        }
    }

    function showBatchRenameDialog() {
        if (isRemote()) return;
        const selected = getSelectedFiles();
        if (selected.length === 0) return;
        
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'fm-modal-overlay';
            
            let previewTimer = null;
            let previewGeneration = 0;
            let previewWorker = null;
            let latestPreviews = [];
            let previewValid = false;

            function composePreviews(prefix, suffix, bases, numbering, startNum) {
                return selected.map((file, idx) => {
                    const origName = file.name;
                    const extIndex = origName.lastIndexOf('.');
                    const ext = extIndex !== -1 ? origName.slice(extIndex) : '';
                    const base = bases[idx];
                    let numberStr = '';
                    if (numbering) {
                        const num = parseInt(startNum || '1') + idx;
                        numberStr = String(num).padStart(3, '0');
                    }
                    
                    const newName = `${prefix}${base}${suffix}${numberStr}${ext}`;
                    return { file, origName, newName };
                });
            }

            function sourceBases() {
                return selected.map(file => {
                    const extIndex = file.name.lastIndexOf('.');
                    return extIndex !== -1 ? file.name.slice(0, extIndex) : file.name;
                });
            }

            function renderPreviewError(messageKey) {
                const tableBody = overlay.querySelector('.fm-batch-rename-table-body');
                if (tableBody) {
                    tableBody.innerHTML = `<div class="fm-batch-rename-error" role="alert" style="padding:12px;color:var(--vd-danger,#ef4444)">${esc(t(messageKey))}</div>`;
                }
                const renameButton = overlay.querySelector('[data-rename]');
                if (renameButton) renameButton.disabled = true;
                previewValid = false;
                latestPreviews = [];
            }

            function renderPreviews(previews) {
                latestPreviews = previews;
                previewValid = true;
                const renameButton = overlay.querySelector('[data-rename]');
                if (renameButton) renameButton.disabled = false;
                const tableBody = overlay.querySelector('.fm-batch-rename-table-body');
                if (tableBody) {
                    tableBody.innerHTML = previews.map(p => `
                        <div class="fm-batch-rename-row" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:4px 6px;border-bottom:1px solid rgba(255,255,255,0.03)">
                            <div class="text-ellipsis" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.75rem;color:var(--vd-muted)" title="${esc(p.origName)}">${esc(p.origName)}</div>
                            <div class="text-ellipsis" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.75rem;color:var(--vd-accent, #27c7a6)" title="${esc(p.newName)}">${esc(p.newName)}</div>
                        </div>
                    `).join('');
                }
            }

            function updatePreviewTable() {
                const generation = ++previewGeneration;
                if (previewWorker) {
                    previewWorker.terminate();
                    previewWorker = null;
                }
                const prefix = overlay.querySelector('[name="prefix"]').value;
                const suffix = overlay.querySelector('[name="suffix"]').value;
                const findText = overlay.querySelector('[name="find"]').value;
                const replaceText = overlay.querySelector('[name="replace"]').value;
                const regexMode = overlay.querySelector('[name="regexMode"]').checked;
                const numbering = overlay.querySelector('[name="numbering"]').checked;
                const startNum = overlay.querySelector('[name="startNum"]').value;
                const bases = sourceBases();
                if (!findText) {
                    renderPreviews(composePreviews(prefix, suffix, bases, numbering, startNum));
                    return;
                }
                if (!regexMode) {
                    renderPreviews(composePreviews(prefix, suffix, bases.map(base => base.replaceAll(findText, replaceText)), numbering, startNum));
                    return;
                }
                if (findText.length > 256) {
                    renderPreviewError('desktop.fm.batch_rename_regex_too_long');
                    return;
                }
                previewValid = false;
                const renameButton = overlay.querySelector('[data-rename]');
                if (renameButton) renameButton.disabled = true;
                const version = encodeURIComponent(window.BUILD_VERSION || 'dev');
                const worker = new Worker('/js/desktop/workers/batch-rename-regex-worker.js?v=' + version);
                previewWorker = worker;
                const timeout = window.setTimeout(() => {
                    worker.terminate();
                    if (previewWorker === worker) previewWorker = null;
                    if (generation === previewGeneration) renderPreviewError('desktop.fm.batch_rename_regex_timeout');
                }, 200);
                worker.onmessage = event => {
                    window.clearTimeout(timeout);
                    worker.terminate();
                    if (previewWorker === worker) previewWorker = null;
                    if (generation !== previewGeneration) return;
                    const result = event && event.data ? event.data : {};
                    if (!result.ok || !Array.isArray(result.bases) || result.bases.length !== bases.length) {
                        renderPreviewError('desktop.fm.batch_rename_regex_invalid');
                        return;
                    }
                    renderPreviews(composePreviews(prefix, suffix, result.bases, numbering, startNum));
                };
                worker.onerror = () => {
                    window.clearTimeout(timeout);
                    worker.terminate();
                    if (previewWorker === worker) previewWorker = null;
                    if (generation === previewGeneration) renderPreviewError('desktop.fm.batch_rename_regex_invalid');
                };
            }

            function schedulePreview() {
                window.clearTimeout(previewTimer);
                previewValid = false;
                const renameButton = overlay.querySelector('[data-rename]');
                if (renameButton) renameButton.disabled = true;
                previewTimer = window.setTimeout(updatePreviewTable, 120);
            }
            
            overlay.innerHTML = `<div class="fm-modal fm-batch-rename-modal" style="max-width: 650px; width: 90%">
                <div class="fm-modal-title">${esc(t('desktop.fm.batch_rename_title'))}</div>
                <div class="fm-batch-rename-grid" style="display:grid;grid-template-columns: 240px 1fr; gap:16px; margin: 12px 0;">
                    <div class="fm-batch-rename-fields" style="display:flex;flex-direction:column;gap:8px">
                        <div class="fm-field-group" style="display:flex;flex-direction:column;gap:2px">
                            <label style="font-size:0.7rem;color:var(--vd-muted)">${esc(t('desktop.fm.batch_rename_prefix'))}</label>
                            <input type="text" name="prefix" value="" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box">
                        </div>
                        <div class="fm-field-group" style="display:flex;flex-direction:column;gap:2px">
                            <label style="font-size:0.7rem;color:var(--vd-muted)">${esc(t('desktop.fm.batch_rename_suffix'))}</label>
                            <input type="text" name="suffix" value="" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box">
                        </div>
                        <div class="fm-field-group" style="display:flex;flex-direction:column;gap:2px">
                            <label style="font-size:0.7rem;color:var(--vd-muted)">${esc(t('desktop.fm.batch_rename_find'))}</label>
                            <input type="text" name="find" value="" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box">
                        </div>
                        <div class="fm-field-group" style="display:flex;flex-direction:column;gap:2px">
                            <label style="font-size:0.7rem;color:var(--vd-muted)">${esc(t('desktop.fm.batch_rename_replace'))}</label>
                            <input type="text" name="replace" value="" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box">
                        </div>
                        <div class="fm-field-group fm-checkbox-group" style="display:flex;align-items:center;gap:6px;margin:4px 0">
                            <input type="checkbox" name="regexMode" id="fm-rename-regex" checked>
                            <label for="fm-rename-regex" style="font-size:0.75rem;user-select:none">${esc(t('desktop.fm.batch_rename_regex'))}</label>
                        </div>
                        <div class="fm-field-group fm-checkbox-group" style="display:flex;align-items:center;gap:6px;margin:4px 0">
                            <input type="checkbox" name="numbering" id="fm-rename-num">
                            <label for="fm-rename-num" style="font-size:0.75rem;user-select:none">${esc(t('desktop.fm.batch_rename_numbering'))}</label>
                        </div>
                        <div class="fm-field-group" style="display:none;flex-direction:column;gap:2px" id="fm-rename-start-group">
                            <label style="font-size:0.7rem;color:var(--vd-muted)">${esc(t('desktop.fm.batch_rename_start_number'))}</label>
                            <input type="number" name="startNum" value="1" min="1" step="1" style="width:100%;box-sizing:border-box">
                        </div>
                    </div>
                    <div class="fm-batch-rename-preview-panel" style="border:1px solid var(--vd-border);background:rgba(0,0,0,0.15);border-radius:6px;display:flex;flex-direction:column;height:240px;overflow:hidden">
                        <div class="fm-batch-rename-table-header" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:6px;background:rgba(255,255,255,0.02);border-bottom:1px solid var(--vd-border);font-size:0.75rem;color:var(--vd-muted);font-weight:600">
                            <div>${esc(t('desktop.fm.batch_rename_original'))}</div>
                            <div>${esc(t('desktop.fm.batch_rename_new_name'))}</div>
                        </div>
                        <div class="fm-batch-rename-table-body" style="flex:1;overflow-y:auto;padding:2px 0"></div>
                    </div>
                </div>
                <div class="fm-modal-actions">
                    <button type="button" class="fm-btn" data-cancel>${esc(t('desktop.cancel'))}</button>
                    <button type="button" class="fm-btn primary" data-rename>${esc(t('desktop.fm.batch_rename'))}</button>
                </div>
            </div>`;
            
            document.body.appendChild(overlay);
            
            const inputs = overlay.querySelectorAll('input');
            inputs.forEach(input => {
                input.addEventListener('input', schedulePreview);
            });
            
            const numCheck = overlay.querySelector('[name="numbering"]');
            numCheck.addEventListener('change', e => {
                const startGroup = overlay.querySelector('#fm-rename-start-group');
                startGroup.style.display = e.target.checked ? 'flex' : 'none';
                schedulePreview();
            });
            
            updatePreviewTable();
            
            const cleanup = result => {
                window.clearTimeout(previewTimer);
                previewGeneration += 1;
                if (previewWorker) previewWorker.terminate();
                previewWorker = null;
                overlay.remove();
                resolve(result);
            };
            overlay.querySelector('[data-cancel]').addEventListener('click', () => cleanup(null));
            overlay.querySelector('[data-rename]').addEventListener('click', () => {
                if (!previewValid) return;
                const payload = latestPreviews.map(p => ({
                    old_path: p.file.path,
                    new_name: p.newName
                }));
                cleanup(payload);
            });
            
            overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(null); });
        });
    }

    async function executeBatchRename() {
        if (isRemote()) return;
        const instance = fm;
        if (isReadonly()) return;
        const directory = instance.currentPath;
        const payload = await withInstance(instance, () => showBatchRenameDialog());
        if (!payload || !payload.length || unavailableLocalDestination(instance, directory)) return;
        
        try {
            await api('/api/desktop/batch-rename', {
                method: 'POST',
                body: JSON.stringify({ operations: payload })
            });
            if (!isLiveInstance(instance)) return;
            withInstance(instance, () => {
                showNotification({ type: 'success', message: t('desktop.fm.batch_rename_success') });
                refresh();
            });
        } catch (err) {
            if (isLiveInstance(instance)) withInstance(instance, () => showNotification({ type: 'error', message: err.message || String(err) }));
        }
    }

    async function createNewFileWithTemplate() {
        if (isReadonly()) return;
        
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.className = 'fm-modal-overlay';
            
            const templates = [
                { ext: 'txt', labelKey: 'desktop.fm.new_file_kind_txt', content: '' },
                { ext: 'md', labelKey: 'desktop.fm.new_file_kind_md', content: '# Document Title\n\n' },
                { ext: 'py', labelKey: 'desktop.fm.new_file_kind_py', content: '#!/usr/bin/env python3\n\ndef main():\n    print("Hello, World!")\n\nif __name__ == "__main__":\n    main()\n' },
                { ext: 'go', labelKey: 'desktop.fm.new_file_kind_go', content: 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello, World!")\n}\n' },
                { ext: 'js', labelKey: 'desktop.fm.new_file_kind_js', content: '// JavaScript Document\nconsole.log("Hello, World!");\n' },
                { ext: 'json', labelKey: 'desktop.fm.new_file_kind_json', content: '{\n  "key": "value"\n}\n' },
                { ext: 'yaml', labelKey: 'desktop.fm.new_file_kind_yaml', content: 'key: value\n' },
                { ext: 'sh', labelKey: 'desktop.fm.new_file_kind_sh', content: '#!/bin/bash\necho "Hello, World!"\n' },
                { ext: 'html', labelKey: 'desktop.fm.new_file_kind_html', content: '<!DOCTYPE html>\n<html>\n<head>\n    <title>Page Title</title>\n</head>\n<body>\n    <h1>Hello, World!</h1>\n</body>\n</html>\n' },
                { ext: 'css', labelKey: 'desktop.fm.new_file_kind_css', content: 'body {\n    background-color: #f0f0f0;\n}\n' }
            ];
            
            const options = templates.map(item => `<option value="${item.ext}">${esc(t(item.labelKey))} (.${item.ext})</option>`).join('');
            
            overlay.innerHTML = `<form class="fm-modal">
                <div class="fm-modal-title">${esc(t('desktop.fm.new_file_template'))}</div>
                <div class="fm-field-group" style="margin-bottom: 12px; display:flex; flex-direction:column; gap:4px">
                    <label style="font-size:0.75rem;color:var(--vd-muted)">${esc(t('desktop.fm.new_file_prompt'))}</label>
                    <input type="text" name="filename" value="${esc(t('desktop.new_file_default'))}" autocomplete="off" spellcheck="false" style="width:100%;box-sizing:border-box">
                </div>
                <div class="fm-field-group" style="margin-bottom: 16px; display:flex; flex-direction:column; gap:4px">
                    <label style="font-size:0.75rem;color:var(--vd-muted)">${esc(t('desktop.fm.new_file_template_label'))}</label>
                    <select name="template" style="width:100%;box-sizing:border-box;background:#1a1a1a;color:var(--vd-text);border:1px solid var(--vd-border);padding:6px;border-radius:4px">${options}</select>
                </div>
                <div class="fm-modal-actions">
                    <button type="button" class="fm-btn" data-cancel>${esc(t('desktop.cancel'))}</button>
                    <button type="submit" class="fm-btn primary">${esc(t('desktop.ok'))}</button>
                </div>
            </form>`;
            
            document.body.appendChild(overlay);
            const input = overlay.querySelector('[name="filename"]');
            const select = overlay.querySelector('[name="template"]');
            
            select.addEventListener('change', e => {
                const ext = e.target.value;
                const currentName = input.value;
                const dotIdx = currentName.lastIndexOf('.');
                const base = dotIdx !== -1 ? currentName.slice(0, dotIdx) : currentName;
                input.value = base + '.' + ext;
            });
            
            const cleanup = result => { overlay.remove(); resolve(result); };
            overlay.querySelector('form').addEventListener('submit', e => {
                e.preventDefault();
                const name = input.value.trim();
                const ext = select.value;
                const tmpl = templates.find(t => t.ext === ext);
                cleanup(name ? { name, content: tmpl ? tmpl.content : '' } : null);
            });
            overlay.querySelector('[data-cancel]').addEventListener('click', () => cleanup(null));
            overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(null); });
            
            input.focus();
            input.select();
        });
    }

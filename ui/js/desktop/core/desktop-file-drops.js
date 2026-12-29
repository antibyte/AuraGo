    const DESKTOP_FILE_DRAG_TYPE = 'application/x-aurago-desktop-files';

    function desktopDropJoinPath(base, name) {
        const left = String(base || '').replace(/\\/g, '/').replace(/\/+$/, '');
        const right = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        return left ? (right ? left + '/' + right : left) : right;
    }

    function desktopDropBaseName(path) {
        const parts = normalizeDesktopPath(path).split('/').filter(Boolean);
        return parts.pop() || '';
    }

    function desktopFilePathInfo(path) {
        const cleanPath = normalizeDesktopPath(path);
        const name = desktopDropBaseName(cleanPath);
        const dot = name.lastIndexOf('.');
        return {
            path: cleanPath,
            name,
            ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
        };
    }

    function desktopDropNameCandidate(name, index) {
        if (index <= 1) return name;
        const dot = name.lastIndexOf('.');
        if (dot > 0) return name.slice(0, dot) + ' (' + index + ')' + name.slice(dot);
        return name + ' (' + index + ')';
    }

    function dataTransferHasType(dataTransfer, type) {
        return Array.from((dataTransfer && dataTransfer.types) || []).includes(type);
    }

    function hasDesktopFileDragPayload(event) {
        return dataTransferHasType(event && event.dataTransfer, DESKTOP_FILE_DRAG_TYPE);
    }

    function hasDesktopHostFileDrag(event) {
        return dataTransferHasType(event && event.dataTransfer, 'Files');
    }

    function desktopFileClipboard() {
        const clipboard = window.AuraDesktopFileClipboard;
        if (!clipboard || !Array.isArray(clipboard.paths) || clipboard.paths.length === 0) return null;
        const mode = clipboard.mode === 'copy' ? 'copy' : 'cut';
        const paths = clipboard.paths.map(normalizeDesktopPath).filter(Boolean);
        return paths.length ? { mode, paths } : null;
    }

    function setDesktopFileClipboard(mode, paths) {
        const cleanPaths = [...new Set((paths || []).map(normalizeDesktopPath).filter(Boolean))];
        if (!cleanPaths.length) {
            window.AuraDesktopFileClipboard = null;
            return;
        }
        window.AuraDesktopFileClipboard = { mode: mode === 'copy' ? 'copy' : 'cut', paths: cleanPaths };
        window.dispatchEvent(new CustomEvent('aurago:desktop-file-clipboard'));
    }

    function hasDesktopFileClipboard() {
        return !!window.AuraDesktopFileClipboard?.entries?.length || !!desktopFileClipboard();
    }

    async function transferCloudFilesToLocal(entries, path, mode, clipboard) {
        if ((state.bootstrap || {}).readonly) return;
        openApp('files', { path });
        const id = state.activeWindowId;
        const end = Date.now() + 5000;
        const target = { path };
        while (!window.FileManager?.storageReady(id, target)) {
            if (target.cancelled) return false;
            if (!state.windows.has(id) || Date.now() > end) throw new Error(t('desktop.load_failed'));
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        const result = await window.FileManager.transferStorage(id, entries, { provider: 'local', path }, mode, clipboard);
        await loadBootstrap();
        return result;
    }

    function desktopFileDragPayload(event) {
        const dataTransfer = event && event.dataTransfer;
        if (!dataTransfer || !hasDesktopFileDragPayload(event)) return null;
        try {
            const payload = JSON.parse(dataTransfer.getData(DESKTOP_FILE_DRAG_TYPE) || '{}');
            const paths = Array.isArray(payload.paths) ? payload.paths.map(normalizeDesktopPath).filter(Boolean) : [];
            return paths.length ? { paths } : null;
        } catch (_) {
            const path = normalizeDesktopPath(dataTransfer.getData('text/plain'));
            return path ? { paths: [path] } : null;
        }
    }

    async function uniqueDesktopDestination(src, existingNames) {
        const name = desktopDropBaseName(src) || 'item';
        for (let index = 1; index < 1000; index += 1) {
            const candidate = desktopDropNameCandidate(name, index);
            if (!existingNames.has(candidate.toLowerCase())) {
                existingNames.add(candidate.toLowerCase());
                return desktopDropJoinPath('Desktop', candidate);
            }
        }
        const fallback = name + ' ' + Date.now();
        existingNames.add(fallback.toLowerCase());
        return desktopDropJoinPath('Desktop', fallback);
    }

    async function uniqueDestinationInFolder(src, destBase, existingNames) {
        const name = desktopDropBaseName(src) || 'item';
        for (let index = 1; index < 1000; index += 1) {
            const candidate = desktopDropNameCandidate(name, index);
            if (!existingNames.has(candidate.toLowerCase())) {
                existingNames.add(candidate.toLowerCase());
                return desktopDropJoinPath(destBase, candidate);
            }
        }
        const fallback = name + ' ' + Date.now();
        existingNames.add(fallback.toLowerCase());
        return desktopDropJoinPath(destBase, fallback);
    }

    async function refreshAfterDesktopFileDrop(options) {
        await loadBootstrap();
        if (window.FileManager?.refreshLocalInstances) return window.FileManager.refreshLocalInstances();
        if (options && options.refreshActiveFileManager === false) return;
        const active = state.windows.get(state.activeWindowId);
        if (active && active.appId === 'files') renderFiles(active.id, state.filesPath);
    }

    function desktopFileDropExcludedIconIds(paths) {
        return new Set((paths || []).map(path => {
            const cleanPath = normalizeDesktopPath(path);
            return cleanPath ? 'desktop-entry-' + cleanPath : '';
        }).filter(Boolean));
    }

    function desktopFileDropIconPosition(left, top, usedCells) {
        if (desktopIconGridEnabled()) return desktopIconGridNearestFreePosition(left, top, usedCells);
        return clampDesktopIconPosition(left, top);
    }

    async function moveDraggedFilesToDesktop(paths, clientX, clientY) {
        if (desktopReadonly()) return;
        const cleanPaths = [...new Set((paths || []).map(normalizeDesktopPath).filter(Boolean))];
        if (!cleanPaths.length) return;
        const body = await api('/api/desktop/files?path=' + encodeURIComponent('Desktop'));
        const entries = Array.isArray(body.files) ? body.files : [];
        const existingNames = new Set(entries.map(entry => String(entry.name || desktopDropBaseName(entry.path)).toLowerCase()));
        const basePos = clampDesktopIconPosition(clientX - 40, clientY - 44);
        let usedCells = desktopIconGridEnabled() ? desktopIconGridUsedCells(desktopFileDropExcludedIconIds(cleanPaths)) : null;
        let offset = 0;
        const moves = [];
        try {
            for (const src of cleanPaths) {
                if (src === 'Desktop') continue;
                let newPath = src;
                if (!src.toLowerCase().startsWith('desktop/')) {
                    newPath = await uniqueDesktopDestination(src, existingNames);
                    const result = await api('/api/desktop/file', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ old_path: src, new_path: newPath })
                    });
                    moves.push(result);
                    newPath = normalizeDesktopPath(result.path) || newPath;
                }
                const iconPos = desktopFileDropIconPosition(basePos.x + offset, basePos.y + offset, usedCells);
                saveIconPosition('desktop-entry-' + newPath, iconPos.x, iconPos.y);
                offset += 18;
            }
        } finally {
            window.AuraDesktopFileHistory?.record(moves, t('desktop.file_history_move'));
            try { await refreshAfterDesktopFileDrop(); }
            catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
        }
        desktopSound('file.drop');
    }

    async function uploadHostFilesToDesktop(files, clientX, clientY) {
        const hostFiles = Array.from(files || []).filter(Boolean);
        if (!hostFiles.length) return;
        if ((state.bootstrap || {}).readonly) {
            showDesktopNotification({
                title: t('desktop.notification'),
                message: t('desktop.file_dialog_readonly')
            });
            return;
        }
        const basePos = clampDesktopIconPosition(clientX - 40, clientY - 44);
        let usedCells = desktopIconGridEnabled() ? desktopIconGridUsedCells() : null;
        let offset = 0;
        try {
            for (const file of hostFiles) {
                const form = new FormData();
                form.append('path', 'Desktop');
                form.append('unique', '1');
                form.append('file', file);
                const body = await api('/api/desktop/upload', { method: 'POST', body: form, headers: { 'X-AuraGo-Require-Directory': '1' } });
                const uploadedPath = normalizeDesktopPath(body.path);
                if (!uploadedPath) continue;
                const iconPos = desktopFileDropIconPosition(basePos.x + offset, basePos.y + offset, usedCells);
                saveIconPosition('desktop-entry-' + uploadedPath, iconPos.x, iconPos.y);
                offset += 18;
            }
            desktopSound('file.drop');
        } finally {
            if (offset) {
                try { await refreshAfterDesktopFileDrop(); }
                catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
            }
        }
    }

    async function pasteDesktopFileClipboard(destBase, options) {
        if (desktopReadonly()) return;
        const clipboardState = window.AuraDesktopFileClipboard;
        if (clipboardState?.entries?.length) return transferCloudFilesToLocal(clipboardState.entries, destBase == null ? 'Desktop' : destBase, clipboardState.mode === 'cut' ? 'move' : 'copy', clipboardState);
        const clipboard = desktopFileClipboard();
        if (!clipboard) return;
        const targetBase = normalizeDesktopPath(destBase == null ? 'Desktop' : destBase);
        const body = await api('/api/desktop/files?path=' + encodeURIComponent(targetBase));
        const entries = Array.isArray(body.files) ? body.files : [];
        const existingNames = new Set(entries.map(entry => String(entry.name || desktopDropBaseName(entry.path)).toLowerCase()));
        const clientX = options && Number.isFinite(options.clientX) ? options.clientX : 48;
        const clientY = options && Number.isFinite(options.clientY) ? options.clientY : 48;
        const basePos = clampDesktopIconPosition(clientX - 40, clientY - 44);
        let usedCells = desktopIconGridEnabled() ? desktopIconGridUsedCells(desktopFileDropExcludedIconIds(clipboard.mode === 'cut' ? clipboard.paths : [])) : null;
        let offset = 0;
        const moves = [];
        const movedSources = new Set();
        let changed = false;
        try {
            for (const src of clipboard.paths) {
                const naturalPath = desktopDropJoinPath(targetBase, desktopDropBaseName(src) || 'item');
                if (clipboard.mode === 'cut' && naturalPath === src) continue;
                let newPath = await uniqueDestinationInFolder(src, targetBase, existingNames);
                if (options && typeof options.shouldContinue === 'function' && !options.shouldContinue()) return;
                if (newPath === src) continue;
                if (clipboard.mode === 'copy') {
                    await api('/api/desktop/copy', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'X-AuraGo-Require-Directory': '1' },
                        body: JSON.stringify({ source_path: src, dest_path: newPath })
                    });
                } else {
                    const result = await api('/api/desktop/file', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', 'X-AuraGo-Require-Directory': '1' },
                        body: JSON.stringify({ old_path: src, new_path: newPath })
                    });
                    moves.push(result);
                    movedSources.add(src);
                    newPath = normalizeDesktopPath(result.path) || newPath;
                }
                changed = true;
                if (options && typeof options.shouldContinue === 'function' && !options.shouldContinue()) return;
                if (targetBase.toLowerCase() === 'desktop') {
                    const iconPos = desktopFileDropIconPosition(basePos.x + offset, basePos.y + offset, usedCells);
                    saveIconPosition('desktop-entry-' + newPath, iconPos.x, iconPos.y);
                    offset += 18;
                }
            }
        } finally {
            window.AuraDesktopFileHistory?.record(moves, t('desktop.file_history_move'));
            if (movedSources.size && window.AuraDesktopFileClipboard === clipboardState) {
                const remaining = clipboard.paths.filter(path => !movedSources.has(path));
                window.AuraDesktopFileClipboard = remaining.length ? Object.assign({}, clipboardState, { paths: remaining }) : null;
            }
            if (changed) {
                try { await refreshAfterDesktopFileDrop(options); }
                catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
            }
        }
        if (options && typeof options.shouldContinue === 'function' && !options.shouldContinue()) return;
        if (clipboard.mode === 'cut' && window.AuraDesktopFileClipboard === clipboardState) window.AuraDesktopFileClipboard = null;
        desktopSound('file.drop');
    }

    function wireDesktopFileIconDrag(btn) {
        if (!btn) return;
        if (isTrashIcon(btn)) { wireDesktopFileTrashDrop(btn); return; }
        if (btn.dataset.desktopEntry !== 'true') return;
        btn.draggable = true;
        btn.addEventListener('dragstart', event => {
            const path = normalizeDesktopPath(btn.dataset.path || '');
            if (!path) return;
            event.dataTransfer.effectAllowed = 'copyMove';
            event.dataTransfer.setData('text/plain', path);
            event.dataTransfer.setData(DESKTOP_FILE_DRAG_TYPE, JSON.stringify({ source: 'desktop', paths: [path] }));
            btn.classList.add('vd-dragging');
        });
        btn.addEventListener('dragend', () => btn.classList.remove('vd-dragging'));
    }

    function wireDesktopFileTrashDrop(btn) {
        btn.addEventListener('dragover', event => {
            if (!hasDesktopFileDragPayload(event)) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            btn.classList.add('vd-trash-drop-target');
        });
        btn.addEventListener('dragleave', () => btn.classList.remove('vd-trash-drop-target'));
        btn.addEventListener('drop', async event => {
            const payload = desktopFileDragPayload(event);
            if (!payload) return;
            event.preventDefault();
            event.stopPropagation();
            btn.classList.remove('vd-trash-drop-target');
            try {
                await movePathsToTrash(payload.paths);
            } catch (err) {
                showDesktopNotification({ title: t('desktop.notification'), message: err.message });
            }
        });
    }

    function isDesktopFileDropSurface(event) {
        return !event.defaultPrevented && (event.target === $('vd-workspace') || $('vd-icons')?.contains(event.target));
    }

    function handleDesktopFileDragOver(event) {
        const workspace = $('vd-workspace');
        if (!isDesktopFileDropSurface(event)) {
            workspace?.classList.remove('vd-desktop-file-drop-target');
            return;
        }
        if (!hasDesktopFileDragPayload(event) && !hasDesktopHostFileDrag(event) && !dataTransferHasType(event.dataTransfer, 'application/x-aurago-storage-files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = hasDesktopHostFileDrag(event) ? 'copy' : 'move';
        if (workspace) workspace.classList.add('vd-desktop-file-drop-target');
    }

    function handleDesktopFileDragLeave(event) {
        if (event.currentTarget !== event.target) return;
        const workspace = $('vd-workspace');
        if (workspace) workspace.classList.remove('vd-desktop-file-drop-target');
    }

    async function handleDesktopFileDrop(event) {
        $('vd-workspace')?.classList.remove('vd-desktop-file-drop-target');
        if (!isDesktopFileDropSurface(event)) return;
        if (dataTransferHasType(event.dataTransfer, 'application/x-aurago-storage-files')) {
            event.preventDefault(); event.stopPropagation();
            try {
                const payload = JSON.parse(event.dataTransfer.getData('application/x-aurago-storage-files'));
                await transferCloudFilesToLocal(payload.entries || [], 'Desktop', event.ctrlKey ? 'copy' : 'move');
            } catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
            return;
        }
        const payload = desktopFileDragPayload(event);
        if (payload) {
            event.preventDefault();
            event.stopPropagation();
            try {
                await moveDraggedFilesToDesktop(payload.paths, event.clientX, event.clientY);
            } catch (err) {
                showDesktopNotification({ title: t('desktop.notification'), message: err.message });
            }
            return;
        }
        if (!hasDesktopHostFileDrag(event)) return;
        event.preventDefault();
        event.stopPropagation();
        try {
            await uploadHostFilesToDesktop(event.dataTransfer.files, event.clientX, event.clientY);
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    function wireDesktopFileDrops() {
        const workspace = $('vd-workspace');
        if (!workspace || workspace.dataset.fileDropBound === 'true') return;
        workspace.dataset.fileDropBound = 'true';
        workspace.addEventListener('dragover', handleDesktopFileDragOver);
        workspace.addEventListener('dragleave', handleDesktopFileDragLeave);
        workspace.addEventListener('drop', handleDesktopFileDrop);
    }

    window.AuraDesktopFileOps = {
        dragType: DESKTOP_FILE_DRAG_TYPE,
        hasDragPayload: hasDesktopFileDragPayload,
        readDragPayload: desktopFileDragPayload,
        pathInfo: desktopFilePathInfo,
        setClipboard: setDesktopFileClipboard,
        getClipboard: desktopFileClipboard,
        hasClipboard: hasDesktopFileClipboard,
        paste: pasteDesktopFileClipboard
    };

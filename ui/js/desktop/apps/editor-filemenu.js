    async function renderFiles(id, path) {
        const host = contentEl(id);
        if (!host) return;
        const initialLocation = (path && typeof path === 'object') ? path : state.windows.get(id)?.context?.storage || { provider: 'local', path: path || '' };
        if (initialLocation.provider === 'local') state.filesPath = initialLocation.path;
        if (window.FileManager && typeof window.FileManager.render === 'function') {
            window.FileManager.render(host, id, initialLocation, Object.assign(desktopFileDialogContext(), {
                esc,
                api,
                t,
                fmtBytes,
                iconMarkup,
                iconForFile,
                iconForDirectory,
                showContextMenu,
                closeContextMenu,
                promptDialog,
                confirmDialog,
                storageConflict: (conflict, signal) => modalDialog({
                    title: t('desktop.file_conflict_title'),
                    message: t('desktop.file_conflict_message').replace('{{path}}', conflict.path || ''),
                    signal,
                    choices: [
                        { value: 'replace', label: t('desktop.file_conflict_replace'), disabled: !conflict.version || conflict.directory },
                        { value: 'copy', label: t('desktop.file_conflict_copy') }
                    ]
                }),
                showNotification: showDesktopNotification,
                readonly: !!((state.bootstrap || {}).readonly),
                maxFileSize: Number((((state.bootstrap || {}).workspace || {}).max_file_size) || 0),
                setWindowMenus,
                clearWindowMenus,
                wireContextMenuBoundary,
                openFile: (entry) => {
                    const entryName = entry.name || entry.path || '';
                    // Bookshelf formats must be routed before the generic ZIP handler (notably .fb2.zip).
                    if (/\.(epub|mobi|azw|azw3|fb2(?:\.zip)?|cbz|cbr|lit|pdb|lrf)$/i.test(entryName)) {
                        const associationExtension = /\.fb2\.zip$/i.test(entryName) ? 'fb2.zip' : fileExtension(entryName);
                        const savedDefault = typeof defaultAppForExtension === 'function'
                            ? defaultAppForExtension(associationExtension) || (associationExtension === 'fb2.zip' ? defaultAppForExtension('fb2') : '')
                            : '';
                        const storage = state.windows.get(id)?.context?.storage || initialLocation || { provider: 'local', mount_id: '' };
                        return openApp(savedDefault || 'bookshelf', {
                            path: entry.path,
                            provider: storage.provider || 'local',
                            mount_id: storage.mount_id || ''
                        });
                    }
                    if (desktopIsArchiveFile(entry.name || entry.path)) return openApp('zipper', { path: entry.path });
                    if (/\.lyl$/i.test(entry.name || entry.path)) return openApp('layerling', { path: entry.path });
                    if (/\.aurasynth$/i.test(entry.name || entry.path)) return openApp('synth-studio', { path: entry.path });
                    if (/\.bas$/i.test(entry.name || entry.path)) return openApp((typeof defaultAppForExtension === 'function' && defaultAppForExtension('bas')) || 'wasbas', { path: entry.path });
                    if (isWriterFile(entry)) return openApp('writer', { path: entry.path });
                    if (isSheetsFile(entry)) return openApp('sheets', { path: entry.path }); if (is3DFile(entry)) return openApp('viewer-3d', { path: entry.path });
                    if (isWindowImageFile(entry)) return openApp('viewer', { path: entry.path });
                    if (isPixelImageFile(entry)) return openApp('pixel', { path: entry.path });
                    if (isViewerFile(entry)) return openApp('viewer', { path: entry.path });
        if (entry.web_path || entryLooksPlayableMedia(entry)) return openMediaPreview(entry);
                    openEditorFile(entry.path);
                },
                openMedia: (entry) => openMediaPreview(entry),
                openApp: (appId, ctx) => appId === 'store-ziro-designer' && !allApps().some(app => app.id === appId) ? openApp('software-store', { app_id: 'ziro-designer' }) : openApp(appId, ctx),
                addFileToChat: (entry) => addFileContextToChat(entry),
                askAgentAboutFile: (entry) => askAgentAboutFile(entry),
                refreshDesktop: loadBootstrap,
                restoreFromTrash: restorePathsFromTrash,
                moveToTrash: movePathsToTrash,
                emptyTrash,
                onPathChange: (newPath, location) => {
                    if (!location || location.provider === 'local') state.filesPath = newPath;
                    const item = state.windows.get(id);
                    if (item) {
                        item.context = Object.assign({}, item.context, { path: newPath, storage: location });
                        scheduleSessionPersist();
                        const subtitle = item.element.querySelector('.vd-window-subtitle');
                        if (subtitle) subtitle.textContent = (location && location.provider !== 'local' ? location.provider + ' · ' : '') + (newPath || t('desktop.workspace_root'));
                    }
                },
                directories: (state.bootstrap && state.bootstrap.workspace && state.bootstrap.workspace.directories) || []
            }));
            return;
        }
        // Fallback: old file browser if FileManager module is not loaded
        host.innerHTML = `<div class="vd-panel">
            <div class="vd-toolbar">
                <button class="vd-tool-button" type="button" data-action="up">${iconMarkup('arrow-up', 'U', 'vd-tool-icon', 15)}<span>${esc(t('desktop.up'))}</span></button>
                <button class="vd-tool-button" type="button" data-action="new-file">${iconMarkup('file-plus', '+', 'vd-tool-icon', 15)}<span>${esc(t('desktop.new_file'))}</span></button>
                <button class="vd-tool-button" type="button" data-action="new-folder">${iconMarkup('folder-plus', '+', 'vd-tool-icon', 15)}<span>${esc(t('desktop.new_folder'))}</span></button>
                <span class="vd-path">${esc(state.filesPath || t('desktop.workspace_root'))}</span>
            </div>
            <div class="vd-file-list">${esc(t('desktop.loading'))}</div>
        </div>`;
        host.querySelector('[data-action="up"]').addEventListener('click', () => {
            const parts = state.filesPath.split('/').filter(Boolean);
            parts.pop();
            renderFiles(id, parts.join('/'));
        });
        host.querySelector('[data-action="new-file"]').addEventListener('click', () => openApp('editor', { path: workspaceJoinPath(state.filesPath, 'untitled.txt'), content: '' }));
        host.querySelector('[data-action="new-folder"]').addEventListener('click', () => createFolderInPath(state.filesPath));
        setFallbackFileMenus(id, state.filesPath);
        try {
            const body = await api('/api/desktop/files?path=' + encodeURIComponent(state.filesPath));
            const files = body.files || [];
            host.querySelector('.vd-file-list').innerHTML = files.length ? files.map(file => `<div class="vd-file-row" data-type="${esc(file.type)}" data-path="${esc(file.path)}" data-web-path="${esc(file.web_path || '')}" data-media-kind="${esc(file.media_kind || '')}" data-mime-type="${esc(file.mime_type || '')}">
                ${iconMarkup(iconForFile(file), file.type === 'directory' ? 'D' : file.name, 'vd-sprite-file', 26, file.type === 'directory' ? 'folder' : 'icon')}
                <span class="vd-file-name">${esc(file.name)}</span>
                <span class="vd-file-meta">${esc(file.type === 'directory' ? t('desktop.folder') : fmtBytes(file.size))}</span>
            </div>`).join('') : `<div class="vd-empty">${esc(t('desktop.empty_folder'))}</div>`;
            host.querySelectorAll('.vd-file-row').forEach(row => {
                row.addEventListener('dblclick', () => {
                    if (row.dataset.type === 'directory') renderFiles(id, row.dataset.path);
                    else openDesktopFileEntry(row);
                });
                row.addEventListener('click', () => {
                    host.querySelectorAll('.vd-file-row').forEach(item => item.classList.toggle('selected', item === row));
                });
                row.addEventListener('contextmenu', event => {
                    event.preventDefault();
                    const actions = [
                        { label: t('desktop.context_open'), icon: 'folder-open', fallback: 'O', action: () => row.dataset.type === 'directory' ? renderFiles(id, row.dataset.path) : openDesktopFileEntry(row) },
                        { label: t('desktop.context_rename'), icon: 'edit', fallback: 'E', action: () => renamePath(row.dataset.path) },
                        { label: t(isInsideTrashPath(row.dataset.path) ? 'desktop.app_delete_permanent' : 'desktop.context_delete'), icon: 'trash', fallback: 'X', danger: true, action: () => deletePath(row.dataset.path) },
                    ];
                    if (row.dataset.type === 'file') {
                        const entry = {
                            name: row.querySelector('.vd-file-name') ? row.querySelector('.vd-file-name').textContent : row.dataset.path,
                            path: row.dataset.path,
                            web_path: row.dataset.webPath || '',
                            media_kind: row.dataset.mediaKind || '',
                            mime_type: row.dataset.mimeType || ''
                        };
                        actions.push(
                            { separator: true },
                            { label: t('desktop.fm.add_to_chat'), icon: 'chat', fallback: 'A', action: () => addFileContextToChat(entry) },
                            { label: t('desktop.fm.ask_agent'), icon: 'agent', fallback: 'Q', action: () => askAgentAboutFile(entry) }
                        );
                    }
                    if (row.dataset.webPath) {
                        actions.push({ label: t('desktop.media_download'), icon: 'download', fallback: 'D', action: () => downloadMediaPath(row.dataset.webPath, row.querySelector('.vd-file-name').textContent) });
                    } else if (row.dataset.type === 'file') {
                        actions.push({ label: t('desktop.media_download'), icon: 'download', fallback: 'D', action: () => downloadDesktopPath(row.dataset.path, row.querySelector('.vd-file-name').textContent) });
                    }
                    actions.push(
                        { separator: true },
                        { label: t('desktop.context_properties'), icon: 'info', fallback: 'i', action: () => showProperties(row.querySelector('.vd-file-name').textContent, {
                            name: row.querySelector('.vd-file-name') ? row.querySelector('.vd-file-name').textContent : row.dataset.path,
                            path: row.dataset.path,
                            type: row.dataset.type === 'directory' ? 'directory' : 'file',
                            web_path: row.dataset.webPath || '',
                            media_kind: row.dataset.mediaKind || '',
                            mime_type: row.dataset.mimeType || ''
                        }) }
                    );
                    showContextMenu(event.clientX, event.clientY, actions);
                });
            });
        } catch (err) {
            host.querySelector('.vd-file-list').innerHTML = `<div class="vd-empty">${esc(t('desktop.load_failed'))}</div>`;
        }
    }

    function setFallbackFileMenus(id, path) {
        const readonly = !!((state.bootstrap || {}).readonly);
        setWindowMenus(id, [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'new-file', labelKey: 'desktop.new_file', icon: 'file-plus', shortcut: 'Ctrl+N', disabled: readonly, action: () => openApp('editor', { path: workspaceJoinPath(path || state.filesPath, 'untitled.txt'), content: '' }) },
                    { id: 'new-folder', labelKey: 'desktop.new_folder', icon: 'folder-plus', disabled: readonly, action: () => createFolderInPath(path || state.filesPath) }
                ]
            },
            {
                id: 'view',
                labelKey: 'desktop.menu_view',
                items: [
                    { id: 'up', labelKey: 'desktop.up', icon: 'arrow-up', action: () => {
                        const parts = (path || state.filesPath).split('/').filter(Boolean);
                        parts.pop();
                        renderFiles(id, parts.join('/'));
                    } },
                    { id: 'refresh', labelKey: 'desktop.context_refresh', icon: 'refresh', shortcut: 'F5', action: () => renderFiles(id, path || state.filesPath) }
                ]
            }
        ]);
    }


    function openEditorFile(path) {
        openApp('editor', { path });
    }

    function fileExtension(value) {
        const parts = String(value || '').split('.');
        return parts.length > 1 ? parts.pop().toLowerCase() : '';
    }

    function isWriterFile(file) {
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ext === 'docx' || ext === 'html' || ext === 'htm';
    }

    function isSheetsFile(file) {
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ext === 'xlsx' || ext === 'xlsm' || ext === 'csv';
    }

    function isViewerFile(file) {
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ['md', 'pdf', 'docx', 'xlsx', 'xlsm', 'csv'].includes(ext);
    }

    function is3DFile(file) {
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ['stl'].includes(ext);
    }

    function isPixelImageFile(file) {
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'tiff', 'tif', 'avif', 'ora'].includes(ext);
    }

    function isWindowImageFile(file) {
        // Browser-renderable stills open in the Viewer window; tiff/tif/ora stay in Pixel.
        const ext = fileExtension((file && (file.name || file.path)) || '');
        return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif'].includes(ext);
    }

    function entryLooksPlayableMedia(entry) {
        const kind = String((entry && entry.media_kind) || '').toLowerCase();
        const mimeType = String((entry && entry.mime_type) || '').toLowerCase();
        const ext = fileExtension((entry && (entry.name || entry.path)) || '');
        return kind === 'audio' || kind === 'video' ||
            mimeType.startsWith('audio/') || mimeType.startsWith('video/') ||
            ['mp3', 'mp4', 'm4a', 'webm', 'ogg', 'opus', 'wav', 'flac', 'mkv', 'mov'].includes(ext);
    }

    function openDesktopFileEntry(row) {
        const entry = {
            name: row.querySelector('.vd-file-name, .vd-icon-label') ? row.querySelector('.vd-file-name, .vd-icon-label').textContent : row.dataset.path,
            path: row.dataset.path,
            web_path: row.dataset.webPath,
            media_kind: row.dataset.mediaKind,
            mime_type: row.dataset.mimeType
        };
        const extension = fileExtension(entry.name || entry.path);
        const associationExtension = /\.fb2\.zip$/i.test(entry.name || entry.path) ? 'fb2.zip' : /\.txt\.gz$/i.test(entry.name || entry.path) ? 'txt.gz' : extension;
        const savedDefault = typeof defaultAppForExtension === 'function'
            ? defaultAppForExtension(associationExtension) || (associationExtension === 'fb2.zip' ? defaultAppForExtension('fb2') : '')
            : '';
        if (savedDefault) return openApp(savedDefault, { path: entry.path });
        if (/\.(epub|mobi|azw|azw3|fb2(?:\.zip)?|cbz|cbr|lit|pdb|lrf)$/i.test(entry.name || entry.path)) return openApp('bookshelf', { path: entry.path });
        if (desktopIsArchiveFile(entry.name || entry.path)) return openApp('zipper', { path: entry.path });
        if (/\.lyl$/i.test(entry.name || entry.path)) return openApp('layerling', { path: entry.path });
        if (/\.aurasynth$/i.test(entry.name || entry.path)) return openApp('synth-studio', { path: entry.path });
        if (isWriterFile(entry)) return openApp('writer', { path: entry.path });
        if (isSheetsFile(entry)) return openApp('sheets', { path: entry.path });
                    if (is3DFile(entry)) return openApp('viewer-3d', { path: entry.path });
                    if (isWindowImageFile(entry)) return openApp('viewer', { path: entry.path });
                    if (isPixelImageFile(entry)) return openApp('pixel', { path: entry.path });
                    if (isViewerFile(entry)) return openApp('viewer', { path: entry.path });
        if (entry.web_path || entryLooksPlayableMedia(entry)) return openMediaPreview(entry);
        openEditorFile(entry.path);
    }

    function chatFileContextFromEntry(entry) {
        const path = normalizeDesktopPath((entry && entry.path) || '');
        if (!path) return null;
        return {
            path,
            name: (entry && (entry.name || entry.filename)) || path.split('/').pop() || path,
            web_path: (entry && entry.web_path) || '',
            media_kind: (entry && entry.media_kind) || '',
            mime_type: (entry && entry.mime_type) || ''
        };
    }

    function agentTaskPrompt(entry, task) {
        return desktopText('desktop.agent_task_prompt')
            .replaceAll('{{path}}', entry.path || '')
            .replaceAll('{{name}}', entry.name || entry.path || '')
            .replaceAll('{{task}}', task || '');
    }

    function openAgentChatForFile(file, options) {
        const entry = chatFileContextFromEntry(file);
        if (!entry) return;
        const context = { chat_files: [entry] };
        const sourceApp = String((options && (options.sourceApp || options.source_app)) || '').trim();
        if (sourceApp) context.chat_source_app = sourceApp;
        const task = String((options && options.task) || '').trim();
        if (task) context.chat_prefill = agentTaskPrompt(entry, task);
        if (options && options.autosend === true) context.chat_autosend = true;
        openApp('agent-chat', context);
    }

    function addFileContextToChat(file) {
        const entry = chatFileContextFromEntry(file);
        if (!entry) return;
        openAgentChatForFile(entry);
    }

    function askAgentAboutFile(file) {
        const entry = chatFileContextFromEntry(file);
        if (!entry) return;
        const prompt = desktopText('desktop.chat_ask_file_prompt')
            .replaceAll('{{name}}', entry.name || entry.path);
        openApp('agent-chat', {
            chat_files: [entry],
            chat_prefill: prompt
        });
    }

    function downloadDesktopPath(path, filename) {
        if (!path) return;
        const link = document.createElement('a');
        link.href = '/api/desktop/download?path=' + encodeURIComponent(path);
        link.download = filename || '';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    function downloadMediaPath(webPath, filename) {
        if (!webPath) return;
        const link = document.createElement('a');
        link.href = webPath;
        link.download = filename || '';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    function mediaPreviewURL(file) {
        if (!file) return '';
        if (file.web_path) {
            const raw = String(file.web_path);
            if (raw.startsWith('/files/documents/')) {
                const url = new URL(raw, window.location.origin);
                url.searchParams.set('inline', '1');
                return url.pathname + url.search;
            }
            return raw;
        }
        if (file.path) {
            const url = new URL('/api/desktop/download', window.location.origin);
            url.searchParams.set('path', file.path);
            url.searchParams.set('inline', '1');
            return url.pathname + url.search;
        }
        return '';
    }

    function mediaDownloadURL(file) {
        if (!file) return '';
        if (file.web_path) return String(file.web_path);
        if (!file.path) return '';
        const url = new URL('/api/desktop/download', window.location.origin);
        url.searchParams.set('path', file.path);
        return url.pathname + url.search;
    }

    function mediaPreviewKind(file) {
        const kind = String((file && file.media_kind) || '').toLowerCase();
        if (kind === 'audio' || kind === 'video' || kind === 'image') return kind;
        const mimeType = String((file && file.mime_type) || '').toLowerCase();
        if (mimeType.startsWith('audio/')) return 'audio';
        if (mimeType.startsWith('video/')) return 'video';
        if (mimeType.startsWith('image/')) return 'image';
        const ext = fileExtension((file && (file.name || file.path)) || '');
        if (['mp3', 'm4a', 'ogg', 'opus', 'wav', 'flac'].includes(ext)) return 'audio';
        if (['mp4', 'webm', 'mkv', 'mov'].includes(ext)) return 'video';
        return kind;
    }

    function openMediaPreview(file) {
        const previewURL = mediaPreviewURL(file);
        if (!file || !previewURL) {
            if (isWriterFile(file)) return openApp('writer', { path: file.path });
            if (isSheetsFile(file)) return openApp('sheets', { path: file.path });
            if (is3DFile(file)) return openApp('viewer-3d', { path: file.path });
            if (isViewerFile(file)) return openApp('viewer', { path: file.path });
            if (file && file.path) openEditorFile(file.path);
            return;
        }
        const kind = mediaPreviewKind(file);
        if (kind === 'document' && !String(file.mime_type || '').startsWith('text/')) {
            window.open(previewURL, '_blank', 'noopener');
            return;
        }
        if (kind === 'audio') {
            // Audio opens in the native Music Player window (playlist + visualizer),
            // not in the fullscreen Gallery lightbox.
            openApp('audio-player', { path: file.path });
            return;
        }
        if (kind === 'image') {
            if (file.path) {
                // Browser-renderable stills open in the Viewer window, like audio opens
                // in the Music Player window — not in the fullscreen Gallery lightbox.
                openApp('viewer', { path: file.path });
                return;
            }
            // Web-only media items without a file path keep the shared Gallery lightbox.
            openMediaLightbox(file).then(opened => { if (!opened) openLegacyMediaPreview(file, kind, previewURL); }).catch(() => openLegacyMediaPreview(file, kind, previewURL));
            return;
        }
        if (kind === 'video') {
            // Videos open in the shared Gallery lightbox (zoom, info, actions).
            openMediaLightbox(file).then(opened => { if (!opened) openLegacyMediaPreview(file, kind, previewURL); }).catch(() => openLegacyMediaPreview(file, kind, previewURL));
            return;
        }
        openLegacyMediaPreview(file, kind, previewURL);
    }

    function openLegacyMediaPreview(file, kind, previewURL) {
        const overlay = document.createElement('div');
        overlay.className = 'vd-modal-backdrop vd-media-preview-backdrop';
        const body = kind === 'video'
            ? `<video controls autoplay src="${esc(mediaPreviewURL(file))}"></video>`
            : kind === 'audio'
                ? `<audio controls autoplay src="${esc(mediaPreviewURL(file))}"></audio>`
                : kind === 'image'
                    ? `<img src="${esc(previewURL)}" alt="${esc(file.name || '')}">`
                    : `<iframe src="${esc(previewURL)}" title="${esc(file.name || '')}"></iframe>`;
        overlay.innerHTML = `<div class="vd-media-preview" role="dialog" aria-modal="true">
            <div class="vd-media-preview-bar">
                <strong>${esc(file.name || file.path || t('desktop.media_open'))}</strong>
                <div>
                    <a class="vd-button" href="${esc(mediaDownloadURL(file))}" download="${esc(file.name || '')}">${esc(t('desktop.media_download'))}</a>
                    <button class="vd-button vd-button-primary" type="button" data-close>${esc(t('desktop.close'))}</button>
                </div>
            </div>
            <div class="vd-media-preview-body">${body}</div>
        </div>`;
        document.body.appendChild(overlay);
        const close = () => overlay.remove();
        overlay.querySelector('[data-close]').addEventListener('click', close);
        overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    }

    async function renderEditor(id, path, initialContent) {
        const host = contentEl(id);
        if (!host) return;
        const previous = host.querySelector('.vd-editor textarea')?.__auragoSessionAction;
        if (previous && !await approveEditorReplacement(id, previous)) return false;
        host.innerHTML = `<div class="vd-editor">
            <div class="vd-toolbar">
                <span class="vd-path">${esc(path)}</span>
                <span class="vd-chat-meta" data-status role="status" aria-live="polite"></span>
                <button class="vd-tool-button" type="button" data-editor-new ${desktopReadonly() ? 'disabled' : ''}>${esc(t('desktop.new_file'))}</button>
                <button class="vd-tool-button" type="button" data-editor-save-as disabled>${esc(t('desktop.editor_save_as'))}</button>
            </div>
            <div data-load-actions hidden><div class="vd-toolbar">
                <button class="vd-tool-button" type="button" data-retry>${esc(t('desktop.retry'))}</button>
                <button class="vd-tool-button" type="button" data-new ${desktopReadonly() ? 'disabled' : ''}>${esc(t('desktop.new_file'))}</button>
                <button class="vd-tool-button" type="button" data-open>${esc(t('desktop.file_dialog_open'))}</button>
            </div></div>
            <textarea spellcheck="false" aria-label="${esc(t('desktop.app_editor'))}: ${esc(path)}"></textarea>
        </div>`;
        const textarea = host.querySelector('textarea');
        const status = host.querySelector('[data-status]');
        let version = '';
        let saving = false;
        let editorPickerOpen = false;
        let loadFailed = false;
        let editRevision = 0;
        let savedRevision = 0;
        const title = state.windows.get(id)?.title || t('desktop.app_editor');
        const participant = {
            inspect: () => ({ dirty: editRevision !== savedRevision, revision: editRevision, label: pathBaseName(path), saving, pickerOpen: editorPickerOpen }),
            decide: snapshot => decideDesktopSessionAction({ title: snapshot.title || title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expected => {
                if (!current() || loadFailed || desktopReadonly() || saving || editRevision !== expected) return false;
                if (await saveEditor() !== true || editRevision !== expected || savedRevision !== expected) return false;
                return { revision: expected };
            }
        };
        textarea.__auragoSessionAction = participant;
        registerWindowSessionAction(id, participant);
        const win = state.windows.get(id);
        if (win) win.beforeClose = () => approveEditorReplacement(id, participant);
        textarea.addEventListener('input', () => { editRevision++; });
        const current = () => host.contains(textarea);
        const startNewDocument = () => {
            if (!desktopReadonly() && !saving && !editorPickerOpen) renderEditor(id, 'Documents/untitled-' + crypto.randomUUID() + '.txt', '');
        };
        textarea.readOnly = true;
        textarea.value = initialContent || '';
        if (initialContent) editRevision++;
        host.querySelector('[data-retry]').addEventListener('click', () => renderEditor(id, path, initialContent));
        host.querySelector('[data-editor-new]').addEventListener('click', startNewDocument);
        host.querySelector('[data-new]').addEventListener('click', startNewDocument);
        host.querySelector('[data-open]').addEventListener('click', async () => {
            const choice = await openDesktopFileDialog({ initialPath: 'Documents' });
            if (current() && choice?.path && !choice.canceled) renderEditor(id, choice.path);
        });
        if (!initialContent) {
            try {
                const body = await api('/api/desktop/file?path=' + encodeURIComponent(path));
                if (!current()) return;
                textarea.value = body.content || '';
                savedRevision = editRevision;
                version = body.version || '';
            } catch (err) {
                if (!current()) return;
                // Only an explicit new document may start empty after a 404.
                if (err.status !== 404 || initialContent === undefined) {
                    loadFailed = true;
                    status.textContent = t('desktop.load_failed');
                    host.querySelector('[data-load-actions]').hidden = false;
                    if (err.status === 404) updateWindowContext(id, { path: '' });
                }
            }
        }
        textarea.readOnly = desktopReadonly() || loadFailed;
        textarea.hidden = loadFailed;
        if (!loadFailed) updateWindowContext(id, { path });
        const writeEditor = async (targetPath, targetVersion) => {
            if (!current() || textarea.readOnly || loadFailed || saving || desktopReadonly()) return false;
            saving = true;
            syncEditorActions();
            const revision = editRevision;
            const content = textarea.value;
            status.textContent = t('desktop.saving');
            try {
                const saved = await api('/api/desktop/file', {
                    method: 'PUT',
                    headers: Object.assign({ 'Content-Type': 'application/json' }, targetVersion ? { 'If-Match': targetVersion } : { 'If-None-Match': '*' }),
                    body: JSON.stringify({ path: targetPath, content })
                });
                if (!current()) return;
                path = saved.path || targetPath;
                version = saved.version || '';
                host.querySelector('.vd-path').textContent = path;
                textarea.setAttribute('aria-label', `${t('desktop.app_editor')}: ${path}`);
                const win = state.windows.get(id);
                if (win) win.path = path;
                updateWindowContext(id, { path });
                status.textContent = textarea.value === content ? t('desktop.saved') : '';
                if (textarea.value === content && editRevision === revision) savedRevision = revision;
                await loadBootstrap();
                return textarea.value === content && editRevision === revision;
            } catch (err) {
                if (current()) status.textContent = err.name === 'AbortError' ? '' : t('desktop.request_failed');
                return false;
            } finally { saving = false; syncEditorActions(); }
        };
        const saveEditor = () => editorPickerOpen ? false : writeEditor(path, version);
        const saveEditorAs = async () => {
            if (!current() || textarea.readOnly || loadFailed || desktopReadonly() || saving || editorPickerOpen || typeof saveDesktopFileDialog !== 'function') return false;
            const opener = document.activeElement;
            editorPickerOpen = true;
            syncEditorActions();
            try {
                const choice = await saveDesktopFileDialog({ app: 'editor', path, defaultName: pathBaseName(path) });
                if (!current() || !choice || choice.canceled || !choice.path) return false;
                const targetPath = String(choice.path);
                if (targetPath === path) return writeEditor(path, version);
                let targetVersion = '';
                if (choice.overwrite) {
                    try {
                        const target = await api('/api/desktop/file?path=' + encodeURIComponent(targetPath));
                        if (!current()) return false;
                        targetVersion = target.version || '';
                        if (!targetVersion) {
                            status.textContent = t('desktop.request_failed');
                            return false;
                        }
                    } catch (err) {
                        if (err.status !== 404) {
                            if (current()) status.textContent = t('desktop.request_failed');
                            return false;
                        }
                    }
                }
                return await writeEditor(targetPath, targetVersion);
            } finally {
                editorPickerOpen = false;
                syncEditorActions();
                if (current() && state.activeWindowId === id && document.activeElement === document.body) {
                    const target = host.contains(opener) && opener.matches('[data-editor-save-as]:enabled') ? opener : textarea;
                    target.focus({ preventScroll: true });
                }
            }
        };
        const syncEditorActions = () => {
            const busy = saving || editorPickerOpen;
            const newButton = host.querySelector('[data-editor-new]');
            const saveAsButton = host.querySelector('[data-editor-save-as]');
            if (newButton) newButton.disabled = desktopReadonly() || busy;
            if (saveAsButton) saveAsButton.disabled = desktopReadonly() || textarea.readOnly || loadFailed || busy;
            setEditorMenus(id, path, textarea, status, saveEditor, saveEditorAs, startNewDocument, busy);
        };
        host.querySelector('[data-editor-save-as]').addEventListener('click', saveEditorAs);
        syncEditorActions();
        attachEmailExport(id, '.vd-toolbar', () => ({
            key: textarea, disabled: !current() || loadFailed || saving,
            subject: pathBaseName(path), formats: [{id:'source',label:pathBaseName(path)}],
            createFiles: async () => [new File([textarea.value], pathBaseName(path), {type:'text/plain;charset=utf-8'})]
        }));
    }

    async function approveEditorReplacement(id, participant) {
        let snapshot;
        try { snapshot = await participant.inspect(); }
        catch (_) { return false; }
        if (!snapshot || typeof snapshot.dirty !== 'boolean' || snapshot.saving || snapshot.pickerOpen) return false;
        if (!snapshot.dirty) return true;
        const win = state.windows.get(id);
        let choice;
        try { choice = await participant.decide({ ...snapshot, title: win?.title || t('desktop.app_editor') }); }
        catch (_) { return false; }
        if (choice === 'cancel') return false;
        let latest;
        try { latest = await participant.inspect(); }
        catch (_) { return false; }
        if (!latest || latest.revision !== snapshot.revision || latest.saving || latest.pickerOpen || (!snapshot.dirty && latest.dirty)) return false;
        // A normal autosave may have completed while the decision dialog was open.
        if (!latest.dirty) return true;
        if (choice === 'keep') return true;
        if (choice !== 'save') return false;
        try {
            const result = await participant.save(snapshot.revision);
            return !!result && result.revision === snapshot.revision;
        } catch (_) { return false; }
    }

    function setEditorMenus(id, path, textarea, status, saveEditor, saveEditorAs, startNewDocument, busy = false) {
        const readonly = desktopReadonly() || textarea.readOnly || busy;
        setWindowMenus(id, [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'new-file', labelKey: 'desktop.new_file', icon: 'file-plus', shortcut: 'Ctrl+N', disabled: desktopReadonly() || busy, action: startNewDocument },
                    { id: 'save', labelKey: 'desktop.save', icon: 'save', shortcut: 'Ctrl+S', disabled: readonly, action: saveEditor },
                    { id: 'save-as', labelKey: 'desktop.editor_save_as', icon: 'save', disabled: readonly, action: saveEditorAs }
                ]
            },
            {
                id: 'edit',
                labelKey: 'desktop.menu_edit',
                items: [
                    { id: 'cut', labelKey: 'desktop.fm.cut', icon: 'scissors', shortcut: 'Ctrl+X', disabled: readonly, action: () => document.execCommand && document.execCommand('cut') },
                    { id: 'copy', labelKey: 'desktop.fm.copy', icon: 'copy', shortcut: 'Ctrl+C', action: () => document.execCommand && document.execCommand('copy') },
                    { id: 'paste', labelKey: 'desktop.fm.paste', icon: 'clipboard', shortcut: 'Ctrl+V', disabled: readonly, action: async () => {
                        if (!textarea || readonly) return;
                        if (navigator.clipboard && navigator.clipboard.readText) {
                            const text = await navigator.clipboard.readText().catch(() => '');
                            textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
                            textarea.dispatchEvent(new Event('input', { bubbles: true }));
                        }
                    } },
                    { type: 'separator' },
                    { id: 'select-all', labelKey: 'desktop.fm.select_all', icon: 'check-square', shortcut: 'Ctrl+A', action: () => textarea && textarea.select() }
                ]
            },
            {
                id: 'agent',
                labelKey: 'desktop.menu_agent',
                items: [
                    { id: 'agent-task', labelKey: 'desktop.agent_task_for_agent', icon: 'agent', action: async () => {
                        const task = await promptDialog(t('desktop.agent_task_title'), '');
                        if (!task) return;
                        await saveEditor();
                        openAgentChatForFile({ path }, { task, autosend: true, sourceApp: 'editor' });
                    } },
                    { id: 'agent-send-chat', labelKey: 'desktop.agent_send_to_chat', icon: 'chat', action: async () => {
                        await saveEditor();
                        openAgentChatForFile({ path }, { sourceApp: 'editor' });
                    } }
                ]
            },
            {
                id: 'help',
                labelKey: 'desktop.menu_help',
                items: [
                    { id: 'path', label: path, icon: 'text', disabled: true, action: () => { if (status) status.textContent = path; } }
                ]
            }
        ]);
    }

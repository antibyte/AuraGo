    // Quick Connect Files tab (SSH and RDP devices), bundled inside the Desktop shell
    // IIFE (scripts/build-ui-bundles.js): toolbar, listing and file actions. Uploads
    // belong to the queue in quickconnect-upload-queue.js; this shows its strip.
    window.QuickConnectFilesPanel = (() => {
        // Opening a folder that fails like this leaves the current one on screen.
        const KEEP_CODES = ['remote_path_blocked', 'remote_permission_denied', 'remote_not_found'];
        // A remembered folder that fails like this is given up for the home folder.
        const GONE_CODES = [...KEEP_CODES, 'invalid_root', 'root_not_available'];
        const ROOTS = [
            { id: 'home', icon: 'home', fallback: 'H', label: 'desktop.qc_sftp_root_home' },
            { id: 'filesystem', label: 'desktop.qc_sftp_root_filesystem' }
        ];

        const errorCode = err => err && err.body && typeof err.body.code === 'string' ? err.body.code : '';
        const baseName = path => String(path).split('/').filter(Boolean).pop() || '';
        // The home folder is the default of every endpoint, so it is not sent.
        const rootQuery = root => root === 'filesystem' ? '&root=filesystem' : '';

        // deps: t, api, uploads, confirm, notify, findDevice, editDevice, isDisposed.
        function create(deps) {
            const t = deps.t;
            const api = deps.api;
            const uploads = deps.uploads;
            // Last listed folder per device, for as long as the window lives.
            const remembered = new Map();
            let current = null;

            function formatSize(bytes) {
                const n = Number(bytes || 0);
                if (n < 1024) return t('desktop.bytes').replace('{{count}}', n);
                if (n < 1024 * 1024) return t('desktop.kib').replace('{{count}}', (n / 1024).toFixed(1));
                if (n < 1024 * 1024 * 1024) return t('desktop.mib').replace('{{count}}', (n / (1024 * 1024)).toFixed(1));
                if (n < 1024 * 1024 * 1024 * 1024) return t('desktop.gib').replace('{{count}}', (n / (1024 * 1024 * 1024)).toFixed(1));
                return t('desktop.tib').replace('{{count}}', (n / (1024 * 1024 * 1024 * 1024)).toFixed(1));
            }

            const post = (deviceId, operation, root, fields) => api('/api/desktop/sftp/' + operation + '?device_id=' + encodeURIComponent(deviceId), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(Object.assign({ device_id: deviceId }, root === 'filesystem' ? { root } : {}, fields))
            });

            const showError = err => deps.notify(QuickConnectFiles.messageFor(err, t));

            function close(container) {
                if (current) {
                    current.alive = false;
                    current.nav.dispose();
                    if (current.strip) current.strip.dispose();
                    current = null;
                }
                const panel = container.querySelector('.vd-qc-sftp-panel');
                if (panel) panel.remove();
                const termContainer = container.querySelector('.vd-qc-term-container');
                if (termContainer) termContainer.style.display = '';
                const vncContainer = container.querySelector('.vd-qc-vnc-container');
                if (vncContainer) vncContainer.style.display = '';
                const rdpSession = container.querySelector('.vd-qc-rdp-session');
                if (rdpSession) rdpSession.style.display = '';
            }

            function panelMarkup() {
                const up = esc(t('desktop.qc_sftp_up'));
                const roots = ROOTS.map(root => {
                    const label = esc(t(root.label));
                    // The file system is drawn as its path, "/": drive artwork is near black in several icon themes.
                    const glyph = root.icon ? iconMarkup(root.icon, root.fallback, 'vd-qc-btn-icon', 14) : '<span class="vd-qc-sftp-root-glyph" aria-hidden="true">/</span>';
                    return `<button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only" type="button" data-sftp-root="${root.id}" aria-pressed="false" title="${label}" aria-label="${label}">${glyph}</button>`;
                }).join('');
                return `
                    <div class="vd-qc-sftp-toolbar">
                        <button class="vd-qc-btn vd-qc-btn-sm vd-qc-sftp-back" type="button" title="${up}" aria-label="${up}" disabled>${iconMarkup('arrow-left', 'B', 'vd-qc-btn-icon', 14)}</button>
                        <div class="vd-qc-sftp-roots" role="group" aria-label="${esc(t('desktop.qc_sftp_location'))}" hidden>${roots}</div>
                        <div class="vd-qc-sftp-breadcrumb" data-sftp-breadcrumb></div>
                        <div class="vd-qc-sftp-actions">
                            <label class="vd-qc-btn vd-qc-btn-sm vd-qc-sftp-upload-btn" title="${esc(t('desktop.qc_sftp_upload'))}">
                                ${iconMarkup('upload', 'U', 'vd-qc-btn-icon', 14)}<span class="vd-qc-sftp-action-label">${esc(t('desktop.qc_sftp_upload'))}</span>
                                <input type="file" multiple hidden data-sftp-file-input data-vd-picker="quick-connect" data-vd-picker-path="Downloads" disabled>
                            </label>
                            <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-action="mkdir" title="${esc(t('desktop.qc_sftp_mkdir'))}" disabled>${iconMarkup('folder', 'N', 'vd-qc-btn-icon', 14)}<span class="vd-qc-sftp-action-label">${esc(t('desktop.qc_sftp_mkdir'))}</span></button>
                            <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-action="sftp-refresh" title="${esc(t('desktop.qc_sftp_refresh'))}" aria-label="${esc(t('desktop.qc_sftp_refresh'))}">${iconMarkup('refresh', 'R', 'vd-qc-btn-icon', 14)}</button>
                        </div>
                    </div>
                    <div class="vd-qc-sftp-list" data-sftp-list>
                        <div class="vd-qc-sftp-loading">${esc(t('desktop.qc_sftp_loading'))}</div>
                    </div>
                    <div class="vd-qc-uploads" data-qc-uploads role="group" aria-label="${esc(t('desktop.qc_sftp_uploads_title'))}"></div>
                    <div class="vd-qc-sftp-status" data-sftp-status></div>
                `;
            }

            function open(deviceId, container) {
                close(container);
                const termContainer = container.querySelector('.vd-qc-term-container');
                if (termContainer) termContainer.style.display = 'none';
                const vncContainer = container.querySelector('.vd-qc-vnc-container');
                if (vncContainer) vncContainer.style.display = 'none';
                const rdpSession = container.querySelector('.vd-qc-rdp-session');
                if (rdpSession) rdpSession.style.display = 'none';

                const panel = document.createElement('div');
                panel.className = 'vd-qc-sftp-panel';
                panel.innerHTML = panelMarkup();
                container.appendChild(panel);

                const els = {
                    panel,
                    up: panel.querySelector('.vd-qc-sftp-back'),
                    roots: panel.querySelector('.vd-qc-sftp-roots'),
                    breadcrumb: panel.querySelector('[data-sftp-breadcrumb]'),
                    list: panel.querySelector('[data-sftp-list]'),
                    status: panel.querySelector('[data-sftp-status]'),
                    fileInput: panel.querySelector('[data-sftp-file-input]'),
                    mkdir: panel.querySelector('[data-action="mkdir"]')
                };
                // One navigator per panel: newer listings abort older ones and the shown
                // folder changes only after a successful listing.
                const nav = createSFTPNavigator((dirPath, signal, root) => api('/api/desktop/sftp/list?device_id=' + encodeURIComponent(deviceId) + '&path=' + encodeURIComponent(dirPath) + rootQuery(root), { signal }));
                // request: what was last asked for; listShown: a listing is on screen.
                const view = { deviceId, nav, els, alive: true, listShown: false, restoring: false, request: { path: '/', root: 'home' }, strip: null };
                current = view;
                view.strip = uploads.mountStrip(panel.querySelector('[data-qc-uploads]'), deviceId);

                const device = deps.findDevice(deviceId);
                if (QuickConnectFiles.isOffDevice(device)) {
                    renderNotice(els.list, t('desktop.qc_files_off'), device);
                    return;
                }
                wireToolbar(view);

                const last = remembered.get(deviceId);
                if (last) {
                    view.restoring = last.path !== '/' || last.root !== 'home';
                    load(view, last.path, last.root);
                } else {
                    load(view, '/', 'home');
                }
            }

            function wireToolbar(view) {
                const { els, nav } = view;
                els.up.addEventListener('click', () => load(view, parentSFTPPath(nav.path), nav.root));
                els.roots.querySelectorAll('[data-sftp-root]').forEach(button => {
                    button.addEventListener('click', () => load(view, '/', button.dataset.sftpRoot));
                });
                els.panel.querySelector('[data-action="sftp-refresh"]').addEventListener('click', () => {
                    if (view.listShown) load(view, nav.path, nav.root);
                    else load(view, view.request.path, view.request.root);
                });
                els.mkdir.addEventListener('click', () => mkdir(view, nav.root, nav.path));
                els.fileInput.addEventListener('change', () => {
                    if (!els.fileInput.files.length) return;
                    const files = Array.from(els.fileInput.files);
                    els.fileInput.value = '';
                    upload(view, files, []);
                });
                els.list.addEventListener('dragover', event => { event.preventDefault(); els.list.classList.add('vd-qc-sftp-drag-over'); });
                els.list.addEventListener('dragleave', () => { els.list.classList.remove('vd-qc-sftp-drag-over'); });
                els.list.addEventListener('drop', event => {
                    event.preventDefault();
                    els.list.classList.remove('vd-qc-sftp-drag-over');
                    const dropped = readDrop(event.dataTransfer);
                    if (dropped.files.length || dropped.folders.length) upload(view, dropped.files, dropped.folders);
                });
            }

            // Folders are told apart from files; the entries must be read during the event.
            function readDrop(transfer) {
                const files = [];
                const folders = [];
                const items = Array.from(transfer && transfer.items || []).filter(item => item.kind === 'file');
                items.forEach(item => {
                    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
                    if (entry && entry.isDirectory) { folders.push(entry.name); return; }
                    const file = item.getAsFile();
                    if (file) files.push(file);
                });
                if (!items.length) files.push(...Array.from(transfer && transfer.files || []));
                return { files, folders };
            }

            function upload(view, files, folders) {
                if (!view.listShown) return;
                const nav = view.nav;
                const device = deps.findDevice(view.deviceId);
                const label = nav.rootLabel || '/';
                uploads.add({
                    deviceId: view.deviceId,
                    deviceName: device && device.name || view.deviceId,
                    root: nav.root,
                    path: nav.path,
                    folderLabel: nav.path === '/' ? label : label.replace(/\/$/, '') + nav.path,
                    files,
                    folders,
                    entries: nav.entries.slice(),
                    ignoreCase: nav.backend === 'smb',
                    maxBytes: nav.uploadMax
                });
            }

            // Error or off state inside the file list; the edit button only for devices that can be edited.
            function renderNotice(target, message, editableDevice) {
                const canEdit = !!editableDevice && editableDevice.protocol === 'rdp' && !editableDevice.is_template;
                target.innerHTML = QuickConnectFiles.noticeMarkup(t, message, canEdit);
                const editBtn = target.querySelector('[data-action="files-edit-device"]');
                if (editBtn) editBtn.addEventListener('click', () => deps.editDevice(editableDevice));
            }

            function updateToolbar(view) {
                const { els, nav } = view;
                els.up.disabled = nav.path === '/';
                els.fileInput.disabled = !view.listShown;
                els.fileInput.closest('label').classList.toggle('vd-qc-sftp-disabled', !view.listShown);
                els.mkdir.disabled = !view.listShown;
                els.roots.hidden = nav.roots.length < 2;
                els.roots.querySelectorAll('[data-sftp-root]').forEach(button => {
                    button.hidden = !nav.roots.includes(button.dataset.sftpRoot);
                    button.setAttribute('aria-pressed', button.dataset.sftpRoot === nav.root ? 'true' : 'false');
                });
            }

            function setBusy(view, on) {
                view.els.panel.classList.toggle('vd-qc-sftp-busy', on);
                view.els.list.setAttribute('aria-busy', on ? 'true' : 'false');
            }

            async function load(view, path, root) {
                const { nav, els } = view;
                view.request = { path, root };
                // A listing on screen stays until the next one is there.
                if (view.listShown) setBusy(view, true);
                else els.list.innerHTML = `<div class="vd-qc-sftp-loading">${esc(t('desktop.qc_sftp_loading'))}</div>`;
                const result = await nav.load(path, root);
                if (result.status === 'stale' || result.status === 'disposed' || !view.alive || !els.list.isConnected) return;
                setBusy(view, false);
                if (result.status === 'error') {
                    await loadFailed(view, result.error, path, root);
                    return;
                }
                view.listShown = true;
                view.restoring = false;
                remembered.set(view.deviceId, { root: nav.root, path: nav.path });
                els.panel.classList.toggle('vd-qc-sftp-smb', nav.backend === 'smb');
                updateToolbar(view);
                renderBreadcrumb(view);
                renderList(view);
            }

            async function loadFailed(view, error, path, root) {
                const { nav, els } = view;
                const code = errorCode(error);
                if (view.restoring) {
                    view.restoring = false;
                    if (GONE_CODES.includes(code)) {
                        remembered.delete(view.deviceId);
                        load(view, '/', 'home');
                        return;
                    }
                    // Without a code the reason is unknown (connection, or the folder is a
                    // file now): it is tried once more the next time, then given up.
                    const last = remembered.get(view.deviceId);
                    if (!code && last) {
                        if (last.failed) remembered.delete(view.deviceId);
                        else last.failed = true;
                    }
                }
                if (view.listShown && (!code || KEEP_CODES.includes(code))) {
                    showError(error);
                    return;
                }
                // The breadcrumb and nav.path still name the last folder that loaded.
                const info = await QuickConnectFiles.handleListError(error, {
                    t, api, deviceId: view.deviceId, confirm: deps.confirm,
                    isCurrent: () => !deps.isDisposed() && view.alive && els.list.isConnected,
                    reload: () => load(view, path, root)
                });
                if (!info || !view.alive || !els.list.isConnected) return;
                view.listShown = false;
                els.status.textContent = '';
                updateToolbar(view);
                renderNotice(els.list, info.message, info.off ? deps.findDevice(view.deviceId) : null);
            }

            // Reloads the folder on screen, unless the user is already on the way to another one.
            function refresh(view) {
                const nav = view.nav;
                if (!view.alive || !view.listShown) return;
                if (nav.pending && (nav.pending.path !== nav.path || nav.pending.root !== nav.root)) return;
                load(view, nav.path, nav.root);
            }

            function renderBreadcrumb(view) {
                const { nav, els } = view;
                const parts = nav.path.split('/').filter(Boolean);
                const rootLabel = nav.rootLabel || '/';
                let html = `<button class="vd-qc-sftp-crumb" type="button" data-path="/">${esc(rootLabel)}</button>`;
                let accumulated = '';
                parts.forEach((part, index) => {
                    accumulated += '/' + part;
                    // The root "/" is its own separator.
                    if (index > 0 || !rootLabel.endsWith('/')) html += '<span class="vd-qc-sftp-crumb-sep">/</span>';
                    html += `<button class="vd-qc-sftp-crumb" type="button" data-path="${esc(accumulated)}"><bdi>${esc(part)}</bdi></button>`;
                });
                els.breadcrumb.innerHTML = html;
                els.breadcrumb.querySelectorAll('.vd-qc-sftp-crumb').forEach(btn => {
                    btn.addEventListener('click', () => load(view, btn.dataset.path, nav.root));
                });
                els.breadcrumb.scrollLeft = els.breadcrumb.scrollWidth;
            }

            function renderList(view) {
                const { nav, els } = view;
                if (!nav.entries.length) {
                    els.list.innerHTML = `<div class="vd-qc-sftp-empty">${iconMarkup('folder-open', 'F', 'vd-qc-sftp-empty-icon', 32)}<span>${esc(t('desktop.qc_sftp_empty'))}</span></div>`;
                    els.status.textContent = t('desktop.qc_sftp_items').replace('{{count}}', 0);
                    return;
                }
                let html = `<table class="vd-qc-sftp-table"><thead><tr>
                    <th>${esc(t('desktop.qc_sftp_name'))}</th>
                    <th class="vd-qc-sftp-col-size">${esc(t('desktop.qc_sftp_size'))}</th>
                    <th class="vd-qc-sftp-col-modified">${esc(t('desktop.qc_sftp_modified'))}</th>
                    <th class="vd-qc-sftp-col-perms">${esc(t('desktop.qc_sftp_permissions'))}</th>
                </tr></thead><tbody>`;
                for (const entry of nav.entries) {
                    const icon = entry.is_dir ? iconMarkup('folder', 'D', 'vd-qc-sftp-entry-icon', 16) : iconMarkup('file', 'F', 'vd-qc-sftp-entry-icon', 16);
                    const modTime = entry.mod_time ? new Date(entry.mod_time).toLocaleString() : '';
                    const entryPath = joinSFTPPath(nav.path, entry.name);
                    // is_dir and size of a link describe its target. Old servers send no is_link.
                    const link = entry.is_link === true ? linkMarkup() : '';
                    html += `<tr class="vd-qc-sftp-row" data-name="${esc(entry.name)}" data-path="${esc(entryPath)}" data-is-dir="${entry.is_dir}" data-is-link="${entry.is_link === true}">
                        <td class="vd-qc-sftp-name">${icon}<bdi>${esc(entry.name)}</bdi>${link}</td>
                        <td class="vd-qc-sftp-col-size">${entry.is_dir ? '' : formatSize(entry.size)}</td>
                        <td class="vd-qc-sftp-col-modified">${esc(modTime)}</td>
                        <td class="vd-qc-sftp-col-perms"><code>${esc(entry.mode)}</code></td>
                    </tr>`;
                }
                html += '</tbody></table>';
                els.list.innerHTML = html;
                els.status.textContent = t('desktop.qc_sftp_items').replace('{{count}}', nav.entries.length);

                els.list.querySelectorAll('.vd-qc-sftp-row').forEach(row => {
                    row.addEventListener('dblclick', () => {
                        if (row.dataset.isDir === 'true') load(view, row.dataset.path, nav.root);
                        else download(view, nav.root, row.dataset.path);
                    });
                    row.addEventListener('contextmenu', event => {
                        event.preventDefault();
                        showMenu(event.clientX, event.clientY, view, row.dataset.path, row.dataset.name, row.dataset.isDir === 'true', row.dataset.isLink === 'true');
                    });
                });
            }

            function linkMarkup() {
                const label = esc(t('desktop.qc_sftp_is_link'));
                // A text arrow: at this size some icon families draw their "external" artwork as a plain square.
                return `<span class="vd-qc-sftp-link" title="${label}"><span aria-hidden="true">\u2197</span><span class="vd-qc-sr">${label}</span></span>`;
            }

            function showMenu(x, y, view, fullPath, name, isDir, isLink) {
                closeContextMenu();
                const root = view.nav.root;
                const items = [];
                if (isDir) {
                    items.push({ label: t('desktop.qc_sftp_browse'), icon: 'folder-open', fallback: 'O', action: () => load(view, fullPath, root) });
                } else {
                    items.push({ label: t('desktop.qc_sftp_download'), icon: 'download', fallback: 'D', action: () => download(view, root, fullPath) });
                }
                items.push({ separator: true });
                // Renaming or moving a link touches the link itself, never the folder behind it.
                const isFolder = isDir && !isLink;
                items.push({ label: t('desktop.qc_sftp_rename'), icon: 'edit', fallback: 'R', action: () => rename(view, root, fullPath, isFolder) });
                // The server copies single files only.
                if (!isDir) items.push({ label: t('desktop.qc_sftp_copy'), icon: 'copy', fallback: 'C', action: () => copy(view, root, fullPath) });
                items.push({ label: t('desktop.qc_sftp_move'), icon: 'archive', fallback: 'M', action: () => move(view, root, fullPath, isFolder) });
                items.push({ separator: true });
                items.push({ label: t('desktop.qc_sftp_delete'), icon: 'trash', fallback: 'X', action: () => remove(view, root, fullPath, name) });
                showContextMenu(x, y, items);
            }

            function download(view, root, remotePath) {
                const a = document.createElement('a');
                a.href = '/api/desktop/sftp/download?device_id=' + encodeURIComponent(view.deviceId) + '&path=' + encodeURIComponent(remotePath) + rootQuery(root);
                a.download = '';
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }

            // rename, copy and move. A destination that turns out to exist is asked
            // about once; a folder is never replaced.
            async function write(view, operation, root, fields, target) {
                try {
                    await post(view.deviceId, operation, root, fields);
                } catch (err) {
                    if (errorCode(err) === 'destination_exists' && !target.isDir && fields.overwrite !== true && !deps.isDisposed()) {
                        const replace = await deps.confirm(t('desktop.qc_sftp_replace_title'),
                            t('desktop.qc_sftp_replace_message').replace('{{name}}', () => target.name),
                            { okLabel: t('desktop.qc_sftp_replace_confirm'), okIcon: 'edit' });
                        if (replace) await write(view, operation, root, Object.assign({}, fields, { overwrite: true }), target);
                        return;
                    }
                    showError(err);
                    return;
                }
                refresh(view);
            }

            async function remove(view, root, fullPath, name) {
                const ok = await deps.confirm(t('desktop.qc_sftp_delete'), t('desktop.qc_sftp_delete_confirm').replace('{{name}}', () => name));
                if (!ok) return;
                try {
                    await post(view.deviceId, 'delete', root, { path: fullPath });
                    refresh(view);
                } catch (err) {
                    showError(err);
                }
            }

            async function rename(view, root, oldPath, isDir) {
                const oldName = oldPath.split('/').pop();
                const newName = await promptDialog(t('desktop.qc_sftp_rename_prompt'), oldName);
                if (!newName || newName === oldName) return;
                const dir = oldPath.substring(0, oldPath.lastIndexOf('/')) || '/';
                await write(view, 'rename', root, { old_path: oldPath, new_path: joinSFTPPath(dir, newName) }, { name: newName, isDir });
            }

            async function mkdir(view, root, currentPath) {
                const dirName = await promptDialog(t('desktop.qc_sftp_mkdir_prompt'), '');
                if (!dirName) return;
                try {
                    await post(view.deviceId, 'mkdir', root, { path: joinSFTPPath(currentPath, dirName) });
                    refresh(view);
                } catch (err) {
                    showError(err);
                }
            }

            // Destination chooser for copy and move: the central save dialog over an SFTP
            // source of the same root. Returns { path, overwrite } or null.
            async function chooseDestination(view, root, srcPath, promptKey) {
                const title = t(promptKey);
                if (typeof saveDesktopFileDialog !== 'function') {
                    const typed = String(await promptDialog(title, srcPath) || '').trim();
                    return typed ? { path: typed, overwrite: false } : null;
                }
                const nav = view.nav;
                const controller = new AbortController();
                nav.dialogController = controller;
                const deviceId = view.deviceId;
                const rootLabel = root === nav.root && nav.rootLabel || (root === 'filesystem' ? '/' : '~');
                const explain = err => {
                    if (err && err.name !== 'AbortError') err.message = QuickConnectFiles.messageFor(err, t);
                    throw err;
                };
                const source = {
                    id: 'sftp-' + deviceId,
                    label: rootLabel,
                    icon: 'folder',
                    rootLabel,
                    style: 'absolute',
                    home: '/',
                    async list(dirPath, opts) {
                        const target = dirPath || '/';
                        const resp = await api('/api/desktop/sftp/list?device_id=' + encodeURIComponent(deviceId) + '&path=' + encodeURIComponent(target) + rootQuery(root), { signal: opts && opts.signal }).catch(explain);
                        const entries = (Array.isArray(resp && resp.entries) ? resp.entries : []).map(entry => ({
                            name: entry.name,
                            path: joinSFTPPath(target, entry.name),
                            type: entry.is_dir ? 'directory' : 'file',
                            size: entry.is_dir ? 0 : Number(entry.size) || 0,
                            modified: entry.mod_time || ''
                        }));
                        return { entries, path: target };
                    },
                    async mkdir(dirPath) {
                        await post(deviceId, 'mkdir', root, { path: dirPath }).catch(explain);
                    }
                };
                try {
                    const result = await saveDesktopFileDialog({
                        title,
                        source,
                        signal: controller.signal,
                        remember: false,
                        initialPath: parentSFTPPath(srcPath),
                        defaultName: baseName(srcPath)
                    });
                    if (!result || result.canceled || !result.path) return null;
                    return { path: String(result.path), overwrite: result.overwrite === true };
                } finally {
                    if (nav.dialogController === controller) nav.dialogController = null;
                }
            }

            // The dialog has already asked about an existing file, so its answer is sent along.
            async function copy(view, root, srcPath) {
                const chosen = await chooseDestination(view, root, srcPath, 'desktop.qc_sftp_copy_prompt');
                if (!chosen || chosen.path === srcPath) return;
                await write(view, 'copy', root, { src_path: srcPath, dst_path: chosen.path, overwrite: chosen.overwrite }, { name: baseName(chosen.path), isDir: false });
            }

            async function move(view, root, srcPath, isDir) {
                const chosen = await chooseDestination(view, root, srcPath, 'desktop.qc_sftp_move_prompt');
                if (!chosen || chosen.path === srcPath) return;
                await write(view, 'move', root, { src_path: srcPath, dst_path: chosen.path, overwrite: chosen.overwrite }, { name: baseName(chosen.path), isDir });
            }

            // Visible means on screen: not behind the serial view and not minimised.
            const onScreen = view => !!view && view.els.panel.isConnected && view.els.panel.getClientRects().length > 0;

            const unsubscribe = uploads.subscribe(event => {
                const view = current;
                if (event.type === 'folder') {
                    if (!view || view.deviceId !== event.deviceId) return;
                    // The folder on screen, or the one being opened.
                    const target = view.nav.pending || (view.listShown ? { path: view.nav.path, root: view.nav.root } : null);
                    if (target && target.path === event.path && target.root === event.root) load(view, target.path, target.root);
                    return;
                }
                if (event.type !== 'run' || (view && view.deviceId === event.deviceId && onScreen(view))) return;
                const message = QuickConnectUploads.resultText(t, event);
                deps.notify(message);
                // A notice inside a hidden window would not be seen.
                if (typeof showDesktopNotification === 'function' && !deps.isWindowShown()) {
                    showDesktopNotification({ title: t('desktop.qc_sftp_uploads_title'), message });
                }
            });

            function dispose(container) {
                unsubscribe();
                close(container);
            }

            return { open, close, dispose, formatSize };
        }

        return { create };
    })();

(function () {
    'use strict';

    const LS_VIEW_KEY = 'aurago.fm.view';
    const LS_SORT_KEY = 'aurago.fm.sort';
    const PREVIEW_IMAGE_EXTS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'webp']);
    const PREVIEW_IMAGE_MIMES = new Set(['image/avif', 'image/bmp', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']);
    const FILE_RENDER_BATCH_SIZE = 250;
    const FILE_INCREMENTAL_THRESHOLD = 600;
    const DESKTOP_FILE_DRAG_TYPE = 'application/x-aurago-desktop-files';

    const instances = new Map();
    let fm = createInstance();

    function createInstance() {
        return {
            windowId: '',
            host: null,
            callbacks: null,
            currentPath: '',
            storage: { provider: 'local', mount_id: '' },
            storagePolicy: {},
            storageMounts: [],
            storageLifetime: new AbortController(),
            files: [],
            filteredFiles: null,
            selectedPaths: new Set(),
            clipboard: null,
            dragSrcPath: null,
            quickLookOverlay: null,
            viewMode: 'list',
            sortBy: 'name',
            sortAsc: true,
            history: [],
            historyIndex: -1,
            searchQuery: '',
            directories: [],
            loading: false,
            loadFailed: false,
            lastClickedPath: null,
            renamePath: null,
            dragOverPath: null,
            keyboardBound: false,
            activeKeyboardWindow: '',
            navigationGeneration: 0,
            disposed: false,
            fileHistoryUnsubscribe: null,
            renameDraft: null,
            sidebarOpen: false,
            tabs: null,
            activeTabIndex: 0,
            showHidden: false,
            selectionMode: false,
            previewOpen: false,
            compactPreviewOpen: null,
            previewWidth: 250,
            favorites: [],
            splitViewEnabled: false,
            splitViewSuspended: false,
            activePane: 'left',
            leftPane: null,
            rightPane: null,
            splitResizeObserver: null,
            lastObservedWidth: null,
            lastCanSplit: null,
        };
    }

    function setActiveInstance(instance) {
        if (instance) fm = instance;
        return fm;
    }

    function withInstance(instance, callback) {
        const previous = fm;
        fm = instance;
        try {
            return callback();
        } finally {
            fm = previous;
        }
    }

    function isLiveInstance(instance) {
        return !!(instance && !instance.disposed && instance.host &&
            instance.windowId && instances.get(instance.windowId) === instance);
    }

    function instanceForWindow(windowId) {
        return instances.get(windowId) || null;
    }



    function fmtBytes(size) {
        if (fm.callbacks && typeof fm.callbacks.fmtBytes === 'function') {
            return fm.callbacks.fmtBytes(size);
        }
        const n = Number(size || 0);
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KiB';
        if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MiB';
        return (n / 1024 / 1024 / 1024).toFixed(1) + ' GiB';
    }

    function formatDate(dateStr) {
        if (!dateStr) return '\u2014';
        try {
            const d = new Date(dateStr);
            return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' +
                   d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        } catch { return '\u2014'; }
    }

    function showNotification(payload) {
        if (fm.callbacks && typeof fm.callbacks.showNotification === 'function') {
            fm.callbacks.showNotification(payload);
            return;
        }
        console.log('[FileManager]', payload);
    }

    function joinPath(base, name) {
        const b = String(base || '').replace(/\/+$/, '');
        const n = String(name || '').replace(/^[\/]+/, '');
        if (!b) return n;
        if (!n) return b;
        return b + '/' + n;
    }

    function baseName(path) {
        return String(path || '').split(/[\\/]/).filter(Boolean).pop() || '';
    }

    function parentPath(path) {
        const clean = String(path || '').replace(/[\/]+$/, '');
        const idx = clean.lastIndexOf('/');
        if (idx <= 0) return '';
        return clean.slice(0, idx);
    }

    function isImageFile(name) {
        const ext = String(name || '').split('.').pop().toLowerCase();
        return ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'ico'].includes(ext);
    }

    function isMediaFile(name) {
        const ext = String(name || '').split('.').pop().toLowerCase();
        return ['mp4', 'mkv', 'avi', 'mov', 'webm', 'mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext);
    }

    function isViewerFile(name) {
        const ext = String(name || '').split('.').pop().toLowerCase();
        return ['md', 'pdf', 'docx', 'xlsx', 'xlsm', 'csv'].includes(ext);
    }

    function loadPreferences() {
        try {
            const view = localStorage.getItem(LS_VIEW_KEY);
            if (view === 'grid' || view === 'list') fm.viewMode = view;
            const sort = localStorage.getItem(LS_SORT_KEY);
            if (sort) {
                const parts = sort.split(':');
                if (parts[0]) fm.sortBy = parts[0];
                if (parts[1]) fm.sortAsc = parts[1] === 'asc';
            }
            fm.previewOpen = localStorage.getItem('aurago.fm.previewOpen') === 'true';
            fm.previewWidth = parseInt(localStorage.getItem('aurago.fm.previewWidth')) || 250;
            try {
                const favs = localStorage.getItem('aurago.fm.favorites');
                fm.favorites = favs ? JSON.parse(favs) : [];
            } catch (_) {
                fm.favorites = [];
            }
        } catch (_) {}
    }

    function savePreferences() {
        try {
            localStorage.setItem(LS_VIEW_KEY, fm.viewMode);
            localStorage.setItem(LS_SORT_KEY, fm.sortBy + ':' + (fm.sortAsc ? 'asc' : 'desc'));
            localStorage.setItem('aurago.fm.previewOpen', fm.previewOpen);
        } catch (_) {}
    }

    function sortFiles(files) {
        const dirs = files.filter(f => f.type === 'directory');
        const regFiles = files.filter(f => f.type !== 'directory');
        const cmp = (a, b) => {
            let va, vb;
            if (fm.sortBy === 'size') { va = a.size || 0; vb = b.size || 0; }
            else if (fm.sortBy === 'date') { va = new Date(a.modified || 0).getTime(); vb = new Date(b.modified || 0).getTime(); }
            else if (fm.sortBy === 'type') { va = String(a.name || '').split('.').pop().toLowerCase(); vb = String(b.name || '').split('.').pop().toLowerCase(); }
            else { va = String(a.name || '').toLowerCase(); vb = String(b.name || '').toLowerCase(); }
            if (va < vb) return fm.sortAsc ? -1 : 1;
            if (va > vb) return fm.sortAsc ? 1 : -1;
            return 0;
        };
        dirs.sort(cmp);
        regFiles.sort(cmp);
        return [...dirs, ...regFiles];
    }

    function visibleFiles(files, showHidden = fm.showHidden) {
        return showHidden ? files : files.filter(file => !String(file.name || '').startsWith('.'));
    }

    function getDisplayFiles() {
        return sortFiles(visibleFiles(fm.filteredFiles ?? fm.files));
    }

    function getSelectedFiles() {
        const list = getDisplayFiles();
        return list.filter(f => fm.selectedPaths.has(f.path));
    }

    function selectedCountText(count) {
        return t(count === 1 ? 'desktop.fm.selected_one' : 'desktop.fm.selected', { count });
    }

    function getSelectedSize() {
        return getSelectedFiles().reduce((sum, f) => sum + (f.size || 0), 0);
    }

    function addToHistory(path) {
        path = storageLocation(path);
        if (fm.historyIndex >= 0 && locationKey(savedLocation(fm.history[fm.historyIndex])) === locationKey(path)) return;
        fm.history = fm.history.slice(0, fm.historyIndex + 1);
        fm.history.push(path);
        fm.historyIndex = fm.history.length - 1;
        if (fm.history.length > 100) {
            fm.history.shift();
            fm.historyIndex--;
        }
    }

    function canGoBack() { return fm.historyIndex > 0; }
    function canGoForward() { return fm.historyIndex >= 0 && fm.historyIndex < fm.history.length - 1; }

    function goBack() {
        if (!canGoBack()) return;
        fm.historyIndex--;
        navigate(fm.history[fm.historyIndex], false);
    }

    function goForward() {
        if (!canGoForward()) return;
        fm.historyIndex++;
        navigate(fm.history[fm.historyIndex], false);
    }

    function goUp() {
        const parent = parentPath(fm.currentPath);
        if (parent !== fm.currentPath) navigate(parent);
    }

    async function navigate(path, addHistory = true, focusPath = '') {
        if (!path && path !== '') path = '';
        const instance = fm;
        const location = storageLocation(path);
        closeContextMenu();
        instance.storage = { ...location };
        path = location.path;
        instance.storageNavigation?.abort();
        instance.storageNavigation = new AbortController();
        const generation = ++instance.navigationGeneration;
        const activePane = instance.splitViewEnabled ? instance[instance.activePane + 'Pane'] : null;
        if (activePane) activePane.navigationGeneration = generation;
        fm.loading = true;
        fm.loadFailed = false;
        fm.currentPath = path;
        fm.files = [];
        fm.filteredFiles = null;
        fm.selectedPaths.clear();
        fm.lastClickedPath = null;
        fm.renamePath = null;
        fm.renameDraft = null;
        fm.searchQuery = '';
        if (activePane) {
            const main = activeFileArea();
            if (main) main.scrollTop = 0;
            activePane.scrollPosition = 0;
        }
        if (addHistory) addToHistory(path);
        if (fm.callbacks && typeof fm.callbacks.onPathChange === 'function') {
            fm.callbacks.onPathChange(path, location);
        }
        renderAll();
        const focusRoot = focusPath ? instance.host?.querySelector('.file-manager') : null;
        focusRoot?.focus({ preventScroll: true });
        try {
            const result = isRemote(instance)
                ? await storageJSON(storageURL('files', location), { signal: instance.storageNavigation.signal })
                : await api('/api/desktop/files?path=' + encodeURIComponent(path));
            if (!isLiveInstance(instance) || instance.navigationGeneration !== generation) return;
            withInstance(instance, () => {
                fm.files = Array.isArray(result.files) ? result.files : [];
                if (isRemote(instance)) fm.files = fm.files.map(file => ({ ...file, mime_type: file.content_type, storage: location.provider === 'gog' ? { ...location, path: file.path, item_id: file.item_id, parent_id: file.parent_id, name: file.name } : location }));
                if (location.provider === 'gog') {
                    instance.gogLocations ||= new Map();
                    instance.gogLocations.set(location.account_id + '/' + location.path, location);
                    fm.files.forEach(file => instance.gogLocations.set(location.account_id + '/' + file.path, file.storage));
                }
                fm.loading = false;
                const visiblePaths = applyFilter();
                const restore = focusRoot && document.activeElement === focusRoot && visiblePaths.has(focusPath);
                if (restore) {
                    fm.selectedPaths.add(focusPath);
                    fm.lastClickedPath = focusPath;
                }
                renderAll();
                if (restore) focusFileItem(focusPath);
            });
        } catch (err) {
            if (!isLiveInstance(instance) || instance.navigationGeneration !== generation) return;
            withInstance(instance, () => {
                showNotification({ type: 'error', message: t('desktop.fm.error_load') + (isRemote() ? ': ' + storageErrorMessage(err) : '') });
                fm.loadFailed = true;
                fm.files = [];
                fm.loading = false;
                applyFilter();
                renderAll();
            });
        }
    }

    function matchingFiles(files, query) {
        const term = String(query || '').trim().toLowerCase();
        return term ? files.filter(file => String(file.name || '').toLowerCase().includes(term)) : null;
    }

    function applyFilter() {
        fm.filteredFiles = matchingFiles(fm.files, fm.searchQuery);
        const visiblePaths = new Set(getDisplayFiles().map(file => file.path));
        for (const path of fm.selectedPaths) {
            if (!visiblePaths.has(path)) fm.selectedPaths.delete(path);
        }
        return visiblePaths;
    }

    function refresh() {
        if (fm.loadFailed && !isRemote()) {
            return refreshLocalDirectory(fm.currentPath, '', null, { clearOnFailure: true });
        }
        navigate(fm.currentPath, false);
        if (fm.callbacks && typeof fm.callbacks.refreshDesktop === 'function') {
            fm.callbacks.refreshDesktop();
        }
    }

    function render(host, windowId, initialPath, callbacks) {
        dispose(windowId);
        const instance = createInstance();
        setActiveInstance(instance);
        fm.host = host;
        fm.windowId = windowId;
        fm.callbacks = callbacks || {};
        fm.directories = Array.isArray(callbacks.directories) ? callbacks.directories : [];
        instances.set(windowId, instance);
        if (typeof ResizeObserver === 'function') {
            instance.splitResizeObserver = new ResizeObserver(entries => {
                const width = entries[0]?.contentRect.width;
                if (!isLiveInstance(instance) || !Number.isFinite(width) || Math.abs(width - (instance.lastObservedWidth ?? -1)) < 0.5) return;
                instance.lastObservedWidth = width;
                withInstance(instance, syncSplitViewport);
            });
            instance.splitResizeObserver.observe(host);
        } else {
            window.addEventListener('resize', () => {
                if (isLiveInstance(instance)) withInstance(instance, syncSplitViewport);
            }, { signal: instance.storageLifetime.signal });
        }
        window.AuraDesktopEmail?.attach(windowId, '.fm-toolbar', () => withInstance(instance, () => {
            const files=getSelectedFiles().filter(file=>file.type==='file');
            const entries=files.map(file=>({name:file.name,url:isRemote()?storageURL('content',storageLocation(file.path))+'&download=1'
                :file.web_path||'/api/desktop/download?path='+encodeURIComponent(file.path)}));
            return {key:entries.map(entry=>entry.url).join('\n'),disabled:!isLiveInstance(instance)||!entries.length,
                formats:[{id:'original',label:files.map(file=>file.name).join(', ')}],
                createFiles:(_format,signal)=>window.AuraDesktopEmail.files(entries,signal)};
        }));
        if (typeof fm.callbacks.wireContextMenuBoundary === 'function') fm.callbacks.wireContextMenuBoundary(host);
        loadPreferences();
        bindKeyboard();
        instance.storagePolicyListener = () => {
            loadStorageSources(instance, true);
            if (!isLiveInstance(instance)) return;
            withInstance(instance, () => {
                updateToolbarState();
                updateWindowMenus();
            });
        };
        document.addEventListener('aurago:desktop-policy', instance.storagePolicyListener);
        window.addEventListener('aurago:disk-mounts', instance.storagePolicyListener, { signal: instance.storageLifetime.signal });
        loadStorageSources(instance);
        if (initialPath && initialPath.provider === 'koofr') openStorageMounts(instance);
        navigate(initialPath || '');
        const fileHistory = window.AuraDesktopFileHistory;
        if (fileHistory && typeof fileHistory.subscribe === 'function') {
            instance.fileHistoryUnsubscribe = fileHistory.subscribe(() => {
                if (!isLiveInstance(instance)) return;
                withInstance(instance, () => {
                    updateToolbarState();
                    updateWindowMenus();
                });
            });
        }
    }

    function renderAll() {
        if (!fm.host) return;
        const renameInput = fm.renamePath && activeFileArea()?.querySelector('[data-rename-input]');
        if (renameInput && renameInput.isConnected) fm.renameDraft = renameInput.value;
        saveActivePaneState();
        if (typeof syncActiveTab === 'function') syncActiveTab();
        updateWindowMenus();
        fm.host.innerHTML = buildMarkup();
        attachEvents();
        const rootEl = fm.host.querySelector('.file-manager');
        if (rootEl) {
            if (typeof initPreviewResize === 'function' && fm.previewOpen) initPreviewResize(rootEl);
            if (typeof initColumnResize === 'function' && fm.viewMode === 'list') initColumnResize(rootEl);
            if (fm.splitViewEnabled && typeof initSplitResize === 'function') initSplitResize(rootEl);
        }
        scheduleIncrementalFileRender(rootEl);
        updateToolbarState();
        updateStatusBar();
    }

    function updateWindowMenus() {
        if (!fm.callbacks || typeof fm.callbacks.setWindowMenus !== 'function' || !fm.windowId) return;
        const selected = getSelectedFiles();
        const hasSelection = selected.length > 0;
        const hasClipboard = hasSharedFileClipboard();
        const readonly = isReadonly();
        const history = window.AuraDesktopFileHistory;
        const historyState = sharedFileHistorySnapshot();
        const selectedFile = selected.length === 1 ? selected[0] : null;
        const instance = fm;
        const bindMenu = menu => ({ ...menu, action: typeof menu.action === 'function' ? () => withInstance(instance, menu.action) : menu.action, items: menu.items?.map(bindMenu) });
        fm.callbacks.setWindowMenus(fm.windowId, [
            {
                id: 'file',
                labelKey: 'desktop.menu_file',
                items: [
                    { id: 'new-file', labelKey: 'desktop.fm.new_file', icon: 'file-plus', shortcut: 'Ctrl+N', disabled: readonly, action: () => createNewFile() },
                    { id: 'new-folder', labelKey: 'desktop.fm.new_folder', icon: 'folder-plus', disabled: readonly, action: () => createNewFolder() },
                    { id: 'upload', labelKey: 'desktop.fm.upload', icon: 'upload', disabled: readonly, action: () => uploadFiles() },
                    { type: 'separator' },
                    { id: 'duplicate', labelKey: 'desktop.fm.duplicate', shortcut: 'Ctrl+D', disabled: readonly || !hasSelection, action: () => duplicateSelected() },
                    { id: 'open-terminal', labelKey: 'desktop.fm.open_terminal', disabled: fm.loading || fm.loadFailed || isRemote() || selected.length > 1, action: () => openTerminalHere(selectedFile && selectedFile.type === 'directory' ? selectedFile.path : fm.currentPath) },
                    { type: 'separator' },
                    { id: 'download', labelKey: 'desktop.fm.download', icon: 'download', disabled: !selectedFile || selectedFile.type !== 'file', action: () => selectedFile && downloadFile(selectedFile) },
                    { id: 'properties', labelKey: 'desktop.fm.properties', icon: 'info', disabled: !selectedFile, action: () => selectedFile && showProperties(selectedFile) }
                ]
            },
            {
                id: 'edit',
                labelKey: 'desktop.menu_edit',
                items: [
                    { id: 'undo', labelKey: 'desktop.menu_undo', icon: 'undo', shortcut: 'Ctrl+Z', disabled: !historyState.canUndo, action: () => history?.undo() },
                    { id: 'redo', labelKey: 'desktop.menu_redo', icon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !historyState.canRedo, action: () => history?.redo() },
                    { type: 'separator' },
                    { id: 'cut', labelKey: 'desktop.fm.cut', icon: 'scissors', shortcut: 'Ctrl+X', disabled: readonly || !hasSelection, action: () => cutSelection() },
                    { id: 'copy', labelKey: 'desktop.fm.copy', icon: 'copy', shortcut: 'Ctrl+C', disabled: !hasSelection, action: () => copySelection() },
                    { id: 'copy-path', labelKey: 'desktop.fm.copy_path', shortcut: 'Ctrl+Shift+C', disabled: !hasSelection, action: () => copyPathToClipboard() },
                    { id: 'paste', labelKey: 'desktop.fm.paste', icon: 'clipboard', shortcut: 'Ctrl+V', disabled: readonly || !hasClipboard, action: () => pasteClipboard() },
                    { type: 'separator' },
                    { id: 'rename', labelKey: 'desktop.fm.rename', icon: 'edit', shortcut: 'F2', disabled: readonly || selected.length !== 1, action: () => selectedFile && startRename(selectedFile.path) },
                    { id: 'restore', labelKey: 'desktop.fm.restore', icon: 'undo', disabled: readonly || !hasRestorableTrashSelection(), action: () => restoreSelected() },
                    { id: 'delete', labelKey: deleteActionKey(), icon: 'trash', shortcut: 'Del', danger: true, disabled: readonly || !hasSelection, action: () => deleteSelected() },
                    { type: 'separator' },
                    { id: 'select-all', labelKey: 'desktop.fm.select_all', icon: 'check-square', shortcut: 'Ctrl+A', action: () => selectAll() }
                ]
            },
            {
                id: 'view',
                labelKey: 'desktop.menu_view',
                items: [
                    { id: 'refresh', labelKey: 'desktop.fm.refresh', icon: 'refresh', shortcut: 'F5', action: () => refresh() },
                    { id: 'search', labelKey: 'desktop.search', icon: 'search', shortcut: 'Ctrl+F', action: () => toggleSearch() },
                    { type: 'separator' },
                    { id: 'view-grid', labelKey: 'desktop.fm.view_grid', icon: 'grid', checked: fm.viewMode === 'grid', action: () => { fm.viewMode = 'grid'; savePreferences(); renderAll(); } },
                    { id: 'view-list', labelKey: 'desktop.fm.view_list', icon: 'list', checked: fm.viewMode === 'list', action: () => { fm.viewMode = 'list'; savePreferences(); renderAll(); } },
                    { type: 'separator' },
                    { id: 'toggle-split', labelKey: 'desktop.fm.toggle_split', icon: 'columns', checked: fm.splitViewEnabled, disabled: !fm.splitViewEnabled && !canSplitView(), action: () => toggleSplitView() },
                    { type: 'separator' },
                    {
                        id: 'sort',
                        labelKey: 'desktop.fm.sort_by',
                        icon: 'sort',
                        items: [
                            { id: 'sort-name', labelKey: 'desktop.fm.sort_name', checked: fm.sortBy === 'name', action: () => { fm.sortBy = 'name'; savePreferences(); renderFileContent(); } },
                            { id: 'sort-size', labelKey: 'desktop.fm.sort_size', checked: fm.sortBy === 'size', action: () => { fm.sortBy = 'size'; savePreferences(); renderFileContent(); } },
                            { id: 'sort-date', labelKey: 'desktop.fm.sort_date', checked: fm.sortBy === 'date', action: () => { fm.sortBy = 'date'; savePreferences(); renderFileContent(); } },
                            { id: 'sort-type', labelKey: 'desktop.fm.sort_type', checked: fm.sortBy === 'type', action: () => { fm.sortBy = 'type'; savePreferences(); renderFileContent(); } },
                            { type: 'separator' },
                            { id: 'sort-asc', labelKey: 'desktop.fm.sort_asc', checked: fm.sortAsc, action: () => { fm.sortAsc = true; savePreferences(); renderFileContent(); } },
                            { id: 'sort-desc', labelKey: 'desktop.fm.sort_desc', checked: !fm.sortAsc, action: () => { fm.sortAsc = false; savePreferences(); renderFileContent(); } }
                        ]
                    }
                ]
            }
        ].map(bindMenu));
    }

    function focusFileItem(path, rename = false) {
        const instance = fm;
        const main = activeFileArea();
        const root = main?.closest('.file-manager');
        if (!root || !path) return;
        function focus(scroll) {
            const item = Array.from(main.querySelectorAll('[data-path]')).find(node => node.dataset.path === path);
            const target = rename ? item?.querySelector('[data-rename-input]') : item;
            if (!target) return false;
            target.focus({ preventScroll: !scroll && !rename });
            if (rename) target.select();
            return true;
        }
        if (focus(!main.contains(document.activeElement))) return;
        root.focus({ preventScroll: true });
        main.querySelector('[data-fm-incremental]')?.addEventListener('fm:rendered', () => {
            if (document.activeElement === root && activeFileArea(instance) === main) focus(true);
        }, { once: true });
    }

    function renderFileContent(side = fm.activePane, keepScroll = false) {
        const state = paneRenderState(fm, side);
        const main = activeFileArea(state);
        if (!main) return;
        const retryFocused = state === fm && main.querySelector('[data-fm-retry]') === document.activeElement;
        const nextMain = main.cloneNode(false);
        nextMain.innerHTML = withInstance(state, renderContentHtml);
        const top = keepScroll ? main.scrollTop : 0;
        main.replaceWith(nextMain);
        attachFileItemEvents(nextMain);
        attachMainAreaEvents(nextMain, false);
        attachThumbnailEvents(nextMain);
        scheduleIncrementalFileRender(nextMain);
        if (top) {
            nextMain.scrollTop = top;
            const initial = nextMain.scrollTop;
            if (initial < top) nextMain.querySelector('[data-fm-incremental]')?.addEventListener('fm:rendered', () => {
                if (nextMain.scrollTop === initial) nextMain.scrollTop = top;
            }, { once: true });
        }
        if (state === fm) updateSelectionDOM();
        if (retryFocused) (nextMain.querySelector('[data-fm-retry]') || nextMain.closest('.file-manager'))?.focus({ preventScroll: true });
    }

    function updateSelectionDOM() {
        if (!fm.host) return;
        const root = fm.host.querySelector('.file-manager');
        if (!root) return;
        if (isReadonly()) root.setAttribute('data-readonly', 'true');
        else root.removeAttribute('data-readonly');
        const content = activeFileArea();
        content?.querySelectorAll('.fm-grid-item[data-path], .fm-list-row[data-path]').forEach(item => {
            const selected = fm.selectedPaths.has(item.dataset.path);
            item.classList.toggle('selected', selected);
            item.setAttribute('aria-selected', selected ? 'true' : 'false');
        });
        const status = root.querySelector('.fm-statusbar');
        if (status) status.outerHTML = renderStatusBarHtml();
        const selToolbar = root.querySelector('.fm-selection-toolbar');
        if (selToolbar) {
            const hasSelection = fm.selectedPaths.size > 0;
            selToolbar.classList.toggle('active', !!(fm.selectionMode && hasSelection));
            selToolbar.classList.toggle('has-selection', hasSelection);
            const labelEl = selToolbar.querySelector('.fm-selection-label');
            if (labelEl) labelEl.textContent = selectedCountText(fm.selectedPaths.size);
            const downloadBtn = selToolbar.querySelector('[data-action="selection-download"]');
            if (downloadBtn) {
                const selected = typeof getSelectedFiles === 'function' ? getSelectedFiles() : [];
                const hasFile = selected.length === 1 && selected[0] && selected[0].type === 'file';
                downloadBtn.classList.toggle('is-hidden', !hasFile);
            }
            const restoreBtn = selToolbar.querySelector('[data-action="selection-restore"]');
            if (restoreBtn) {
                restoreBtn.classList.toggle('is-hidden', !hasRestorableTrashSelection());
            }
        }
        if (fm.previewOpen) updatePreviewPanel(root);
        updateWindowMenus();
        updateToolbarState();
    }

    function renderSelectionToolbarHtml() {
        const selected = getSelectedFiles ? (typeof getSelectedFiles === 'function' ? getSelectedFiles() : []) : [];
        const hasFile = selected.length === 1 && selected[0] && selected[0].type === 'file';
        const canRestore = typeof hasRestorableTrashSelection === 'function' && hasRestorableTrashSelection();
        const deleteLabel = esc(t(deleteActionKey()));
        const readonly = (typeof isReadonly === 'function') ? isReadonly() : false;
        const hasSelection = fm.selectedPaths.size > 0;
        const stateClasses = `${fm.selectionMode && hasSelection ? ' active' : ''}${hasSelection ? ' has-selection' : ''}`;
        return `<div class="fm-selection-toolbar${stateClasses}">
            <div class="fm-selection-toolbar-left">
                <button type="button" class="fm-selection-close" data-action="selection-close" title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">
                    ${iconMarkup('x', '\u00D7', 'fm-btn-icon', 16)}
                </button>
                <span class="fm-selection-label">${esc(selectedCountText(fm.selectedPaths.size))}</span>
            </div>
            <div class="fm-selection-toolbar-actions">
                <button type="button" class="fm-selection-btn" data-action="selection-open" title="${esc(t('desktop.context_open'))}" aria-label="${esc(t('desktop.context_open'))}">
                    ${iconMarkup('folder-open', '\u25B6', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn" data-action="selection-copy" title="${esc(t('desktop.fm.copy'))}" aria-label="${esc(t('desktop.fm.copy'))}">
                    ${iconMarkup('copy', '\u2398', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn" data-action="selection-cut" title="${esc(t('desktop.fm.cut'))}" aria-label="${esc(t('desktop.fm.cut'))}"${readonly ? ' disabled' : ''}>
                    ${iconMarkup('scissors', '\u2702', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn${hasFile ? '' : ' is-hidden'}" data-action="selection-download" title="${esc(t('desktop.fm.download'))}" aria-label="${esc(t('desktop.fm.download'))}">
                    ${iconMarkup('download', '\u2193', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn${canRestore ? '' : ' is-hidden'}" data-action="selection-restore" title="${esc(t('desktop.fm.restore'))}" aria-label="${esc(t('desktop.fm.restore'))}"${readonly ? ' disabled' : ''}>
                    ${iconMarkup('undo', '\u21A9', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn" data-action="selection-delete" title="${deleteLabel}" aria-label="${deleteLabel}"${readonly ? ' disabled' : ''}>
                    ${iconMarkup('trash', '\u267B', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-selection-btn" data-action="selection-properties" title="${esc(t('desktop.fm.properties'))}" aria-label="${esc(t('desktop.fm.properties'))}">
                    ${iconMarkup('info', 'i', 'fm-btn-icon', 16)}
                </button>
            </div>
        </div>`;
    }

    function buildMarkup() {
        const tabHtml = typeof renderTabBarHtml === 'function' ? renderTabBarHtml() : '';
        const previewHtml = fm.previewOpen && typeof renderPreviewPanelHtml === 'function' ? renderPreviewPanelHtml() : '';
        
        let bodyHtml = '';
        if (fm.splitViewEnabled && !fm.splitViewSuspended) {
            bodyHtml = `
                ${renderSidebarHtml()}
                <div class="fm-split-body">
                    ${renderPaneHtml('left')}
                    <div class="fm-split-resizer" style="width: 4px; background: var(--vd-border, #333); cursor: col-resize; z-index: 10;"></div>
                    ${renderPaneHtml('right')}
                </div>
                ${previewHtml}
            `;
        } else if (fm.splitViewEnabled) {
            bodyHtml = `
                ${renderSidebarHtml()}
                ${renderPaneHtml(fm.activePane)}
                ${previewHtml}
            `;
        } else {
            bodyHtml = `
                ${renderSidebarHtml()}
                <div class="fm-content">
                    <div class="fm-main" data-fm-main>
                        ${renderContentHtml()}
                    </div>
                </div>
                ${previewHtml}
            `;
        }

        return `<div class="file-manager" data-fm-window="${esc(fm.windowId)}" ${fm.sidebarOpen ? 'data-sidebar-open="true"' : ''} ${fm.previewOpen ? 'data-preview-open="true"' : ''} ${isReadonly() ? 'data-readonly="true"' : ''} tabindex="-1">
            <div class="fm-sidebar-backdrop" ${fm.sidebarOpen && isCompactViewportFM() ? '' : 'hidden'} data-action="sidebar-backdrop-close"></div>
            ${tabHtml}
            ${renderToolbarHtml()}
            ${renderSelectionToolbarHtml()}
            ${fm.splitViewEnabled ? '' : renderSearchHtml()}
            <div class="fm-body">
                ${bodyHtml}
            </div>
            ${renderStatusBarHtml()}
            ${renderDropOverlayHtml()}
        </div>`;
    }

    // Render a background pane without changing the live selection or navigation state.
    function paneRenderState(instance, side) {
        return !side || side === instance.activePane ? instance : { ...instance, ...instance[side + 'Pane'], activePane: side };
    }

    function renderPaneHtml(paneName) {
        const state = paneRenderState(fm, paneName);
        const isActive = fm.activePane === paneName ? ' active' : '';
        return `<div class="fm-pane fm-content${isActive}" data-pane="${paneName}" style="position: relative;">
            <div class="fm-pane-header" style="padding: 4px 8px; font-size: 0.75rem; background: rgba(0,0,0,0.2); border-bottom: 1px solid var(--vd-border, #333); display: flex; align-items: center; justify-content: space-between;">
                <span class="fm-pane-path" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: bold; color: ${fm.activePane === paneName ? 'var(--vd-accent, #27c7a6)' : 'var(--vd-muted, #888)'};">${esc(state.currentPath || '/')}</span>
                ${isActive ? renderSearchHtml() : ''}
            </div>
            <div class="fm-main" data-fm-main style="flex: 1; overflow-y: auto;">
                ${withInstance(state, renderContentHtml)}
            </div>
        </div>`;
    }

    function createPaneState(path, history = [], historyIndex = -1) {
        return {
            storage: { ...fm.storage },
            currentPath: path || '',
            navigationGeneration: fm.navigationGeneration,
            loading: fm.loading,
            loadFailed: fm.loadFailed,
            files: [],
            filteredFiles: null,
            selectedPaths: new Set(),
            history: history,
            historyIndex: historyIndex,
            searchQuery: '',
            lastClickedPath: null,
            renamePath: null,
            renameDraft: null,
            dragOverPath: null,
            scrollPosition: 0
        };
    }

    function toggleSplitView() {
        if (!fm.splitViewEnabled) {
            if (!canSplitView()) return;
            fm.splitViewEnabled = true;
            fm.activePane = 'left';
            
            fm.leftPane = createPaneState(fm.currentPath, [...fm.history], fm.historyIndex);
            fm.leftPane.files = [...fm.files];
            fm.leftPane.filteredFiles = fm.filteredFiles ? [...fm.filteredFiles] : null;
            fm.leftPane.searchQuery = fm.searchQuery;
            fm.leftPane.selectedPaths = new Set(fm.selectedPaths);
            fm.leftPane.lastClickedPath = fm.lastClickedPath;
            
            fm.rightPane = createPaneState(fm.currentPath, [...fm.history], fm.historyIndex);
            fm.rightPane.files = [...fm.files];
            fm.rightPane.filteredFiles = fm.filteredFiles ? [...fm.filteredFiles] : null;
            fm.rightPane.searchQuery = fm.searchQuery;
            
            loadPaneState(fm.leftPane);
        } else {
            // The live pane may have newer selection or filter changes than its last snapshot.
            fm.splitViewEnabled = false;
            fm.leftPane = null;
            fm.rightPane = null;
        }
        fm.splitViewSuspended = false;
        renderAll();
        const toolbar = fm.host?.querySelector('.fm-toolbar');
        const target = toolbar?.querySelector('[data-action="toggle-split"]:enabled')
            || toolbar?.querySelector('[data-action="toggle-preview"]');
        target?.focus({ preventScroll: true });
    }

    function saveActivePaneState() {
        if (!fm.splitViewEnabled) return;
        const pane = fm.activePane === 'right' ? fm.rightPane : fm.leftPane;
        if (!pane) return;
        
        pane.currentPath = fm.currentPath;
        pane.storage = { ...fm.storage };
        pane.loading = fm.loading;
        pane.loadFailed = fm.loadFailed;
        pane.files = [...fm.files];
        pane.filteredFiles = fm.filteredFiles ? [...fm.filteredFiles] : null;
        pane.selectedPaths = new Set(fm.selectedPaths);
        pane.history = [...fm.history];
        pane.historyIndex = fm.historyIndex;
        pane.searchQuery = fm.searchQuery;
        pane.lastClickedPath = fm.lastClickedPath;
        pane.renamePath = fm.renamePath;
        pane.renameDraft = fm.renameDraft;
        
        const main = activeFileArea();
        pane.scrollPosition = main ? main.scrollTop : 0;
    }

    function loadPaneState(pane) {
        if (!pane) return;
        fm.currentPath = pane.currentPath;
        fm.storage = { ...pane.storage };
        fm.loading = pane.loading;
        fm.loadFailed = pane.loadFailed;
        fm.files = [...pane.files];
        fm.filteredFiles = pane.filteredFiles ? [...pane.filteredFiles] : null;
        fm.selectedPaths = new Set(pane.selectedPaths);
        fm.history = [...pane.history];
        fm.historyIndex = pane.historyIndex;
        fm.searchQuery = pane.searchQuery;
        fm.lastClickedPath = pane.lastClickedPath;
        fm.renamePath = pane.renamePath;
        fm.renameDraft = pane.renameDraft;
        
        const search = fm.host?.querySelector('[data-fm-search]');
        if (search) {
            search.hidden = !pane.searchQuery;
            search.querySelector('.fm-search-input').value = pane.searchQuery || '';
            fm.host.querySelector(`.fm-pane[data-pane="${fm.activePane}"] .fm-pane-header`)?.append(search);
        }
    }

    function switchActivePane(paneName) {
        if (!fm.splitViewEnabled || fm.activePane === paneName) return;
        fm.navigationGeneration++;
        fm.storageNavigation?.abort();
        fm.storageNavigation = new AbortController();
        
        saveActivePaneState();
        fm.activePane = paneName;
        const nextPane = paneName === 'right' ? fm.rightPane : fm.leftPane;
        loadPaneState(nextPane);
        if (isRemote() && !fm.storagePolicy?.[fm.storage.provider]) {
            navigate(localLocation(), false);
            return;
        }
        if (fm.loading) {
            navigate(storageLocation(), false);
            return;
        }
        fm.callbacks.onPathChange?.(fm.currentPath, storageLocation());
        if (typeof syncActiveTab === 'function') syncActiveTab(fm.host);
        
        if (fm.host) {
            fm.host.querySelectorAll('.fm-pane').forEach(pane => {
                if (pane.dataset.pane === paneName) {
                    pane.classList.add('active');
                    const pathSpan = pane.querySelector('.fm-pane-path');
                    if (pathSpan) pathSpan.style.color = 'var(--vd-accent, #27c7a6)';
                } else {
                    pane.classList.remove('active');
                    const pathSpan = pane.querySelector('.fm-pane-path');
                    if (pathSpan) pathSpan.style.color = 'var(--vd-muted, #888)';
                }
            });
            
            const breadcrumbWrap = fm.host.querySelector('[data-fm-breadcrumb]');
            if (breadcrumbWrap) breadcrumbWrap.innerHTML = renderBreadcrumbSegments();
            
            const statusBar = fm.host.querySelector('.fm-statusbar');
            if (statusBar) {
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = renderStatusBarHtml();
                statusBar.replaceWith(tempDiv.firstChild);
            }
            
            const sidebar = fm.host.querySelector('.fm-sidebar');
            if (sidebar) {
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = renderSidebarHtml();
                sidebar.replaceWith(tempDiv.firstChild);
            }
            
            const root = fm.host.querySelector('.file-manager');
            if (root) attachNavigationEvents(root);
            updateSelectionDOM();
        }
    }

    function initSplitResize(root) {
        const resizer = root.querySelector('.fm-split-resizer');
        if (!resizer) return;
        
        const leftPane = root.querySelector('.fm-pane[data-pane="left"]');
        const rightPane = root.querySelector('.fm-pane[data-pane="right"]');
        if (!leftPane || !rightPane) return;
        
        let startX = 0;
        let startLeftWidth = 0;
        let containerWidth = 0;
        
        function onPointerMove(e) {
            const dx = e.clientX - startX;
            const newLeftWidth = Math.max(100, Math.min(containerWidth - 100, startLeftWidth + dx));
            const leftPercent = (newLeftWidth / containerWidth) * 100;
            leftPane.style.flex = `none`;
            leftPane.style.width = `${leftPercent}%`;
            rightPane.style.flex = `none`;
            rightPane.style.width = `${100 - leftPercent}%`;
        }
        
        function onPointerUp() {
            document.removeEventListener('pointermove', onPointerMove);
            document.removeEventListener('pointerup', onPointerUp);
            localStorage.setItem('aurago.fm.splitRatio', leftPane.style.width);
        }
        
        resizer.addEventListener('pointerdown', e => {
            e.preventDefault();
            startX = e.clientX;
            startLeftWidth = leftPane.offsetWidth;
            containerWidth = resizer.parentElement.offsetWidth;
            document.addEventListener('pointermove', onPointerMove);
            document.addEventListener('pointerup', onPointerUp);
        });
        
        const savedRatio = localStorage.getItem('aurago.fm.splitRatio');
        if (savedRatio) {
            leftPane.style.flex = 'none';
            leftPane.style.width = savedRatio;
            rightPane.style.flex = 'none';
            const ratioVal = parseFloat(savedRatio);
            rightPane.style.width = `${100 - ratioVal}%`;
        }
    }

    function renderToolbarHtml() {
        const backDisabled = !canGoBack() ? ' disabled' : '';
        const fwdDisabled = !canGoForward() ? ' disabled' : '';
        const fileHistory = sharedFileHistorySnapshot();
        const undoDisabled = fileHistory.canUndo ? '' : ' disabled';
        const redoDisabled = fileHistory.canRedo ? '' : ' disabled';
        return `<div class="fm-toolbar">
            <div class="fm-toolbar-group">
                <button type="button" class="fm-toolbtn fm-sidebar-toggle" data-action="sidebar-toggle" title="${esc(t('desktop.fm.toggle_sidebar'))}" aria-label="${esc(t('desktop.fm.toggle_sidebar'))}">
                    ${iconMarkup('list', '\u2630', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn" data-action="history-undo" title="${esc(t('desktop.menu_undo'))} (Ctrl+Z)" aria-label="${esc(t('desktop.menu_undo'))}"${undoDisabled}>
                    ${iconMarkup('undo', '\u21B6', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn" data-action="history-redo" title="${esc(t('desktop.menu_redo'))} (Ctrl+Shift+Z)" aria-label="${esc(t('desktop.menu_redo'))}"${redoDisabled}>
                    ${iconMarkup('redo', '\u21B7', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn" data-action="back" title="${esc(t('desktop.back'))}" aria-label="${esc(t('desktop.back'))}"${backDisabled}>
                    ${iconMarkup('chevron-left', '\u2039', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn" data-action="forward" title="${esc(t('desktop.forward'))}" aria-label="${esc(t('desktop.forward'))}"${fwdDisabled}>
                    ${iconMarkup('chevron-right', '\u203A', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn" data-action="up" title="${esc(t('desktop.up'))}" aria-label="${esc(t('desktop.up'))}">
                    ${iconMarkup('arrow-up', '\u2191', 'fm-btn-icon', 16)}
                </button>
            </div>
            <div class="fm-toolbar-group fm-breadcrumb-wrap fm-breadcrumb-bar" data-fm-breadcrumb>
                ${renderBreadcrumbSegments()}
            </div>
            <div class="fm-toolbar-group fm-toolbar-right">
                <button type="button" class="fm-toolbtn${fm.previewOpen ? ' active' : ''}" data-action="toggle-preview" title="${esc(t('desktop.fm.toggle_preview'))}" aria-label="${esc(t('desktop.fm.toggle_preview'))}" aria-pressed="${fm.previewOpen ? 'true' : 'false'}">
                    ${iconMarkup('layout', '\u25EB', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn${fm.splitViewEnabled ? ' active' : ''}" data-action="toggle-split" title="${esc(t('desktop.fm.toggle_split'))}" aria-label="${esc(t('desktop.fm.toggle_split'))}" aria-pressed="${fm.splitViewEnabled ? 'true' : 'false'}"${!fm.splitViewEnabled && !canSplitView() ? ' disabled' : ''}>
                    ${iconMarkup('columns', '\u25EB', 'fm-btn-icon', 16)}
                </button>
                <button type="button" class="fm-toolbtn${fm.showHidden ? ' active' : ''}" data-action="toggle-hidden" title="${esc(t('desktop.fm.toggle_hidden'))}" aria-label="${esc(t('desktop.fm.toggle_hidden'))}" aria-pressed="${fm.showHidden ? 'true' : 'false'}">
                    ${iconMarkup(fm.showHidden ? 'eye' : 'eye-off', fm.showHidden ? '\uD83D\uDC41' : '\uD83D\uDC41\u0338', 'fm-btn-icon', 16)}
                </button>
                <div class="fm-view-switch">
                    <button type="button" class="fm-toolbtn fm-view-switch-btn${fm.viewMode === 'grid' ? ' active' : ''}" data-action="view-grid" title="${esc(t('desktop.fm.view_grid'))}" aria-label="${esc(t('desktop.fm.view_grid'))}" aria-pressed="${fm.viewMode === 'grid' ? 'true' : 'false'}">
                        ${iconMarkup('grid', '\u25A6', 'fm-btn-icon', 16)}
                    </button>
                    <button type="button" class="fm-toolbtn fm-view-switch-btn${fm.viewMode === 'list' ? ' active' : ''}" data-action="view-list" title="${esc(t('desktop.fm.view_list'))}" aria-label="${esc(t('desktop.fm.view_list'))}" aria-pressed="${fm.viewMode === 'list' ? 'true' : 'false'}">
                        ${iconMarkup('list', '\u2630', 'fm-btn-icon', 16)}
                    </button>
                </div>
                <button type="button" class="fm-toolbtn" data-action="search-toggle" title="${esc(t('desktop.search'))} (Ctrl+F)" aria-label="${esc(t('desktop.search'))}">
                    ${iconMarkup('search', '\u2315', 'fm-btn-icon', 16)}
                </button>
            </div>
        </div>`;
    }

    function renderSearchHtml() {
        const hidden = fm.searchQuery ? '' : ' hidden';
        return `<div class="fm-search-bar" data-fm-search${hidden}>
            ${iconMarkup('search', '\u2315', 'fm-search-icon', 14)}
            <input type="text" class="fm-search-input" aria-label="${esc(t('desktop.fm.search_placeholder'))}" placeholder="${esc(t('desktop.fm.search_placeholder'))}" value="${esc(fm.searchQuery)}" inputmode="search" enterkeyhint="search" autocapitalize="off">
            <button type="button" class="fm-search-clear" data-action="search-clear" aria-label="${esc(t('desktop.fm.search_clear'))}">${iconMarkup('x', '\u00D7', '', 14)}</button>
        </div>`;
    }

    function renderSidebarHtml() {
        const items = fm.directories.map(dir => {
            const isActive = !isRemote() && (fm.currentPath === dir || fm.currentPath.startsWith(dir + '/'));
            const iconKey = iconForDirectory(baseName(dir) || dir);
            return `<div class="fm-sidebar-item${isActive ? ' active' : ''}" data-sidebar-path="${esc(dir)}" role="button" tabindex="0">
                ${iconMarkup(iconKey, '\u25A0', 'fm-sidebar-icon', 18, 'folder')}
                <span class="fm-sidebar-label">${esc(baseName(dir) || dir)}</span>
            </div>`;
        }).join('');

        const favs = fm.favorites || [];
        const favItems = favs.map((fav, idx) => {
            const loc = savedLocation(fav);
            const isActive = locationKey(storageLocation()) === locationKey(loc);
            return `<div class="fm-sidebar-item${isActive ? ' active' : ''} fm-favorite-item" data-sidebar-path="${esc(loc.path)}" draggable="true" data-fav-index="${idx}" role="button" tabindex="0" style="position:relative">
                ${iconMarkup('star', '\u2605', 'fm-sidebar-icon', 18)}
                <span class="fm-sidebar-label">${esc((loc.provider === 'local' ? '' : storageName({ ...fm, storage: loc }) + ' · ') + (baseName(loc.path) || '/'))}</span>
                <button type="button" class="fm-favorite-remove" data-remove-storage-favorite="${idx}" title="${esc(t('desktop.fm.remove_favorite'))}" style="position:absolute;right:8px;background:none;border:none;color:var(--vd-muted);cursor:pointer;font-size:1rem;line-height:1;display:none;align-items:center;justify-content:center;height:100%;top:0">&times;</button>
            </div>`;
        }).join('');

        return `<aside class="fm-sidebar">
            ${renderStorageSidebar()}
            <div class="fm-sidebar-section">
                <div class="fm-sidebar-head">${esc(t('desktop.fm.quick_access'))}</div>
                ${items || `<div class="fm-sidebar-empty">${esc(t('desktop.fm.workspace_root'))}</div>`}
            </div>
            <div class="fm-sidebar-section fm-favorites-section">
                <div class="fm-sidebar-head">${esc(t('desktop.fm.favorites'))}</div>
                ${favItems || `<div class="fm-sidebar-empty" style="font-size:0.7rem;color:var(--vd-muted);padding:8px 12px">${esc(t('desktop.fm.drag_favorite_hint'))}</div>`}
            </div>
        </aside>`;
    }

    function renderBreadcrumbSegments() {
        const parts = fm.currentPath.split('/').filter(Boolean);
        let accumulated = '';
        const segments = parts.map((part, index) => {
            accumulated = joinPath(accumulated, part);
            const isLast = index === parts.length - 1;
            return `<span class="fm-breadcrumb-segment${isLast ? ' current' : ''}" data-breadcrumb-path="${esc(accumulated)}" role="button" tabindex="0">${esc(fm.storage?.provider === 'gog' ? fm.gogLocations?.get(fm.storage.account_id + '/' + accumulated)?.name || part : part)}</span>`;
        });
        return (isRemote() ? `<span class="fm-breadcrumb-segment" data-breadcrumb-path="" role="button" tabindex="0">${esc(storageName())}</span><span class="fm-breadcrumb-separator">/</span>` : '') + segments.join(`<span class="fm-breadcrumb-separator">/</span>`);
    }

    function renderContentHtml() {
        if (fm.loading) {
            return `<div class="fm-loading"><div class="fm-spinner"></div><div>${esc(t('desktop.fm.loading'))}</div></div>`;
        }
        if (fm.loadFailed) {
            const retrying = !isRemote() && fm.fileMetadataRefreshes?.has(localDirectoryKey(fm.currentPath));
            return `<div class="fm-empty"><div role="status">${esc(t('desktop.fm.error_load'))}</div>
                <button type="button" class="vd-button" data-fm-retry${retrying ? ' aria-busy="true"' : ''}>${esc(t(retrying ? 'desktop.fm.loading' : 'desktop.retry'))}</button></div>`;
        }
        const files = getDisplayFiles();
        if (!files.length) {
            if (fm.filteredFiles !== null && fm.searchQuery) {
                return `<div class="fm-empty">${iconMarkup('search', '\u2315', 'fm-empty-icon', 32)}<div>${esc(t('desktop.fm.no_results', { query: fm.searchQuery }))}</div></div>`;
            }
            return `<div class="fm-empty">${iconMarkup('folder-open', '\u25A1', 'fm-empty-icon', 32, 'folder')}<div>${esc(t('desktop.fm.empty_folder'))}</div></div>`;
        }
        const renderFiles = files.length > FILE_INCREMENTAL_THRESHOLD ? files.slice(0, FILE_RENDER_BATCH_SIZE) : files;
        const incrementalAttr = files.length > FILE_INCREMENTAL_THRESHOLD ? ` data-fm-incremental="${esc(String(files.length))}"` : '';
        if (fm.viewMode === 'grid') {
            return `<div class="fm-grid"${incrementalAttr}>${renderFiles.map(f => renderGridItem(f)).join('')}</div>`;
        }
        return `<div class="fm-list">
            <div class="fm-list-header">
                <div class="fm-list-cell fm-col-name" data-sort="name" role="button" tabindex="0" style="position:relative">
                    ${esc(t('desktop.fm.sort_name'))}
                    ${fm.sortBy === 'name' ? iconMarkup(fm.sortAsc ? 'chevron-up' : 'chevron-down', fm.sortAsc ? '\u2191' : '\u2193', 'fm-sort-indicator', 12) : ''}
                    <div class="fm-col-resize-handle" data-col-key="name"></div>
                </div>
                <div class="fm-list-cell fm-col-size" data-sort="size" role="button" tabindex="0" style="position:relative">
                    ${esc(t('desktop.fm.sort_size'))}
                    ${fm.sortBy === 'size' ? iconMarkup(fm.sortAsc ? 'chevron-up' : 'chevron-down', fm.sortAsc ? '\u2191' : '\u2193', 'fm-sort-indicator', 12) : ''}
                    <div class="fm-col-resize-handle" data-col-key="size"></div>
                </div>
                <div class="fm-list-cell fm-col-date" data-sort="date" role="button" tabindex="0" style="position:relative">
                    ${esc(t('desktop.fm.sort_date'))}
                    ${fm.sortBy === 'date' ? iconMarkup(fm.sortAsc ? 'chevron-up' : 'chevron-down', fm.sortAsc ? '\u2191' : '\u2193', 'fm-sort-indicator', 12) : ''}
                    <div class="fm-col-resize-handle" data-col-key="date"></div>
                </div>
                <div class="fm-list-cell fm-col-type" data-sort="type" role="button" tabindex="0" style="position:relative">
                    ${esc(t('desktop.fm.sort_type'))}
                    ${fm.sortBy === 'type' ? iconMarkup(fm.sortAsc ? 'chevron-up' : 'chevron-down', fm.sortAsc ? '\u2191' : '\u2193', 'fm-sort-indicator', 12) : ''}
                    <div class="fm-col-resize-handle" data-col-key="type"></div>
                </div>
            </div>
            <div class="fm-list-body"${incrementalAttr}>${renderFiles.map(f => renderListRow(f)).join('')}</div>
        </div>`;
    }

    function scheduleIncrementalFileRender(root) {
        if (!root) return;
        const instance = fm;
        const schedule = window.requestAnimationFrame || ((callback) => window.setTimeout(callback, 16));
        for (const target of root.querySelectorAll('[data-fm-incremental]')) {
            const side = target.closest('.fm-pane')?.dataset.pane;
            const files = withInstance(paneRenderState(instance, side), getDisplayFiles);
            let index = target.childElementCount;
            function pump() {
                if (!isLiveInstance(instance) || !target.isConnected || !instance.host.contains(target)) return;
                const chunk = files.slice(index, index + FILE_RENDER_BATCH_SIZE);
                const html = withInstance(paneRenderState(instance, side), () =>
                    chunk.map(fm.viewMode === 'grid' ? renderGridItem : renderListRow).join(''));
                target.insertAdjacentHTML('beforeend', html);
                withInstance(instance, () => attachFileItemEvents(target));
                index += chunk.length;
                if (index < files.length) schedule(pump);
                else {
                    delete target.dataset.fmIncremental;
                    target.dispatchEvent(new Event('fm:rendered'));
                }
            }
            schedule(pump);
        }
    }

    function renderGridItem(file) {
        const isDir = file.type === 'directory';
        const iconKey = isDir ? iconForDirectory(file.name) : iconForFile(file);
        const selected = fm.selectedPaths.has(file.path) ? ' selected' : '';
        const cut = (fm.clipboard && fm.clipboard.mode === 'cut' && fm.clipboard.paths.includes(file.path)) ? ' cut-item' : '';
        const preview = !isDir && isPreviewableImage(file);
        const nameContent = fm.renamePath === file.path
            ? `<input class="fm-rename-input" data-rename-input value="${esc(fm.renameDraft == null ? file.name : fm.renameDraft)}" aria-label="${esc(t('desktop.fm.rename'))}">`
            : esc(file.name);
        return `<div class="fm-grid-item${selected}${cut}" data-path="${esc(file.path)}" data-type="${esc(file.type)}" role="button" tabindex="0" title="${esc(file.name)}">
            <div class="fm-grid-icon${preview ? ' has-preview' : ''}">${thumbnailMarkup(file, iconKey, isDir ? '\u25A0' : '\u25A1', 'grid')}</div>
            <div class="fm-grid-name">${nameContent}</div>
        </div>`;
    }



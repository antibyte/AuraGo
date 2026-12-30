    function fileManagerIsArchive(name) {
        const value = String(name || '');
        if (/\.txt\.gz$/i.test(value)) return false;
        return /\.(?:tar\.(?:gz|bz2|xz|zst|lzma|lz)|tgz|tbz2?|txz|tzst|zip|7z|rar|tar|gz|bz2|xz|zst|lzma|lz|cab|iso|wim|arj|lzh|lha|cpio|deb|rpm|xar|img|raw|ext[234]|squashfs|sqsh|sfs|btrfs|xfs|erofs|cramfs|qcow2?|vmdk|vhdx?|vdi|dmg|udf)$/i.test(value);
    }

    function renderListRow(file) {
        const isDir = file.type === 'directory';
        const iconKey = isDir ? iconForDirectory(file.name) : iconForFile(file);
        const selected = fm.selectedPaths.has(file.path) ? ' selected' : '';
        const cut = (fm.clipboard && fm.clipboard.mode === 'cut' && fm.clipboard.paths.includes(file.path)) ? ' cut-item' : '';
        const rawName = String(file.name || '');
        const extension = rawName.includes('.') && !rawName.startsWith('.') ? rawName.split('.').pop().toUpperCase() : '';
        const typeLabel = isDir ? t('desktop.fm.prop_folder') : (extension || t('desktop.fm.prop_file'));
        const nameContent = fm.renamePath === file.path
            ? `<input class="fm-rename-input" data-rename-input value="${esc(fm.renameDraft == null ? file.name : fm.renameDraft)}" aria-label="${esc(t('desktop.fm.rename'))}">`
            : esc(file.name);
        return `<div class="fm-list-row${selected}${cut}" data-path="${esc(file.path)}" data-type="${esc(file.type)}" role="button" tabindex="0">
            <div class="fm-list-cell fm-col-name">
                <span class="fm-list-icon">${thumbnailMarkup(file, iconKey, isDir ? '\u25A0' : '\u25A1', 'list')}</span>
                <span class="fm-list-name" title="${esc(file.name)}">${nameContent}</span>
            </div>
            <div class="fm-list-cell fm-col-size">${isDir ? '\u2014' : esc(fmtBytes(file.size))}</div>
            <div class="fm-list-cell fm-col-date">${esc(formatDate(file.modified))}</div>
            <div class="fm-list-cell fm-col-type">${esc(typeLabel)}</div>
        </div>`;
    }

    function fileCountText() {
        if (fm.loadFailed) return t('desktop.fm.storage_offline');
        if (fm.loading) return t('desktop.fm.loading');
        const total = visibleFiles(fm.files).length;
        if (fm.filteredFiles !== null) {
            return t('desktop.fm.items_filtered', { count: visibleFiles(fm.filteredFiles).length, total });
        }
        return t(total === 1 ? 'desktop.fm.items_one' : 'desktop.fm.items', { count: total });
    }

    function renderStatusBarHtml() {
        const selectedCount = fm.selectedPaths.size;
        const selectedSize = selectedCount > 0 ? ' (' + fmtBytes(getSelectedSize()) + ')' : '';
        const clipboard = sharedFileClipboard();
        const clipboardIndicator = clipboard && clipboard.paths && clipboard.paths.length
            ? `<span class="fm-status-sep">|</span><span class="fm-status-clipboard" title="${esc(clipboard.paths.join('\n'))}">📋 ${esc(clipboard.mode === 'cut' ? t('desktop.fm.clipboard_cut', { count: clipboard.paths.length }) : t('desktop.fm.clipboard_copied', { count: clipboard.paths.length }))}</span>`
            : '';
        const sortField = ['name', 'size', 'date', 'type'].includes(fm.sortBy) ? fm.sortBy : 'name';
        return `<div class="fm-statusbar">
            <div class="fm-status-left">
                <span>${esc(fileCountText())}</span>
                ${selectedCount > 0 ? `<span class="fm-status-sep">|</span><span>${esc(selectedCountText(selectedCount))}${esc(selectedSize)}</span>` : ''}
                ${clipboardIndicator}
            </div>
            <div class="fm-status-right">
                <span>${esc(t('desktop.fm.sort_' + sortField))}</span>
                <span class="fm-status-sep">|</span>
                <span>${esc(fm.sortAsc ? t('desktop.fm.sort_asc') : t('desktop.fm.sort_desc'))}</span>
            </div>
        </div>`;
    }

    function renderDropOverlayHtml() {
        if (fm.callbacks?.readonly || storageReadonly()) return '';
        return `<div class="fm-drop-overlay" data-fm-drop-overlay>
            <div class="fm-drop-message">
                ${iconMarkup('upload', '\u2191', 'fm-drop-icon', 48)}
                <div>${esc(t('desktop.fm.drop_here'))}</div>
            </div>
        </div>`;
    }

    function attachNavigationEvents(root) {
        attachStorageSidebarEvents(root);
        // Breadcrumb segments
        root.querySelectorAll('[data-breadcrumb-path]').forEach(seg => {
            seg.addEventListener('click', () => navigate(seg.dataset.breadcrumbPath));
            seg.addEventListener('keydown', e => { if (e.key === 'Enter') navigate(seg.dataset.breadcrumbPath); });
            seg.addEventListener('dragover', handleBreadcrumbDragOver);
            seg.addEventListener('dragenter', handleBreadcrumbDragEnter);
            seg.addEventListener('dragleave', handleBreadcrumbDragLeave);
            seg.addEventListener('drop', handleBreadcrumbDrop);
        });

        // Sidebar items
        root.querySelectorAll('[data-sidebar-path]').forEach(item => {
            item.addEventListener('click', e => {
                if (e.target.closest('[data-action="remove-favorite"]')) return;
                fm.sidebarOpen = false;
                navigate(item.hasAttribute('data-fav-index') ? savedLocation(fm.favorites[Number(item.dataset.favIndex)]) : localLocation(item.dataset.sidebarPath));
            });
            item.addEventListener('keydown', e => {
                if (e.key === 'Enter') {
                    fm.sidebarOpen = false;
                    navigate(item.hasAttribute('data-fav-index') ? savedLocation(fm.favorites[Number(item.dataset.favIndex)]) : localLocation(item.dataset.sidebarPath));
                }
            });
        });

        // Favorites drag & drop
        root.querySelectorAll('.fm-favorite-item').forEach(item => {
            item.addEventListener('dragstart', e => {
                if (typeof handleFavDragStart === 'function') handleFavDragStart(e);
            });
            item.addEventListener('dragover', e => {
                if (typeof handleFavDragOver === 'function') handleFavDragOver(e);
            });
            item.addEventListener('drop', e => {
                if (typeof handleFavDrop === 'function') handleFavDrop(e);
            });
        });

        const favSection = root.querySelector('.fm-favorites-section');
        if (favSection) {
            favSection.addEventListener('dragover', e => {
                if (typeof handleFavoritesSectionDragOver === 'function') handleFavoritesSectionDragOver(e);
            });
            favSection.addEventListener('drop', e => {
                if (typeof handleFavoritesSectionDrop === 'function') handleFavoritesSectionDrop(e);
            });
        }

        root.querySelectorAll('[data-action="remove-favorite"]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                if (typeof toggleFavorite === 'function') toggleFavorite(btn.dataset.path);
            });
        });
    }

    function attachEvents() {
        if (!fm.host) return;
        const root = fm.host.querySelector('.file-manager');
        if (!root) return;
        attachNavigationEvents(root);
        attachStorageEvents(root);

        root.addEventListener('focusin', activateKeyboardWindow, true);
        root.addEventListener('pointerdown', activateKeyboardWindow, true);
        root.addEventListener('drop', activateKeyboardWindow, true);

        // Toolbar buttons
        root.querySelectorAll('[data-action]').forEach(btn => {
            btn.addEventListener('click', handleActionClick);
        });

        // Tab click and drag-drop events
        root.querySelectorAll('.fm-tab').forEach(tab => {
            tab.addEventListener('keydown', handleTabKeyDown);
            tab.addEventListener('click', e => {
                if (e.target.closest('[data-action="close-tab"]')) return;
                const idx = parseInt(tab.dataset.tabIndex);
                if (typeof switchTab === 'function') switchTab(idx);
            });
            tab.addEventListener('dragstart', e => {
                if (typeof handleTabDragStart === 'function') handleTabDragStart(e);
            });
            tab.addEventListener('dragover', e => {
                if (typeof handleTabDragOver === 'function') handleTabDragOver(e);
            });
            tab.addEventListener('drop', e => {
                if (typeof handleTabDrop === 'function') handleTabDrop(e);
            });
        });
        const tabNewBtn = root.querySelector('.fm-tab-new');
        if (tabNewBtn) {
            tabNewBtn.addEventListener('click', () => {
                if (typeof createNewTab === 'function') createNewTab();
            });
        }
        root.querySelectorAll('[data-action="close-tab"]').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                if (typeof closeTab === 'function') closeTab(parseInt(btn.dataset.tabIndex));
            });
        });

        // Search input
        const searchInput = root.querySelector('.fm-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', e => {
                fm.searchQuery = e.target.value;
                applyFilter();
                renderFileContent();
            });
        }

        attachMainAreaEvents(root, true);
        attachThumbnailEvents(root);
        attachFileItemEvents(root);
    }

    function attachRenameEvents(root) {
        const instance = fm;
        root.querySelectorAll('[data-rename-input]').forEach(renameInput => {
            if (renameInput.dataset.fmBound) return;
            renameInput.dataset.fmBound = 'true';
            renameInput.addEventListener('click', event => event.stopPropagation());
            renameInput.addEventListener('input', () => withInstance(instance, () => { instance.renameDraft = renameInput.value; }));
            renameInput.addEventListener('keydown', event => {
                withInstance(instance, () => {
                    event.stopPropagation();
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        finishRename(renameInput, true);
                    }
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        cancelRename();
                    }
                });
            });
            renameInput.addEventListener('blur', () => {
                if (renameInput.isConnected && activeFileArea(instance)?.contains(renameInput)) withInstance(instance, () => finishRename(renameInput));
            });
        });
    }

    function attachThumbnailEvents(root) {
        root.querySelectorAll('img[data-fm-thumb], .fm-thumb img').forEach(img => {
            img.addEventListener('error', () => {
                const thumb = img.closest('.fm-thumb');
                if (thumb) thumb.classList.add('failed');
            }, { once: true });
        });
    }

    function attachFileItemEvents(root) {
        attachRenameEvents(root);
        root.querySelectorAll('[data-path]').forEach(item => {
            if (item.dataset.fmBound === 'true') return;
            item.dataset.fmBound = 'true';
            item.addEventListener('click', handleItemClick);
            item.addEventListener('dblclick', handleItemDblClick);
            item.addEventListener('contextmenu', handleItemContextMenu);
            wireLongPress(item, handleItemLongPress);
            item.addEventListener('keydown', handleItemKeyDown);
            item.draggable = true;
            item.addEventListener('dragstart', handleDragStart);
            item.addEventListener('dragenter', handleDragEnter);
            item.addEventListener('dragleave', handleDragLeaveItem);
            item.addEventListener('dragover', handleDragOverItem);
            item.addEventListener('drop', handleItemDrop);
        });
    }

    function attachMainAreaEvents(root, includePersistentDropOverlay) {
        root.querySelectorAll('.fm-selection-toolbar [data-action]').forEach(btn => {
            if (btn.dataset.fmSelBound === 'true') return;
            btn.dataset.fmSelBound = 'true';
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const action = btn.dataset.action;
                const selected = getSelectedFiles();
                const singleFile = selected.length === 1 ? selected[0] : null;
                switch (action) {
                    case 'selection-close': exitSelectionMode(); break;
                    case 'selection-open':
                        if (singleFile) openFileItem(singleFile.path, singleFile.type);
                        break;
                    case 'selection-copy': copySelection(); break;
                    case 'selection-cut': cutSelection(); break;
                    case 'selection-delete': deleteSelected(); break;
                    case 'selection-restore': restoreSelected(); break;
                    case 'selection-download':
                        if (singleFile && singleFile.type === 'file') downloadFile(singleFile);
                        break;
                    case 'selection-properties':
                        if (singleFile) showProperties(singleFile);
                        break;
                }
            });
        });
        root.querySelectorAll('[data-sort]').forEach(header => {
            header.addEventListener('click', () => {
                const sortKey = header.dataset.sort;
                if (fm.sortBy === sortKey) fm.sortAsc = !fm.sortAsc;
                else { fm.sortBy = sortKey; fm.sortAsc = true; }
                savePreferences();
                renderFileContent();
            });
        });

        for (const main of root.matches('[data-fm-main]') ? [root] : root.querySelectorAll('[data-fm-main]')) {
            main.querySelector('[data-fm-retry]')?.addEventListener('click', event => {
                const button = event.currentTarget;
                if (button.hasAttribute('aria-busy')) return;
                button.setAttribute('aria-busy', 'true');
                button.textContent = t('desktop.fm.loading');
                refresh();
            });
            main.addEventListener('click', e => {
                if (e.target === main || e.target.classList.contains('fm-empty') || e.target.classList.contains('fm-grid') || e.target.classList.contains('fm-list-body')) {
                    exitSelectionMode();
                    renderFileContent();
                }
            });
            main.addEventListener('contextmenu', handleEmptyContextMenu);
            main.addEventListener('dragover', handleDragOver);
            main.addEventListener('dragleave', handleDragLeave);
            main.addEventListener('drop', handleDrop);
        }

        if (includePersistentDropOverlay) {
            const dropOverlay = root.querySelector('[data-fm-drop-overlay]');
            if (dropOverlay) {
                dropOverlay.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); });
                dropOverlay.addEventListener('dragleave', e => { hideDropOverlay(); });
                dropOverlay.addEventListener('drop', handleExternalDrop);
            }
        }
    }

    function handleActionClick(e) {
        const action = e.currentTarget.dataset.action;
        if (action === 'history-undo') sharedFileHistoryAction('undo');
        else if (action === 'history-redo') sharedFileHistoryAction('redo');
        else if (action === 'sidebar-toggle') handleSidebarToggle();
        else if (action === 'sidebar-backdrop-close') { fm.sidebarOpen = false; renderAll(); }
        else if (action === 'back') goBack();
        else if (action === 'forward') goForward();
        else if (action === 'up') goUp();
        else if (action === 'view-grid') { fm.viewMode = 'grid'; savePreferences(); renderAll(); }
        else if (action === 'view-list') { fm.viewMode = 'list'; savePreferences(); renderAll(); }
        else if (action === 'search-toggle' || action === 'search-clear') toggleSearch();
        else if (action === 'refresh') refresh();
        else if (action === 'upload') uploadFiles();
        else if (action === 'new-file') createNewFile();
        else if (action === 'new-folder') createNewFolder();
        else if (action === 'sort-menu') showSortMenu(e);
        else if (action === 'toggle-hidden') { fm.showHidden = !fm.showHidden; applyFilter(); renderAll(); }
        else if (action === 'toggle-preview') {
            fm.previewOpen = e.currentTarget.getAttribute('aria-pressed') === 'false';
            fm.compactPreviewOpen = fm.previewOpen;
            if (!fm.previewOpen) fm.previewState?.request?.abort();
            fm.splitViewSuspended = fm.splitViewEnabled && !canSplitView();
            fm.lastCanSplit = canSplitView();
            savePreferences();
            renderAll();
            const root = fm.host?.querySelector('.file-manager');
            const focusTarget = fm.previewOpen
                ? root?.querySelector('.fm-preview-close')
                : root?.querySelector('.fm-toolbar [data-action="toggle-preview"]');
            focusTarget?.focus({ preventScroll: true });
        }
        else if (action === 'toggle-split') { if (typeof toggleSplitView === 'function') toggleSplitView(); }
        else if (action === 'calc-folder-size') {
            calculateFolderSize(e.currentTarget.closest('[data-preview-folder-size]'));
        }
    }

    function handleSidebarToggle() {
        fm.sidebarOpen = !fm.sidebarOpen;
        renderAll();
    }

    function isCompactViewportFM() {
        const rootWidth = fm.host?.querySelector('.file-manager')?.clientWidth || 0;
        return rootWidth > 0 ? rootWidth <= 820 : !!(window.matchMedia && window.matchMedia('(max-width: 820px)').matches);
    }

    function readonlyGuardItems(items) {
        if (isRemote()) items = items.filter(item => !['view', 'add-to-chat', 'ask-agent', 'create-symlink', 'compress-zip', 'extract-zip-here', 'extract-zip-to', 'open-terminal', 'batch-rename'].includes(item.action));
        if (!isReadonly()) return items;
        const blocked = new Set(['cut', 'paste', 'rename', 'delete', 'new-file', 'new-folder', 'restore', 'empty-trash', 'duplicate',
            'compress-zip', 'extract-zip-here', 'extract-zip-to', 'create-symlink', 'batch-rename']);
        if (fm.loading || fm.loadFailed) blocked.add('open-terminal');
        return items.map(item => item.separator || !blocked.has(item.action) ? item : Object.assign({}, item, { disabled: true, handler: () => {} }));
    }

    function toggleSearch() {
        const searchBar = fm.host.querySelector('[data-fm-search]');
        if (!searchBar) return;
        if (searchBar.hidden) {
            searchBar.hidden = false;
            const input = searchBar.querySelector('.fm-search-input');
            if (input) input.focus();
        } else {
            searchBar.hidden = true;
            fm.searchQuery = '';
            applyFilter();
            renderAll();
            fm.host.querySelector('.fm-toolbar [data-action="search-toggle"]')?.focus({ preventScroll: true });
        }
    }

    function showSortMenu(e) {
        const items = [
            { label: t('desktop.fm.sort_name'), action: 'sort-name', handler: () => { fm.sortBy = 'name'; savePreferences(); renderFileContent(); } },
            { label: t('desktop.fm.sort_size'), action: 'sort-size', handler: () => { fm.sortBy = 'size'; savePreferences(); renderFileContent(); } },
            { label: t('desktop.fm.sort_date'), action: 'sort-date', handler: () => { fm.sortBy = 'date'; savePreferences(); renderFileContent(); } },
            { label: t('desktop.fm.sort_type'), action: 'sort-type', handler: () => { fm.sortBy = 'type'; savePreferences(); renderFileContent(); } },
            { separator: true },
            { label: t('desktop.fm.sort_asc'), action: 'sort-asc', handler: () => { fm.sortAsc = true; savePreferences(); renderFileContent(); } },
            { label: t('desktop.fm.sort_desc'), action: 'sort-desc', handler: () => { fm.sortAsc = false; savePreferences(); renderFileContent(); } },
        ];
        const rect = e.currentTarget.getBoundingClientRect();
        showContextMenu(rect.left, rect.bottom + 4, items);
    }

    function handleItemClick(e) {
        const path = e.currentTarget.dataset.path;
        const type = e.currentTarget.dataset.type;
        if (isTouchLikePointer(e)) {
            e.preventDefault();
            if (fm.selectionMode) {
                toggleSelection(path);
                fm.lastClickedPath = path;
                activateKeyboardWindow();
                updateSelectionDOM();
                focusFileItem(path);
                return;
            }
            openFileItem(path, type);
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            toggleSelection(path);
        } else if (e.shiftKey && fm.lastClickedPath) {
            rangeSelection(fm.lastClickedPath, path);
        } else {
            clearSelection();
            addSelection(path);
        }
        fm.lastClickedPath = path;
        activateKeyboardWindow();
        updateSelectionDOM();
        focusFileItem(path);
    }

    function handleItemLongPress(e) {
        const path = e.currentTarget.dataset.path;
        fm.selectionMode = true;
        toggleSelection(path);
        fm.lastClickedPath = path;
        activateKeyboardWindow();
        updateSelectionDOM();
        focusFileItem(path);
        if (navigator.vibrate) navigator.vibrate(15);
    }

    function exitSelectionMode() {
        fm.selectionMode = false;
        clearSelection();
        updateSelectionDOM();
    }

    function openFileItem(path, type) {
        const file = fm.files.find(f => f.path === path);
        if (!file) return;
        if (type === 'directory') {
            navigate(file.path);
        } else {
            openFileEntry(file);
        }
    }

    function handleItemDblClick(e) {
        const path = e.currentTarget.dataset.path;
        const type = e.currentTarget.dataset.type;
        openFileItem(path, type);
    }

    function handleItemKeyDown(e) {
        const path = e.currentTarget.dataset.path;
        const type = e.currentTarget.dataset.type;
        if (e.key === 'Enter') {
            e.preventDefault();
            openFileItem(path, type);
        } else if (e.key === 'F2') {
            if (isReadonly()) return;
            e.preventDefault();
            startRename(path);
        } else if (e.key === 'Delete') {
            if (isReadonly()) return;
            e.preventDefault();
            deleteSelected();
        }
    }

    function handleItemContextMenu(e) {
        e.preventDefault();
        e.stopPropagation();
        const path = e.currentTarget.dataset.path;
        const type = e.currentTarget.dataset.type;
        const file = fm.files.find(f => f.path === path);
        if (!file) return;
        if (!fm.selectedPaths.has(path)) {
            clearSelection();
            addSelection(path);
            updateSelectionDOM();
        }
        const hasClipboard = hasSharedFileClipboard();
        const items = [
            { label: t('desktop.fm.open'), action: 'open', icon: 'folder-open', shortcut: 'Enter', handler: () => { if (type === 'directory') navigate(path); else openFileEntry(file); } },
        ];
        if (type === 'file') {
            const openWithItems = buildOpenWithSubmenu(file);
            if (openWithItems.length) {
                items.push({ label: t('desktop.fm.open_with'), action: 'open-with', icon: 'apps', items: openWithItems });
            }
        }
        if (type === 'file' && isViewerFile(file.name || '')) {
            items.push({ label: t('desktop.fm.view'), action: 'view', icon: 'eye', handler: () => { if (fm.callbacks && typeof fm.callbacks.openApp === 'function') fm.callbacks.openApp('viewer', { path: file.path }); else openFileEntry(file); } });
        }
        if (type === 'file') {
            items.push(
                { separator: true },
                { label: t('desktop.fm.add_to_chat'), action: 'add-to-chat', icon: 'chat', handler: () => { if (fm.callbacks && typeof fm.callbacks.addFileToChat === 'function') fm.callbacks.addFileToChat(file); } },
                { label: t('desktop.fm.ask_agent'), action: 'ask-agent', icon: 'agent', handler: () => { if (fm.callbacks && typeof fm.callbacks.askAgentAboutFile === 'function') fm.callbacks.askAgentAboutFile(file); } }
            );
        }
        items.push(
            { separator: true },
            { label: t('desktop.fm.cut'), action: 'cut', icon: 'scissors', shortcut: 'Ctrl+X', handler: () => cutSelection() },
            { label: t('desktop.fm.copy'), action: 'copy', icon: 'copy', shortcut: 'Ctrl+C', handler: () => copySelection() },
            { label: t('desktop.fm.copy_path'), action: 'copy-path', icon: 'text', shortcut: 'Ctrl+Shift+C', handler: () => copyPathToClipboard(path) },
            { label: t('desktop.fm.paste'), action: 'paste', icon: 'clipboard', shortcut: 'Ctrl+V', disabled: !hasClipboard, handler: () => pasteClipboard(type === 'directory' ? path : fm.currentPath) },
            { label: t('desktop.fm.duplicate'), action: 'duplicate', icon: 'copy', shortcut: 'Ctrl+D', handler: () => duplicateSelected() },
            { label: t('desktop.fm.create_symlink'), action: 'create-symlink', icon: 'link', handler: () => createSymlink(file) },
        );
        const selected = getSelectedFiles();
        if (selected.length > 1) {
            items.push({ label: t('desktop.fm.batch_rename'), action: 'batch-rename', icon: 'edit', handler: () => { if (typeof executeBatchRename === 'function') executeBatchRename(); } });
        }
        if (selected.length > 0) {
            items.push({ label: t('desktop.fm.compress_zip'), action: 'compress-zip', icon: 'archive', handler: () => { if (typeof compressSelectionToZip === 'function') compressSelectionToZip(); } });
        }
        if (type === 'file' && fileManagerIsArchive(file.name)) {
            items.push(
                { label: t('desktop.fm.extract_zip'), action: 'extract-zip-here', icon: 'archive', handler: () => { if (typeof extractZip === 'function') extractZip(file, true); } },
                { label: t('desktop.fm.extract_zip_to'), action: 'extract-zip-to', icon: 'archive', handler: () => { if (typeof extractZip === 'function') extractZip(file, false); } }
            );
        }
        if (type === 'directory') {
            const isFav = fm.favorites && fm.favorites.some(fav => locationKey(savedLocation(fav)) === locationKey(storageLocation(path)));
            items.push({
                label: isFav ? t('desktop.fm.remove_favorite') : t('desktop.fm.add_favorite'),
                action: isFav ? 'remove-favorite' : 'add-favorite',
                icon: 'star',
                handler: () => { if (typeof toggleFavorite === 'function') toggleFavorite(path); }
            });
        }
        items.push(
            { separator: true },
            { label: t('desktop.fm.rename'), action: 'rename', icon: 'edit', shortcut: 'F2', handler: () => startRename(path) },
        );
        if (hasRestorableTrashSelection()) {
            items.push({ label: t('desktop.fm.restore'), action: 'restore', icon: 'undo', handler: () => restoreSelected() });
        }
        items.push({ label: t(deleteActionKey()), action: 'delete', icon: 'trash', shortcut: 'Del', danger: true, handler: () => deleteSelected() });
        if (type === 'directory') {
            items.push(
                { separator: true },
                { label: t('desktop.fm.open_terminal'), action: 'open-terminal', icon: 'terminal', handler: () => openTerminalHere(path) }
            );
        }
        if (type === 'file' && file.web_path) {
            items.push({ label: t('desktop.fm.download'), action: 'download', icon: 'download', handler: () => downloadFile(file) });
        } else if (type === 'file') {
            items.push({ label: t('desktop.fm.download'), action: 'download', icon: 'download', handler: () => downloadFile(file) });
        }
        items.push({ separator: true });
        items.push({ label: t('desktop.fm.properties'), action: 'properties', icon: 'info', handler: () => showProperties(file) });
        showContextMenu(e.clientX, e.clientY, readonlyGuardItems(items));
    }

    function handleEmptyContextMenu(e) {
        e.preventDefault();
        const hasClipboard = hasSharedFileClipboard();
        const items = [];
        if (isTrashFolderPath(fm.currentPath)) {
            items.push(
                { label: t('desktop.context_empty_trash'), action: 'empty-trash', icon: 'trash', danger: true, handler: () => { if (fm.callbacks && typeof fm.callbacks.emptyTrash === 'function') fm.callbacks.emptyTrash(); } },
                { separator: true }
            );
        }
        items.push(
            { label: t('desktop.fm.new_file'), action: 'new-file', icon: 'file-plus', handler: () => createNewFile() },
            { label: t('desktop.fm.new_folder'), action: 'new-folder', icon: 'folder-plus', handler: () => createNewFolder() },
            { separator: true },
            { label: t('desktop.fm.paste'), action: 'paste', icon: 'clipboard', shortcut: 'Ctrl+V', disabled: !hasClipboard, handler: () => pasteClipboard() },
            { separator: true },
            { label: t('desktop.fm.sort_by') + ' >', action: 'sort-submenu', icon: 'sort', handler: () => showSortMenu(e) },
            { label: t('desktop.fm.refresh'), action: 'refresh', icon: 'refresh', shortcut: 'F5', handler: () => refresh() },
            { label: t('desktop.fm.open_terminal'), action: 'open-terminal', icon: 'terminal', handler: () => openTerminalHere(fm.currentPath) },
            { separator: true },
            { label: t('desktop.fm.select_all'), action: 'select-all', icon: 'check-square', shortcut: 'Ctrl+A', handler: () => selectAll() }
        );
        showContextMenu(e.clientX, e.clientY, readonlyGuardItems(items));
    }

    function openFileEntry(file) {
        if (isRemote()) return storageOpen(file);
        if (!file || file.type === 'directory') return;
        if (isImageFile(file.name) || isMediaFile(file.name)) {
            if (fm.callbacks && typeof fm.callbacks.openMedia === 'function') {
                fm.callbacks.openMedia(file);
                return;
            }
        }
        if (fm.callbacks && typeof fm.callbacks.openFile === 'function') {
            fm.callbacks.openFile(file);
        }
    }

    function clearSelection() {
        fm.selectedPaths.clear();
        fm.lastClickedPath = null;
    }

    function addSelection(path) {
        fm.selectedPaths.add(path);
    }

    function toggleSelection(path) {
        if (fm.selectedPaths.has(path)) fm.selectedPaths.delete(path);
        else fm.selectedPaths.add(path);
    }

    function rangeSelection(fromPath, toPath) {
        const files = getDisplayFiles();
        const fromIndex = files.findIndex(f => f.path === fromPath);
        const toIndex = files.findIndex(f => f.path === toPath);
        if (fromIndex < 0 || toIndex < 0) return;
        const start = Math.min(fromIndex, toIndex);
        const end = Math.max(fromIndex, toIndex);
        for (let i = start; i <= end; i++) {
            fm.selectedPaths.add(files[i].path);
        }
    }

    function setExactRangeSelection(fromPath, toPath) {
        const files = getDisplayFiles();
        const fromIndex = files.findIndex(f => f.path === fromPath);
        const toIndex = files.findIndex(f => f.path === toPath);
        if (fromIndex < 0 || toIndex < 0) return;
        fm.selectedPaths.clear();
        const start = Math.min(fromIndex, toIndex);
        const end = Math.max(fromIndex, toIndex);
        for (let i = start; i <= end; i++) {
            fm.selectedPaths.add(files[i].path);
        }
    }

    function getGridColsCount() {
        if (!fm.host) return 1;
        const container = activeFileArea();
        if (!container) return 1;
        const items = container.querySelectorAll('.fm-grid-item');
        if (items.length <= 1) return 1;
        const firstTop = items[0].getBoundingClientRect().top;
        let count = 0;
        for (const item of items) {
            if (Math.abs(item.getBoundingClientRect().top - firstTop) < 5) {
                count++;
            } else {
                break;
            }
        }
        return count || 1;
    }

    function showProgressOverlay(title, total) {
        const overlay = document.createElement('div');
        overlay.className = 'fm-upload-overlay';
        overlay.innerHTML = `
            <div class="fm-upload-panel">
                <div class="fm-upload-title">${esc(title)}</div>
                <div class="fm-upload-bar-bg"><div class="fm-upload-bar-fill" style="width:0%"></div></div>
                <div class="fm-upload-percent">0%</div>
                <div class="fm-upload-file"></div>
            </div>
        `;
        document.body.appendChild(overlay);
        const barFill = overlay.querySelector('.fm-upload-bar-fill');
        const percentEl = overlay.querySelector('.fm-upload-percent');
        const fileEl = overlay.querySelector('.fm-upload-file');
        
        return {
            update(current, fileName) {
                const pct = Math.round((current / total) * 100);
                barFill.style.width = pct + '%';
                percentEl.textContent = pct + '%';
                fileEl.textContent = `${esc(fileName)} (${current}/${total})`;
            },
            close() {
                overlay.remove();
            }
        };
    }

    async function toggleQuickLook() {
        if (fm.quickLookOverlay?.open) {
            fm.quickLookOverlay.close();
            return;
        }
        
        const selected = getSelectedFiles();
        if (selected.length !== 1) return;
        
        const file = selected[0];
        const isImg = isPreviewableImage(file);
        const isMedia = file.type === 'file' && isMediaFile(file.name);
        const isTxt = file.type === 'file' && isTextFile(file.name);

        const overlay = document.createElement('dialog');
        overlay.className = 'fm-modal-overlay fm-quick-look-overlay';
        overlay.setAttribute('aria-label', file.name);
        
        let content = '';
        if (isImg) {
            content = `<img src="${esc(previewURL(file))}" style="max-width: 90vw; max-height: 80vh; object-fit: contain; border-radius: 8px;" />`;
        } else if (isMedia) {
            if (isAudioPreview(file)) {
                content = `<audio src="${esc(previewURL(file))}" controls style="width: min(400px, 90vw)"></audio>`;
            } else {
                content = `<video src="${esc(previewURL(file))}" controls style="max-width: 90vw; max-height: 80vh; border-radius: 8px;"></video>`;
            }
        } else if (isTxt) {
            content = `<div class="fm-quick-look-text" style="width: min(700px, 90vw); height: 60vh; background: var(--vd-surface-strong, #1a1a1a); border: 1px solid var(--vd-border); border-radius: 8px; padding: 16px; overflow: auto; text-align: left; font-family: monospace; white-space: pre-wrap; font-size: 0.85rem; color: var(--vd-text);">${esc(t('desktop.fm.preview_loading'))}</div>`;
        } else {
            content = `
                <div style="display:flex; flex-direction:column; align-items:center; gap:16px;">
                    <div style="font-size: 4rem;">📄</div>
                    <div style="font-size: 1.1rem; font-weight: 600;">${esc(file.name)}</div>
                    <div style="color: var(--vd-muted);">${esc(fmtBytes(file.size))}</div>
                </div>
            `;
        }
        
        overlay.innerHTML = `
            <div style="position: absolute; top: 16px; right: 16px; display: flex; gap: 8px; z-index: 10;">
                <button class="fm-btn" data-close-ql style="padding: 6px 12px; font-size: 0.85rem;">${esc(t('desktop.fm.quick_look_close'))}</button>
            </div>
            <div style="display: flex; justify-content: center; align-items: center; width: 100%; height: 100%;">
                <div class="fm-quick-look-panel" style="padding: 24px; background: rgba(0,0,0,0.85); border-radius: 12px; border: 1px solid rgba(255,255,255,0.1); box-shadow: 0 8px 32px rgba(0,0,0,0.5); display: flex; justify-content: center; align-items: center; flex-direction: column; min-width: 280px; max-width: 95vw;">
                    ${content}
                    <div style="margin-top: 16px; font-size: 0.8rem; color: var(--vd-muted);">${esc(file.path)}</div>
                </div>
            </div>
        `;
        
        const instance = fm;
        const request = new AbortController();
        instance.quickLookOverlay = overlay;
        overlay.addEventListener('click', e => {
            if (!e.target.closest('.fm-quick-look-panel')) overlay.close();
        });
        overlay.addEventListener('close', () => {
            request.abort();
            if (instance.quickLookOverlay === overlay) instance.quickLookOverlay = null;
            overlay.remove();
        }, { once: true });
        instance.storageNavigation?.signal.addEventListener('abort', () => overlay.close(), { signal: request.signal });
        document.body.appendChild(overlay);
        overlay.showModal();

        const el = overlay.querySelector('.fm-quick-look-text');
        if (!el) return;
        try {
            const text = await fetchTextPreview(file, request.signal);
            if (overlay.open && isLiveInstance(instance)) el.textContent = text;
        } catch {
            if (overlay.open && isLiveInstance(instance)) el.textContent = t('desktop.fm.quick_look_error');
        }
    }


    function selectAll() {
        getDisplayFiles().forEach(f => fm.selectedPaths.add(f.path));
        renderAll();
    }

    function canSplitView() {
        const root = fm.host && fm.host.querySelector('.file-manager');
        if (!root) return false;
        const compact = typeof isCompactViewportFM === 'function' && isCompactViewportFM();
        const sidebarWidth = compact ? 0 : (root.querySelector('.fm-sidebar')?.getBoundingClientRect().width || 0);
        const previewWidth = fm.previewOpen ? (fm.previewWidth || 250) : 0;
        return root.clientWidth - sidebarWidth - previewWidth >= 520;
    }

    function syncSplitViewport() {
        if (!fm.host) return;
        const available = canSplitView();
        const availabilityChanged = fm.lastCanSplit !== available;
        fm.lastCanSplit = available;
        const nextSuspended = fm.splitViewEnabled && !available;
        if (fm.splitViewSuspended === nextSuspended) {
            if (availabilityChanged || fm.previewOpen || fm.loadFailed) updateToolbarState();
            if (availabilityChanged) updateWindowMenus();
            return;
        }

        const focused = document.activeElement;
        const focusInside = !!focused && fm.host.contains(focused);
        const focusedPane = focusInside ? focused.closest('.fm-pane[data-pane]') : null;
        if (nextSuspended && focusedPane && focusedPane.dataset.pane !== fm.activePane) {
            switchActivePane(focusedPane.dataset.pane);
        }
        const layoutFocus = document.activeElement;
        const keepFocus = !!layoutFocus && fm.host.contains(layoutFocus);
        const focusTarget = keepFocus ? {
            path: layoutFocus.closest('[data-path]')?.dataset.path || '',
            action: layoutFocus.dataset.action || '',
            retry: layoutFocus.hasAttribute('data-fm-retry'),
            previewClose: layoutFocus.classList?.contains('fm-preview-close') === true,
            search: layoutFocus.classList?.contains('fm-search-input') === true,
            rename: layoutFocus.matches?.('[data-rename-input]') === true,
            tabIndex: layoutFocus.dataset.tabIndex || '',
            tabClose: layoutFocus.classList?.contains('fm-tab-close') === true,
            root: layoutFocus.matches?.('.file-manager') === true
        } : null;

        fm.splitViewSuspended = nextSuspended;
        renderAll();
        if (fm.splitViewEnabled && fm.host) {
            const paneNames = fm.splitViewSuspended ? [fm.activePane] : ['left', 'right'];
            for (const paneName of paneNames) {
                const main = fm.host.querySelector(`.fm-pane[data-pane="${paneName}"] [data-fm-main]`);
                if (main) main.scrollTop = fm[paneName + 'Pane']?.scrollPosition || 0;
            }
        }
        if (!focusTarget || !fm.host) return;
        const root = fm.host.querySelector('.file-manager');
        let target = null;
        if (root.hasAttribute('data-preview-overlay') && (focusTarget.path || focusTarget.search)) {
            target = root.querySelector('.fm-preview-panel .fm-preview-close');
        } else if (focusTarget.retry) {
            target = activeFileArea()?.querySelector('[data-fm-retry]');
        } else if (focusTarget.path) {
            focusFileItem(focusTarget.path, focusTarget.rename);
            return;
        } else if (focusTarget.previewClose) {
            target = root.querySelector('.fm-preview-panel:not([hidden]) .fm-preview-close') || root.querySelector('.fm-toolbar [data-action="toggle-preview"]');
        } else if (focusTarget.search) {
            target = root.querySelector('.fm-search-input');
        } else if (focusTarget.tabIndex) {
            const tabSelector = focusTarget.tabClose ? '.fm-tab-close' : '.fm-tab';
            target = root.querySelector(`${tabSelector}[data-tab-index="${focusTarget.tabIndex}"]`);
        } else if (focusTarget.action) {
            target = [...root.querySelectorAll('[data-action]')].find(element => element.dataset.action === focusTarget.action) || null;
        } else if (focusTarget.root) {
            target = root;
        }
        if (target?.disabled && target.dataset.action === 'toggle-preview') target = activeFileArea()?.querySelector('[data-fm-retry]') || root;
        if (target?.isConnected && !target.disabled && target.getClientRects().length) target.focus({ preventScroll: true });
    }

    function syncPreviewLayout(root) {
        const toggle = root.querySelector('.fm-toolbar [data-action="toggle-preview"]');
        if (!toggle) return;
        // A narrow preview replaces the entire listing, including its retry action.
        const compact = root.clientWidth <= 640;
        const toggleFocused = document.activeElement === toggle;
        toggle.disabled = compact && (fm.loadFailed || fm.loading);
        if (!compact) fm.compactPreviewOpen = null;
        else if (toggle.disabled) fm.compactPreviewOpen = false;
        else fm.compactPreviewOpen ??= fm.selectedPaths.size > 0;
        const open = fm.previewOpen && fm.compactPreviewOpen !== false;
        const panel = root.querySelector('.fm-preview-panel');
        const restore = (toggleFocused && toggle.disabled) || (!open && panel?.contains(document.activeElement));
        if (panel) panel.hidden = !open;
        if (compact && open && root.contains(document.activeElement) && document.activeElement.closest('.fm-content, .fm-sidebar, .fm-split-body')) {
            panel?.querySelector('.fm-preview-close')?.focus({ preventScroll: true });
        }
        root.toggleAttribute('data-preview-overlay', compact && open);
        if (open) root.dataset.previewOpen = 'true';
        else delete root.dataset.previewOpen;
        toggle.classList.toggle('active', open);
        toggle.setAttribute('aria-pressed', String(open));
        if (restore) (activeFileArea()?.querySelector('[data-fm-retry]') || (toggle.disabled ? root : toggle)).focus({ preventScroll: true });
    }

    function updateToolbarState() {
        if (!fm.host) return;
        const backBtn = fm.host.querySelector('[data-action="back"]');
        const fwdBtn = fm.host.querySelector('[data-action="forward"]');
        const sidebarBtn = fm.host.querySelector('[data-action="sidebar-toggle"]');
        const root = fm.host.querySelector('.file-manager');
        if (root) syncPreviewLayout(root);
        const splitBtn = fm.host.querySelector('[data-action="toggle-split"]');
        const history = sharedFileHistorySnapshot();
        const undoBtn = fm.host.querySelector('[data-action="history-undo"]');
        const redoBtn = fm.host.querySelector('[data-action="history-redo"]');
        if (backBtn) backBtn.disabled = !canGoBack();
        if (fwdBtn) fwdBtn.disabled = !canGoForward();
        if (undoBtn) undoBtn.disabled = !history.canUndo;
        if (redoBtn) redoBtn.disabled = !history.canRedo;
        if (splitBtn) splitBtn.disabled = !fm.splitViewEnabled && !canSplitView();
        const deleteBtn = fm.host.querySelector('[data-action="selection-delete"]');
        if (deleteBtn) {
            deleteBtn.title = t(deleteActionKey());
            deleteBtn.setAttribute('aria-label', deleteBtn.title);
        }
        if (sidebarBtn) {
            sidebarBtn.classList.toggle('active', fm.sidebarOpen);
            sidebarBtn.setAttribute('aria-expanded', fm.sidebarOpen ? 'true' : 'false');
        }
    }

    function updateStatusBar() {
        // Status bar is re-rendered with the full markup
    }

    // Clipboard operations
    function sharedFileOps() {
        return window.AuraDesktopFileOps || null;
    }

    function sharedFileHistorySnapshot() {
        const history = window.AuraDesktopFileHistory;
        return history && typeof history.snapshot === 'function' ? history.snapshot() : { canUndo: false, canRedo: false };
    }

    function sharedFileHistoryAction(direction) {
        const history = window.AuraDesktopFileHistory;
        if (history && typeof history[direction] === 'function') history[direction]();
    }

    function sharedFileClipboard() {
        if (window.AuraDesktopFileClipboard?.entries?.length) return window.AuraDesktopFileClipboard;
        const ops = sharedFileOps();
        if (ops && typeof ops.getClipboard === 'function') return ops.getClipboard();
        return fm.clipboard && fm.clipboard.paths && fm.clipboard.paths.length ? fm.clipboard : null;
    }

    function hasSharedFileClipboard() {
        if (window.AuraDesktopFileClipboard?.entries?.length) return true;
        const ops = sharedFileOps();
        if (ops && typeof ops.hasClipboard === 'function') return ops.hasClipboard();
        return !!sharedFileClipboard();
    }

    function setSharedFileClipboard(mode, paths) {
        if (isRemote()) {
            fm.clipboard = window.AuraDesktopFileClipboard = { mode, entries: paths.map(path => storageLocation(path)) };
            return;
        }
        const cleanPaths = Array.from(new Set((paths || []).filter(Boolean)));
        fm.clipboard = cleanPaths.length ? { mode, paths: cleanPaths } : null;
        window.AuraDesktopFileClipboard = fm.clipboard;
        const ops = sharedFileOps();
        if (ops && typeof ops.setClipboard === 'function') ops.setClipboard(mode, cleanPaths);
    }

    function cutSelection() {
        if (isReadonly()) return;
        if (!fm.selectedPaths.size) return;
        setSharedFileClipboard('cut', Array.from(fm.selectedPaths));
        renderAll();
    }

    function copySelection() {
        if (!fm.selectedPaths.size) return;
        setSharedFileClipboard('copy', Array.from(fm.selectedPaths));
        renderAll();
    }

    async function pasteClipboard(destBase) {
        if (isRemote() || window.AuraDesktopFileClipboard?.entries?.length) return storagePaste(destBase);
        const instance = fm;
        if (isReadonly()) return;
        const targetBase = destBase == null ? instance.currentPath : destBase;
        if (!isLiveInstance(instance)) return;

        const ops = sharedFileOps();
        if (ops && typeof ops.paste === 'function') {
            await ops.paste(targetBase, {
                shouldContinue: () => !unavailableLocalDestination(instance, targetBase),
                refreshActiveFileManager: false
            });
            if (!isLiveInstance(instance)) return;
            withInstance(instance, () => {
                instance.clipboard = sharedFileClipboard();
                refresh();
            });
            return;
        }
        const clipboard = sharedFileClipboard();
        if (!clipboard || !clipboard.paths.length) return;
        const localClipboard = instance.clipboard;
        const sourcePaths = clipboard.paths.slice();
        const mode = clipboard.mode;
        const files = instance.files.slice();
        const destination = targetBase;

        let progress = null;
        if (sourcePaths.length > 1) {
            const title = mode === 'copy'
                ? t('desktop.fm.copying')
                : t('desktop.fm.moving');
            progress = showProgressOverlay(title, sourcePaths.length);
        }

        let count = 0;
        const undoReceipts = [];
        let changed = false;
        try {
            for (const srcPath of sourcePaths) {
                if (unavailableLocalDestination(instance, destination)) return;
                count++;
                const name = baseName(srcPath);
                let destPath = joinPath(destination, name);
                const exists = files.some(f => f.name === name);
                if (exists && mode === 'copy') {
                    const newName = name + ' (' + t('desktop.fm.copy_of') + ')';
                    destPath = joinPath(destination, newName);
                }

                if (progress) progress.update(count, name);

                try {
                    if (mode === 'copy') {
                        await api('/api/desktop/copy', {
                            method: 'POST',
                            body: JSON.stringify({ source_path: srcPath, dest_path: destPath })
                        });
                        changed = true;
                    } else {
                        const moved = await api('/api/desktop/file', {
                            method: 'PATCH',
                            body: JSON.stringify({ old_path: srcPath, new_path: destPath })
                        });
                        changed = true;
                        undoReceipts.push(moved);
                    }
                } catch (err) {
                    if (!isLiveInstance(instance)) return;
                    withInstance(instance, () => showNotification({ type: 'error', message: (err.message || String(err)) }));
                }
            }

            if (!isLiveInstance(instance)) return;
            withInstance(instance, () => {
                if (mode === 'cut' && instance.clipboard === localClipboard) instance.clipboard = null;
            });
        } finally {
            if (progress) progress.close();
            if (undoReceipts.length) window.AuraDesktopFileHistory?.record(undoReceipts, t('desktop.file_history_move'));
            if (changed) {
                if (isLiveInstance(instance)) withInstance(instance, () => refresh());
                else if (typeof instance.callbacks?.refreshDesktop === 'function') await instance.callbacks.refreshDesktop();
            }
        }
    }

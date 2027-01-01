    function isEditableTarget(target) { return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], .ql-editor, .xterm-helper-textarea')); }
    function isNativeContextMenuTarget(target) { return isEditableTarget(target); }
    function shouldAllowBrowserContextMenu(event) { const target = event && event.target; if (isNativeContextMenuTarget(target)) return true; const selection = window.getSelection && window.getSelection(); if (!selection || selection.isCollapsed || !String(selection).trim()) return false; if (!target || !target.closest) return false; return !!target.closest('.vd-window-content, .vd-modal, .vd-qc-modal, .vd-context-native-text'); }
    function suppressBrowserContextMenu(event) { if (!event || event.defaultPrevented || shouldAllowBrowserContextMenu(event)) return false; event.preventDefault(); event.stopPropagation(); closeContextMenu(); return true; }

    function wireContextMenuBoundary(root, options) {
        if (!root || root.dataset.contextSuppressed === 'true') return;
        root.dataset.contextSuppressed = 'true';
        root.addEventListener('contextmenu', event => {
            if (event.defaultPrevented) return;
            if (options && typeof options.onContextMenu === 'function' && options.onContextMenu(event) === true) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            suppressBrowserContextMenu(event);
        });
    }

    function wireWindowContextMenu(win, id) {
        win.addEventListener('contextmenu', event => {
            if (event.defaultPrevented) return;
            if (event.target.closest('.vd-window-titlebar')) {
                showWindowContextMenu(event, id);
                return;
            }
            suppressBrowserContextMenu(event);
        });
    }

    function normalizeContextMenuItems(items) {
        return (Array.isArray(items) ? items : []).map(item => {
            if (!item || item.hidden) return null;
            if (item.type === 'separator' || item.separator) return { separator: true };
            return Object.assign({}, item, {
                label: item.label || (item.labelKey ? t(item.labelKey) : ''),
                disabled: typeof item.disabled === 'function' ? !!item.disabled() : !!item.disabled
            });
        }).filter(Boolean);
    }

    function contextMenuUsableBottom() {
        const taskbar = document.querySelector('.vd-taskbar');
        if (isCompactViewport() && taskbar) {
            const rect = taskbar.getBoundingClientRect();
            if (rect.top > 0) return Math.max(8, Math.floor(rect.top - 8));
        }
        return window.innerHeight - 8;
    }

    function contextMenuShortcutMarkup(shortcut) {
        return shortcut ? `<kbd class="vd-context-shortcut">${esc(shortcut)}</kbd>` : '';
    }

    function formatDesktopDate(value) {
        if (!value) return '\u2014';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);
        return date.toLocaleString();
    }

    function desktopFileExtension(name) {
        const parts = String(name || '').split('.');
        return parts.length > 1 ? parts.pop().toLowerCase() : '';
    }

    function desktopIsImageFile(name) {
        return ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'ico', 'tiff', 'tif', 'avif'].includes(desktopFileExtension(name));
    }

    function desktopIsMediaFile(name) {
        return ['mp4', 'mkv', 'avi', 'mov', 'webm', 'mp3', 'wav', 'flac', 'ogg', 'm4a', 'opus'].includes(desktopFileExtension(name));
    }

    function desktopIconFileEntry(btn) {
        const label = btn.querySelector('.vd-icon-label');
        return {
            name: label ? label.textContent : pathBaseName(btn.dataset.path),
            path: btn.dataset.path || '',
            type: btn.dataset.kind === 'directory' ? 'directory' : 'file',
            web_path: btn.dataset.webPath || '',
            media_kind: btn.dataset.mediaKind || '',
            mime_type: btn.dataset.mimeType || ''
        };
    }

    async function enrichDesktopFileEntry(entry) {
        if (!entry || !entry.path) return entry || {};
        try {
            const parent = pathDir(entry.path);
            const body = await api('/api/desktop/files?path=' + encodeURIComponent(parent || ''));
            const match = (Array.isArray(body.files) ? body.files : []).find(file => file.path === entry.path);
            if (match) return Object.assign({}, entry, match);
        } catch (_) {}
        return entry;
    }

    function desktopAssociationCandidates(entry) {
        const associations = window.AuraDesktopFileAssociations;
        const candidates = associations.resolveCandidates(entry, {
            isViewerFile, isWriterFile, isSheetsFile, allApps,
            isImageFile: desktopIsImageFile, isMediaFile: desktopIsMediaFile, isArchiveFile: desktopIsArchiveFile
        });
        return associations.availableCandidates(candidates, allApps()).map(app => Object.assign({}, app, {
            label: app.label || t(app.labelKey)
        }));
    }

    function buildDesktopOpenWithSubmenu(entry) {
        if (!entry || entry.type !== 'file') return [];
        const apps = desktopAssociationCandidates(entry);
        const ext = window.AuraDesktopFileAssociations.extensionForName(entry.name || entry.path);
        const openItems = apps.map(app => ({
            label: app.label,
            action: () => {
                recordRecentFile(entry.path, app.appId);
                openApp(app.appId, { path: entry.path });
            }
        }));
        const defaultItems = apps.map(app => ({
            label: t('desktop.set_default_app_for', { app: app.label }),
            disabled: desktopReadonly() || !ext,
            action: async () => {
                try {
                    await setDefaultAppForExtension(ext, app.appId);
                    showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.default_app_saved') });
                } catch (err) {
                    showDesktopNotification({ title: t('desktop.notification'), message: err.message });
                }
            }
        }));
        return openItems.concat([{ separator: true }]).concat(defaultItems);
    }

    async function copyDesktopPathToClipboard(paths) {
        const text = Array.isArray(paths) ? paths.filter(Boolean).join('\n') : String(paths || '');
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.fm.path_copied') });
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
        }
    }

    async function duplicateDesktopPaths(paths) {
        if (desktopReadonly()) return;
        const cleanPaths = Array.from(new Set((paths || []).filter(Boolean)));
        for (const filePath of cleanPaths) {
            const name = pathBaseName(filePath);
            const parent = pathDir(filePath);
            const extIdx = name.lastIndexOf('.');
            let base;
            let ext;
            if (extIdx > 0) {
                base = name.slice(0, extIdx);
                ext = name.slice(extIdx);
            } else {
                base = name;
                ext = '';
            }
            const copySuffix = ' - ' + t('desktop.fm.copy');
            let newName = base + copySuffix + ext;
            let destPath = workspaceJoinPath(parent, newName);
            let index = 2;
            while (true) {
                try {
                    const body = await api('/api/desktop/files?path=' + encodeURIComponent(parent || ''));
                    const exists = (Array.isArray(body.files) ? body.files : []).some(file => file.path === destPath);
                    if (!exists) break;
                    newName = base + copySuffix + ` (${index})` + ext;
                    destPath = workspaceJoinPath(parent, newName);
                    index += 1;
                } catch (_) {
                    break;
                }
            }
            try {
                await api('/api/desktop/copy', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ source_path: filePath, dest_path: destPath })
                });
            } catch (err) {
                showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
            }
        }
        await refreshDesktopAfterFileChange();
    }

    async function compressDesktopPathsToZip(paths) {
        if (desktopReadonly()) return;
        const cleanPaths = Array.from(new Set((paths || []).filter(Boolean)));
        if (!cleanPaths.length) return;
        let defaultName = 'archive.zip';
        if (cleanPaths.length === 1) {
            const base = pathBaseName(cleanPaths[0]);
            defaultName = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) + '.zip' : base + '.zip';
        }
        const zipName = await promptDialog(t('desktop.fm.compress_zip'), defaultName);
        if (!zipName) return;
        const destPath = workspaceJoinPath(pathDir(cleanPaths[0]), zipName);
        try {
            await api('/api/desktop/archive', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths: cleanPaths, dest: destPath })
            });
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.saved') });
            await refreshDesktopAfterFileChange();
        } catch (err) {
            if (err?.name === 'AbortError') return;
            showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
        }
    }

    async function extractDesktopZip(entry, extractHere) {
        if (desktopReadonly() || !entry || !entry.path) return;
        let dest = pathDir(entry.path) || 'Desktop';
        if (!extractHere) {
            const choice = await openDesktopFileDialog({ title: t('desktop.fm.extract_zip_to'), mode: 'select-folder', initialPath: dest, app: 'files' });
            if (!choice || choice.canceled || typeof choice.path !== 'string') return;
            dest = choice.path || '.';
        }
        try {
            await api('/api/desktop/extract', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: entry.path, dest })
            });
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.saved') });
            await refreshDesktopAfterFileChange();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
        }
    }

    async function createDesktopSymlink(entry) {
        if (desktopReadonly() || !entry || !entry.path) return;
        const defaultName = (entry.name || pathBaseName(entry.path)) + '_symlink';
        const linkName = await promptDialog(t('desktop.fm.create_symlink_prompt'), defaultName);
        if (!linkName) return;
        const linkPath = workspaceJoinPath(pathDir(entry.path), linkName);
        try {
            await api('/api/desktop/symlink', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ target_path: entry.path, link_path: linkPath })
            });
            showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.fm.symlink_created') });
            await refreshDesktopAfterFileChange();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
        }
    }

    function desktopWallpaperMenuItems() {
        const current = (typeof wallpaperForActiveSpace === 'function' ? wallpaperForActiveSpace() : settingValue('appearance.wallpaper')) || 'groupshoot';
        const options = [
            ['groupshoot', 'desktop.settings_wallpaper_groupshoot'],
            ['aurora', 'desktop.settings_wallpaper_aurora'],
            ['midnight', 'desktop.settings_wallpaper_midnight'],
            ['slate', 'desktop.settings_wallpaper_slate'],
            ['ember', 'desktop.settings_wallpaper_ember'],
            ['forest', 'desktop.settings_wallpaper_forest'],
            ['alpine_dawn', 'desktop.settings_wallpaper_alpine_dawn'],
            ['city_rain', 'desktop.settings_wallpaper_city_rain'],
            ['ocean_cliff', 'desktop.settings_wallpaper_ocean_cliff'],
            ['aurora_glass', 'desktop.settings_wallpaper_aurora_glass'],
            ['nebula_flow', 'desktop.settings_wallpaper_nebula_flow'],
            ['paper_waves', 'desktop.settings_wallpaper_paper_waves'],
            ['crazy', 'desktop.settings_wallpaper_crazy'], ['electronic_dreams', 'desktop.settings_wallpaper_electronic_dreams'], ['windows_xp', 'desktop.settings_wallpaper_windows_xp'], ['green_slime', 'desktop.settings_wallpaper_green_slime'], ['voxel_world', 'desktop.settings_wallpaper_voxel_world'],
            ['orbit', 'desktop.settings_wallpaper_orbit'], ['dimension', 'desktop.settings_wallpaper_dimension'], ['giger', 'desktop.settings_wallpaper_giger'], ['minimal', 'desktop.settings_wallpaper_minimal']
        ];
        const animated = [
            ['silk_flow', 'desktop.settings_wallpaper_silk_flow'],
            ['firefly_dusk', 'desktop.settings_wallpaper_firefly_dusk'],
            ['neon_overdrive', 'desktop.settings_wallpaper_neon_overdrive'],
            ['fractal_trip', 'desktop.settings_wallpaper_fractal_trip']
        ];
        const item = ([value, labelKey]) => {
            const selected = current === value;
            return {
                label: t(labelKey),
                icon: selected ? 'check-square' : 'square',
                fallback: selected ? '\u2713' : '\u2610',
                action: () => saveDesktopWallpaper(value)
            };
        };
        return options.map(item).concat([{ separator: true }], animated.map(item), [{ separator: true }, { label: t('desktop.wallpaper_choose'), disabled: desktopReadonly(), action: chooseDesktopWallpaper }]);
    }

    async function saveDesktopWallpaper(value) {
        try {
            const wallpaper = normalizeWallpaperId(value);
            const reloadCustom = wallpaperForActiveSpace() === wallpaper;
            if (spacesEnabled()) {
                const map = Object.assign({}, parseWallpaperBySpace());
                map[normalizeSpaceId(state.activeSpaceId)] = wallpaper;
                await saveDesktopPreference('appearance.wallpaper_by_space', JSON.stringify(map));
            } else {
                await saveDesktopPreference('appearance.wallpaper', wallpaper);
            }
            if (reloadCustom && window.AuraDesktopCustomWallpaper?.isCustom(wallpaper)) {
                desktopCustomWallpaperKey = '';
                syncDesktopCustomWallpaper();
            }
            return true;
        } catch (err) {
            const code = err.body?.code || '';
            const message = code.startsWith('wallpaper_') ? t(code === 'wallpaper_not_found' ? 'desktop.wallpaper_missing' : 'desktop.wallpaper_invalid',
                { path: window.AuraDesktopCustomWallpaper?.path(value) || '' }) : err.message || String(err);
            showDesktopNotification({ title: t('desktop.notification'), message });
            return false;
        }
    }

    function sortDesktopIconsByName() {
        const icons = $('vd-icons');
        if (!icons) return;
        const buttons = [...icons.querySelectorAll('.vd-icon[data-id]')];
        buttons.sort((a, b) => {
            const labelA = (a.querySelector('.vd-icon-label') && a.querySelector('.vd-icon-label').textContent || '').toLowerCase();
            const labelB = (b.querySelector('.vd-icon-label') && b.querySelector('.vd-icon-label').textContent || '').toLowerCase();
            return labelA.localeCompare(labelB);
        });
        buttons.forEach(btn => icons.appendChild(btn));
        arrangeDesktopIconsToGrid();
    }

    function contextMenuReadonlyGuard(items) {
        if (!desktopReadonly()) return items;
        const blocked = new Set(['cut', 'paste', 'rename', 'delete', 'duplicate', 'compress', 'extract', 'symlink', 'new-file', 'new-folder', 'empty-trash', 'remove-shortcut', 'delete-app', 'undo', 'redo']);
        return (items || []).map(item => {
            if (!item || item.separator) return item;
            if (!blocked.has(item.id)) return item;
            return Object.assign({}, item, { disabled: true, action: () => {} });
        });
    }

    async function showProperties(title, pathOrEntry) {
        closeContextMenu();
        let entry = typeof pathOrEntry === 'object' && pathOrEntry ? Object.assign({}, pathOrEntry) : {
            name: title || pathBaseName(pathOrEntry),
            path: String(pathOrEntry || ''),
            type: 'file'
        };
        if (!entry.name && title) entry.name = title;
        entry = await enrichDesktopFileEntry(entry);
        const isDir = entry.type === 'directory';
        let itemCount = '';
        if (isDir && entry.path) {
            try {
                const result = await api('/api/desktop/files?path=' + encodeURIComponent(entry.path));
                const count = Array.isArray(result.files) ? result.files.length : 0;
                itemCount = `<div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_items'))}</span><span class="vd-prop-value">${esc(String(count))}</span></div>`;
            } catch (_) {}
        }
        const mimeRow = entry.mime_type ? `<div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_mime'))}</span><span class="vd-prop-value">${esc(entry.mime_type)}</span></div>` : '';
        const modeRow = entry.mode ? `<div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_permissions'))}</span><span class="vd-prop-value">${esc(entry.mode)}</span></div>` : '';
        const createdRow = entry.created ? `<div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_created'))}</span><span class="vd-prop-value">${esc(formatDesktopDate(entry.created))}</span></div>` : '';
        const overlay = document.createElement('div');
        overlay.className = 'vd-modal-backdrop vd-properties-backdrop';
        const typeLabel = isDir ? t('desktop.fm.prop_folder') : t('desktop.fm.prop_file');
        overlay.innerHTML = `<div class="vd-modal vd-properties-modal" role="dialog" aria-modal="true">
            <div class="vd-modal-title">${esc(t('desktop.fm.properties_title'))}</div>
            <div class="vd-prop-body">
                <div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_name'))}</span><span class="vd-prop-value">${esc(entry.name || pathBaseName(entry.path))}</span></div>
                <div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_type'))}</span><span class="vd-prop-value">${esc(typeLabel)}</span></div>
                <div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_size'))}</span><span class="vd-prop-value">${esc(isDir ? '\u2014' : fmtBytes(entry.size))}</span></div>
                <div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_location'))}</span><span class="vd-prop-value">${esc(pathDir(entry.path) || '/')}</span></div>
                ${mimeRow}
                ${modeRow}
                <div class="vd-prop-row"><span class="vd-prop-label">${esc(t('desktop.fm.prop_modified'))}</span><span class="vd-prop-value">${esc(formatDesktopDate(entry.modified))}</span></div>
                ${createdRow}
                ${itemCount}
            </div>
            <div class="vd-modal-actions">
                <button type="button" class="vd-button vd-button-primary" data-close>${esc(t('desktop.ok'))}</button>
            </div>
        </div>`;
        document.body.appendChild(overlay);
        const close = () => overlay.remove();
        overlay.querySelector('[data-close]').addEventListener('click', close);
        overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    }

    function showContextMenu(x, y, items, options) {
        const focusing = options?.focusMenu !== false;
        const opener = focusing && options?.opener?.isConnected ? options.opener : null;
        const focused = opener || document.activeElement;
        const trigger = focused && focused !== document.body && typeof focused.focus === 'function'
            && !(state.contextMenu && state.contextMenu.contains(focused)) ? focused : null;
        closeContextMenu(true);
        items = normalizeContextMenuItems(items);
        if (!items.length) return;
        const actions = new Map();
        const renderItems = (menuItems, path) => (menuItems || []).map((item, index) => {
            if (item.separator) return '<div class="vd-context-separator" role="separator"></div>';
            const actionKey = path.concat(String(item.id || index)).join('/');
            const icon = `<span class="vd-context-icon">${iconMarkup(item.icon || 'tools', item.fallback || item.icon || '', 'vd-context-papirus-icon', 16)}</span>`;
            const label = `<span class="vd-context-label">${esc(item.label)}</span>`;
            const shortcut = contextMenuShortcutMarkup(item.shortcutHint || item.shortcut || '');
            // disabledHint says why a disabled item is off; it is drawn as the item's tooltip.
            const disabled = item.disabled ? 'disabled' + (item.disabledHint ? ` title="${esc(item.disabledHint)}"` : '') : '';
            const itemClass = item.danger === true ? 'vd-context-item vd-context-item-danger' : 'vd-context-item';
            const submenuItems = normalizeContextMenuItems(item.items || item.children || []);
            if (submenuItems.length) {
                return `<div class="vd-context-submenu" role="none">
                    <button type="button" class="${itemClass}" role="menuitem" ${disabled}>${icon}${label}${shortcut}<span class="vd-context-arrow">${iconMarkup('chevron-right', '', '', 12, 'action')}</span></button>
                    <div class="vd-context-submenu-popover" role="menu">${renderItems(submenuItems, path.concat(String(item.id || index)))}</div>
                </div>`;
            }
            actions.set(actionKey, item);
            return `<button type="button" class="${itemClass}" role="menuitem" data-context-action="${esc(actionKey)}" ${disabled}>${icon}${label}${shortcut}</button>`;
        }).join('');
        const menu = document.createElement('div');
        menu.className = 'vd-context-menu vd-scroll';
        menu.setAttribute('role', 'menu');
        menu.innerHTML = renderItems(items, []);
        positionDesktopSubmenus(menu);
        menu.querySelectorAll('.vd-context-item').forEach((btn, idx) => btn.style.setProperty('--context-item-index', String(idx)));
        document.body.appendChild(menu);
        const usableBottom = contextMenuUsableBottom();
        const maxMenuHeight = Math.max(160, usableBottom - 8);
        menu.style.maxHeight = maxMenuHeight + 'px';
        menu.style.overflowY = menu.scrollHeight > maxMenuHeight ? 'auto' : '';
        const rect = menu.getBoundingClientRect();
        menu.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
        menu.style.top = Math.max(8, Math.min(y, usableBottom - rect.height)) + 'px';
        animateThen(menu, 'vd-context-menu-opening', themeMotionMs('menuOpen'));
        desktopSound('menu.open');
        // Keyboard use: the first enabled entry takes the focus, arrows/Home/End come from closeContextMenuOnEscape,
        // Tab cycles inside the open menu, and Escape or choosing an entry returns the focus to the opener.
        const entries = () => [...menu.querySelectorAll('.vd-context-item:not(:disabled)')].filter(el => el.offsetParent !== null);
        menu.querySelectorAll('[data-context-action]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = actions.get(btn.dataset.contextAction);
                closeContextMenu(); // returns the focus to the opener
                if (item && item.action) item.action();
            });
        });
        if (focusing) {
            const first = entries()[0];
            if (first) first.focus({ preventScroll: true });
            else { menu.tabIndex = -1; menu.focus({ preventScroll: true }); }
        }
        const onMenuKeydown = event => {
            if (!state.contextMenu || state.contextMenu !== menu) return;
            state.contextMenuPointerOutside = false; // a key press is not a pointer dismissal
            if (event.key === 'Tab') {
                const items = entries();
                event.preventDefault();
                if (!items.length) { menu.focus({ preventScroll: true }); return; }
                const current = items.indexOf(document.activeElement);
                const step = event.shiftKey ? -1 : 1;
                const next = current < 0 ? (event.shiftKey ? items.length - 1 : 0) : (current + step + items.length) % items.length;
                items[next].focus({ preventScroll: true });
                return;
            }
            if (event.key === 'Escape') {
                // Consume Escape before the shell's document handler closes the menu itself; closeContextMenu
                // returns the focus to the opener.
                event.preventDefault();
                if (typeof closeContextMenuOnEscape === 'function') closeContextMenuOnEscape(event);
                else closeContextMenu();
                return;
            }
            if (typeof closeContextMenuOnEscape === 'function') closeContextMenuOnEscape(event);
        };
        const onMenuPointerDown = event => {
            if (!state.contextMenu || state.contextMenu !== menu) return;
            state.contextMenuPointerOutside = !menu.contains(event.target);
        };
        state.contextMenu = menu;
        reportShellMenus();
        state.contextMenuTrigger = focusing ? trigger : null;
        state.contextMenuPointerOutside = false;
        if (opener) {
            state.contextMenuOpener = opener;
            opener.setAttribute('aria-expanded', 'true');
        }
        if (focusing) {
            // The keyboard must keep working when the focus leaves the menu (a click on a separator or a disabled
            // entry moves it to the body), so the handler listens on the document in the capture phase, before the
            // shell's own document handler. The guard keeps it to this menu; closeContextMenu removes both listeners.
            state.contextMenuKeydown = onMenuKeydown;
            state.contextMenuPointerDown = onMenuPointerDown;
            document.addEventListener('keydown', onMenuKeydown, true);
            document.addEventListener('pointerdown', onMenuPointerDown, true);
        } else {
            // SDK menus keep the keyboard in the frame: no document listener, no focus trigger, no focus return.
            state.contextMenuKeydown = null;
            state.contextMenuPointerDown = null;
            menu.addEventListener('keydown', onMenuKeydown);
        }
    }

    function showDesktopContextMenu(event) {
        if (event.target.closest('.vd-icon, .vd-widget, .vd-window, .vd-start-menu')) return;
        event.preventDefault();
        selectDesktopIcon(null);
        const history = window.AuraDesktopFileHistory;
        const historyState = history?.snapshot();
        const items = contextMenuReadonlyGuard([
            { id: 'new-sticky-note', label: t('desktop.sticky_add'), icon: 'notes', fallback: '+', disabled: desktopReadonly(), action: () => editStickyNote(null, event.clientX, event.clientY) },
            { id: 'new-file', label: t('desktop.context_new_file'), icon: 'file-plus', fallback: '+', action: () => createFileInPath('Desktop') },
            { id: 'new-folder', label: t('desktop.context_new_folder'), icon: 'folder-plus', fallback: '+', action: () => createFolderInPath('Desktop') },
            { label: t('desktop.fm.paste'), icon: 'clipboard', fallback: 'V', shortcut: 'Ctrl+V', id: 'paste', disabled: !hasDesktopFileClipboard(), action: () => pasteDesktopFileClipboard('Desktop', { clientX: event.clientX, clientY: event.clientY }) },
            { id: 'undo', label: t('desktop.menu_undo'), icon: 'undo', fallback: '↶', shortcut: 'Ctrl+Z', disabled: !historyState?.canUndo, action: () => history?.undo() },
            { id: 'redo', label: t('desktop.menu_redo'), icon: 'redo', fallback: '↷', shortcut: 'Ctrl+Shift+Z', disabled: !historyState?.canRedo, action: () => history?.redo() },
            { separator: true },
            { label: t('desktop.context_settings'), icon: 'settings', fallback: 'S', action: () => openApp('settings', { category: 'appearance' }) },
            { label: t('desktop.settings_wallpaper'), icon: 'image', fallback: 'W', items: desktopWallpaperMenuItems() },
            { separator: true },
            { label: t('desktop.fm.select_all'), icon: 'check-square', fallback: 'A', shortcut: 'Ctrl+A', action: () => selectAllDesktopIcons() },
            { label: t('desktop.context_sort_by_name'), icon: 'sort', fallback: 'N', action: () => sortDesktopIconsByName() },
            { separator: true },
            { label: t('desktop.widget_manager'), icon: 'widgets', fallback: 'W', action: () => showWidgetManager() },
            { label: t('desktop.app_manager'), icon: 'apps', fallback: 'A', action: () => showAppManager() },
            { separator: true },
            { label: t('desktop.context_refresh'), icon: 'refresh', fallback: 'R', action: () => loadBootstrap() },
            { label: t('desktop.context_icon_grid'), icon: desktopIconGridEnabled() ? 'check-square' : 'square', fallback: desktopIconGridEnabled() ? '\u2713' : '\u2610', action: toggleDesktopIconGrid },
            { label: t('desktop.context_sort_icons'), icon: 'sort', fallback: 'S', action: autoArrangeIcons }
        ]);
        showContextMenu(event.clientX, event.clientY, items);
    }

    function showIconContextMenu(event, btn) {
        event.preventDefault();
        const commandIcons = selectedDesktopCommandIcons(btn);
        if (!btn.classList.contains('selected')) selectDesktopIcon(btn);
        const path = btn.dataset.path || '';
        const appId = btn.dataset.appId || '';
        const kind = btn.dataset.kind || '';
        const isDesktopEntry = btn.dataset.desktopEntry === 'true';
        const batchPaths = desktopBatchPaths(btn);
        const fileEntry = desktopIconFileEntry(btn);
        const openWithItems = kind === 'file' ? buildDesktopOpenWithSubmenu(fileEntry) : [];
        const items = [
            { label: t('desktop.context_open'), icon: 'folder-open', fallback: 'O', action: () => activateDesktopItems(commandIcons) }
        ];
        if (openWithItems.length) {
            items.push({ label: t('desktop.fm.open_with'), icon: 'apps', fallback: 'W', items: openWithItems });
        }
        if (isTrashIcon(btn)) {
            items.push(
                { id: 'empty-trash', label: t('desktop.context_empty_trash'), icon: 'trash', fallback: 'X', danger: true, action: () => emptyTrash() },
                { separator: true },
                { label: t('desktop.context_properties'), icon: 'info', fallback: 'i', action: () => showProperties(fileEntry.name, fileEntry) }
            );
            showContextMenu(event.clientX, event.clientY, contextMenuReadonlyGuard(items));
            return;
        }
        if (isDesktopEntry || kind === 'file' || kind === 'directory') {
            if (kind === 'file') {
                items.push({ separator: true }, { label: t('desktop.fm.add_to_chat'), icon: 'chat', fallback: 'A', action: () => desktopBatchFileEntries(btn).forEach(addFileContextToChat) }, { label: t('desktop.fm.ask_agent'), icon: 'agent', fallback: 'Q', action: () => desktopBatchFileEntries(btn).forEach(askAgentAboutFile) });
            }
            items.push(
                { separator: true },
                { id: 'cut', label: t('desktop.fm.cut'), icon: 'scissors', fallback: 'X', shortcut: 'Ctrl+X', action: () => setDesktopFileClipboard('cut', batchPaths) },
                { id: 'copy', label: t('desktop.fm.copy'), icon: 'copy', fallback: 'C', shortcut: 'Ctrl+C', action: () => setDesktopFileClipboard('copy', batchPaths) },
                { id: 'paste', label: t('desktop.fm.paste'), icon: 'clipboard', fallback: 'V', shortcut: 'Ctrl+V', disabled: kind !== 'directory' || !hasDesktopFileClipboard(), action: () => pasteDesktopFileClipboard(path) },
                { label: t('desktop.fm.copy_path'), icon: 'text', fallback: 'P', shortcut: 'Ctrl+Shift+C', action: () => copyDesktopPathToClipboard(batchPaths.length ? batchPaths : [path]) },
                { id: 'duplicate', label: t('desktop.fm.duplicate'), icon: 'copy', fallback: 'D', shortcut: 'Ctrl+D', disabled: !batchPaths.length, action: () => duplicateDesktopPaths(batchPaths) }
            );
            if (batchPaths.length === 1 || (batchPaths.length === 0 && path)) {
                const zipPaths = batchPaths.length ? batchPaths : [path];
                items.push({ id: 'compress', label: t('desktop.fm.compress_zip'), icon: 'archive', fallback: 'Z', action: () => compressDesktopPathsToZip(zipPaths) });
                if (kind === 'file' && desktopIsArchiveFile(fileEntry.name || path)) {
                    items.push(
                        { id: 'extract', label: t('desktop.fm.extract_zip'), icon: 'archive', action: () => extractDesktopZip(fileEntry, true) },
                        { label: t('desktop.fm.extract_zip_to'), icon: 'archive', action: () => extractDesktopZip(fileEntry, false) }
                    );
                }
                if (kind === 'file') {
                    items.push({ id: 'symlink', label: t('desktop.fm.create_symlink'), icon: 'link', action: () => createDesktopSymlink(fileEntry) });
                }
            }
            items.push(
                { separator: true },
                { id: 'rename', label: t('desktop.context_rename'), icon: 'edit', fallback: 'E', shortcut: 'F2', action: () => renamePath(path) },
                { id: 'delete', label: t('desktop.context_delete'), icon: 'trash', fallback: 'X', shortcut: 'Del', danger: true, action: () => deleteDesktopPaths(batchPaths.length ? batchPaths : [path]) }
            );
            if (btn.dataset.webPath) {
                items.push({ label: t('desktop.media_download'), icon: 'download', fallback: 'D', action: () => downloadMediaPath(btn.dataset.webPath, btn.querySelector('.vd-icon-label').textContent) });
            } else if (kind === 'file') {
                items.push({ label: t('desktop.media_download'), icon: 'download', fallback: 'D', action: () => downloadDesktopPath(path, btn.querySelector('.vd-icon-label').textContent) });
            }
        } else {
            items.push({ id: 'remove-shortcut', label: t('desktop.context_remove_from_desktop'), icon: 'x', fallback: 'X', action: () => removeDesktopShortcuts(desktopBatchShortcutIds(btn)) });
        }
        if (appId) {
            const appIsBuiltin = isBuiltinApp(appId);
            items.push({ label: t('desktop.look_change_icon'), icon: 'image', action: () => openAppIconPicker(appId) });
            items.push({ id: 'delete-app', label: t('desktop.context_delete_app'), icon: 'trash', fallback: 'X', disabled: appIsBuiltin, danger: true, action: () => deleteDesktopApps(desktopBatchAppIds(btn)) });
        }
        if (kind !== 'dashboard') {
            items.push(
                { separator: true },
                { label: t('desktop.context_properties'), icon: 'info', fallback: 'i', action: () => showProperties(fileEntry.name, fileEntry) }
            );
        }
        showContextMenu(event.clientX, event.clientY, contextMenuReadonlyGuard(items));
    }

    function showStartAppContextMenu(event, appId) {
        event.preventDefault();
        if (!appId) return;
        const overviewOpener = event.target?.closest('button') || document.activeElement;
        const app = appById(appId);
        const pinned = isAppDockPinned(appId);
        const hasWindows = windowOverviewWindows({ appId, scope: 'all' }).length > 0;
        const items = [
            { label: t('desktop.context_open'), icon: 'folder-open', fallback: 'O', action: () => openApp(appId) },
            { label: t('desktop.context_new_window'), icon: 'monitor', fallback: 'N', action: () => openApp(appId, { forceNew: true }) },
            { id: 'app-windows', label: t('desktop.window_app_list'), icon: 'grid', fallback: 'W', disabled: !hasWindows,
                action: () => openDesktopWindowOverview({ mode: 'app-group', appId, opener: overviewOpener }) },
            { label: t('desktop.context_add_to_desktop'), icon: 'desktop', fallback: 'D', action: () => addDesktopShortcut(appId) },
            { label: t('desktop.look_change_icon'), icon: 'image', action: () => openAppIconPicker(appId) },
            { separator: true },
            pinned
                ? { label: t('desktop.unpin_from_dock'), icon: 'pin', fallback: '-', disabled: desktopReadonly(), action: () => toggleDockPin(appId) }
                : { label: t('desktop.pin_to_dock'), icon: 'pin', fallback: '+', disabled: desktopReadonly(), action: () => toggleDockPin(appId) },
            { id: 'close-app-windows', label: t('desktop.close_app_windows'), icon: 'x', fallback: 'X', disabled: !hasWindows,
                action: () => closeDesktopWindowBatch(windowOverviewWindows({ appId, scope: 'all' }).map(win => win.id)) }
        ];
        if (!isBuiltinApp(appId)) {
            items.push({ separator: true }, { label: t('desktop.context_delete_app'), icon: 'trash', fallback: 'X', danger: true, action: () => deleteDesktopApp(appId) });
        }
        const pin = overviewOpener?.closest('#vd-taskbar-overflow [data-pin-app-id]');
        showContextMenu(event.clientX, event.clientY, items, { opener: pin });
    }

    function showWidgetContextMenu(event, widget) {
        event.preventDefault();
        if (widget.type === 'sticky-note') return showStickyNoteMenu(event.clientX, event.clientY, widget);
        const autoSize = widgetShouldAutoSize(widget);
        const pinned = widgetIsPinned(widget);
        showContextMenu(event.clientX, event.clientY, [
            { label: t('desktop.context_open'), icon: 'folder-open', fallback: 'O', action: () => widget.app_id && openApp(widget.app_id) },
            {
                label: t('desktop.widget_auto_size'),
                icon: autoSize ? 'check-square' : 'square',
                fallback: autoSize ? '\u2713' : '\u2610',
                disabled: desktopReadonly(),
                action: () => toggleWidgetAutoSize(widget)
            },
            {
                label: pinned ? t('desktop.widget_unpin') : t('desktop.widget_pin'),
                icon: pinned ? 'check-square' : 'square',
                fallback: pinned ? '\u2713' : '\u2610',
                disabled: desktopReadonly(),
                action: () => toggleWidgetPinned(widget)
            },
            { label: t('desktop.widget_remove_from_desktop'), icon: 'x', fallback: 'X', action: () => setWidgetVisible(widget.id, false) },
            { separator: true },
            { label: t('desktop.widget_manager'), icon: 'widgets', fallback: 'W', action: () => showWidgetManager() }
        ]);
    }

    function showWindowContextMenu(event, id) {
        event.preventDefault();
        const item = state.windows.get(id);
        if (!item) return;
        const items = [
            { label: t('desktop.context_restore'), icon: 'monitor', fallback: 'W', action: () => { restoreWindowFromSnap(id); focusWindow(id); } },
            { label: t('desktop.context_minimize'), icon: 'chevron-down', fallback: '_', action: () => minimizeWindow(id) },
            { label: item.maximized ? t('desktop.restore') : t('desktop.context_maximize'), icon: 'grid', fallback: 'M', action: () => toggleMaximizeWindow(id) }
        ];
        if (!item.isGadget) {
            items.push({ label: t('desktop.window_layouts'), icon: 'grid', action: () => openWindowLayoutMenu(id) });
            const onTop = !!item.alwaysOnTop;
            items.push({
                label: t('desktop.context_always_on_top'),
                icon: onTop ? 'check-square' : 'square',
                fallback: onTop ? '\u2713' : '\u2610',
                action: () => toggleWindowAlwaysOnTop(id)
            });
        }
        if (spacesEnabled() && !item.isGadget) {
            items.push({ separator: true });
            items.push({
                label: t('desktop.snap_left'),
                icon: 'grid',
                fallback: 'L',
                action: () => applyWindowSnap(item.element, 'left-half')
            });
            items.push({
                label: t('desktop.snap_right'),
                icon: 'grid',
                fallback: 'R',
                action: () => applyWindowSnap(item.element, 'right-half')
            });
            items.push({
                label: t('desktop.spaces_overview_show'),
                icon: 'grid',
                fallback: 'O',
                action: () => openSpacesOverviewForWindow(id)
            });
            items.push({ separator: true });
            SPACE_IDS.forEach(spaceId => {
                const current = windowSpaceId(item) === spaceId;
                items.push({
                    label: t('desktop.move_to_space').replace('{{n}}', window.AuraDesktopWorkspaceManager?.name(spaceId) || spaceId) + (current ? ' ✓' : ''),
                    icon: 'grid',
                    fallback: spaceId,
                    action: () => moveWindowToSpace(id, spaceId)
                });
            });
        }
        items.push(
            { separator: true },
            ...windowBatchMenuItems(id).map(entry => ({ label: t(entry.labelKey), action: entry.action, disabled: entry.disabled })),
            { label: t('desktop.context_close'), icon: 'x', fallback: 'X', action: () => closeWindow(id) }
        );
        showContextMenu(event.clientX, event.clientY, items);
    }

    function autoArrangeIcons() {
        arrangeDesktopIconsToGrid();
    }

    function toggleDesktopIconGrid() {
        const enabled = !desktopIconGridEnabled();
        setDesktopIconGridEnabled(enabled);
        if (enabled) arrangeDesktopIconsToGrid();
    }

    function pathDir(path) {
        const parts = String(path || '').split('/').filter(Boolean);
        parts.pop();
        return parts.join('/');
    }

    function workspaceJoinPath(base, name) {
        const left = String(base || '').replace(/\\/g, '/').replace(/\/+$/, '');
        const right = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        return left ? (right ? left + '/' + right : left) : right;
    }

    function pathBaseName(path) {
        const parts = normalizeDesktopPath(path).split('/').filter(Boolean);
        return parts.pop() || '';
    }

    function trashNameCandidate(name, index) {
        if (index <= 1) return name;
        const dot = name.lastIndexOf('.');
        if (dot > 0) return name.slice(0, dot) + ' (' + index + ')' + name.slice(dot);
        return name + ' (' + index + ')';
    }

    async function listTrashEntries() {
        const body = await api('/api/desktop/files?path=' + encodeURIComponent('Trash'));
        return Array.isArray(body.files) ? body.files : [];
    }

    async function uniqueTrashDestination(path) {
        const name = pathBaseName(path) || 'item';
        const entries = await listTrashEntries();
        const existing = new Set(entries.map(entry => String(entry.name || pathBaseName(entry.path)).toLowerCase()));
        for (let index = 1; index < 1000; index += 1) {
            const candidate = trashNameCandidate(name, index);
            if (!existing.has(candidate.toLowerCase())) return workspaceJoinPath('Trash', candidate);
        }
        return workspaceJoinPath('Trash', name + ' ' + Date.now());
    }

    async function refreshDesktopAfterFileChange() {
        await loadBootstrap();
        if (window.FileManager?.refreshLocalInstances) {
            await window.FileManager.refreshLocalInstances();
            return;
        }
        const active = state.windows.get(state.activeWindowId);
        if (active && active.appId === 'files') renderFiles(active.id, state.filesPath);
    }

    async function promptDialog(title, value) {
        return modalDialog({ title, input: true, value: value || '' });
    }

    // submitLabel names what the button does ("Delete"); without it the button says OK.
    async function confirmDialog(title, message, submitLabel, dialogOptions) {
        return modalDialog(Object.assign({}, dialogOptions || {}, { title, message, confirmOnly: true, submitLabel }));
    }

    function desktopFileDialogContext(appId) {
        // The app id names the remembered folder of the picker; an explicit option of the app wins.
        const withApp = options => (appId ? Object.assign({ app: appId }, options || {}) : (options || {}));
        return {
            openFileDialog: options => openDesktopFileDialog(withApp(options)),
            saveFileDialog: options => saveDesktopFileDialog(withApp(options)),
            importFilesFromHost: options => importHostFiles(options || {}),
            exportDesktopFile: options => exportWorkspaceFile(options || {})
        };
    }

    function withDesktopFileDialogs(context, extras) {
        return Object.assign({}, context || {}, desktopFileDialogContext(context && context.fileDialogApp), extras || {});
    }

    function desktopReadonly() {
        return !!((state.bootstrap || {}).readonly);
    }

    function officeAppContext(context) {
        return withDesktopFileDialogs(context, { esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), loadBootstrap, updateWindowContext: updateWindowContext, openAgentChatForFile, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary, promptDialog, confirmDialog,
            registerWindowCleanup, setWindowTitlebarSlot,
            registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (id, handler) => { const win = state.windows.get(id); if (win) win.beforeClose = handler; }
        });
    }

    function viewerAppContext(context) {
        return withDesktopFileDialogs(context, { esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), loadBootstrap, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, openApp });
    }

    let desktopModalQueue = Promise.resolve();
    function modalDialog(options) {
        const pending = desktopModalQueue.then(() => renderDesktopModal(options));
        desktopModalQueue = pending.catch(() => {});
        return pending;
    }

    function renderDesktopModal(options) {
        if (options.signal?.aborted) return Promise.resolve(false);
        closeContextMenu();
        const previousFocus = document.activeElement;
        const overlay = document.createElement('div');
        overlay.className = 'vd-modal-backdrop';
        overlay.innerHTML = `<form class="vd-modal" role="dialog" aria-modal="true" aria-label="${esc(options.title || '')}">
            <div class="vd-modal-title">${esc(options.title || '')}</div>
            ${options.message ? `<div class="vd-modal-copy">${esc(options.message)}</div>` : ''}
            ${options.input ? `<input class="vd-modal-input" value="${esc(options.value || '')}" autocomplete="off">` : ''}
            ${options.select ? `<label>${esc(options.selectLabel || '')}<select class="vd-modal-input" aria-label="${esc(options.selectLabel || '')}">${options.select.map(item => `<option value="${esc(item.value)}">${esc(item.label)}</option>`).join('')}</select></label>` : ''}
            <div class="vd-modal-actions">
                <button type="button" class="vd-button" data-cancel>${esc(t('desktop.cancel'))}</button>
                ${options.choices ? options.choices.map(choice => `<button type="button" class="vd-button" data-choice="${esc(choice.value)}" ${choice.disabled ? 'disabled' : ''}>${esc(choice.label)}</button>`).join('') : `<button type="submit" class="vd-button vd-button-primary">${esc(options.submitLabel || t('desktop.ok'))}</button>`}
            </div>
        </form>`;
        const unmount = options.host?.isConnected
            ? (options.host.appendChild(overlay), () => {}) : mountDesktopDialog(overlay);
        desktopSound('dialog.open');
        const form = overlay.querySelector('form');
        const input = overlay.querySelector('input,select');
        const primaryBtn = overlay.querySelector('[type="submit"]') || overlay.querySelector('[data-cancel]');
        if (options.focusCancel) {
            overlay.querySelector('[data-cancel]')?.focus();
        } else if (input) {
            input.focus();
            input.select?.();
        } else if (primaryBtn) {
            primaryBtn.focus();
        }
        function trapFocus(event) {
            if (!overlay.contains(event.target)) {
                event.preventDefault();
                (input || primaryBtn || form).focus();
            }
        }
        document.addEventListener('focusin', trapFocus);
        return new Promise(resolve => {
            let finished = false;
            const finish = value => {
                if (finished) return;
                finished = true;
                document.removeEventListener('focusin', trapFocus);
                document.removeEventListener('keydown', onKey, true);
                options.signal?.removeEventListener('abort', onAbort);
                unmount();
                overlay.remove();
                if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
                if (value === true) desktopSound('dialog.confirm');
                else if (value === false) desktopSound('dialog.cancel');
                resolve(value);
            };
            const onAbort = () => finish(false);
            const onKey = event => {
                if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); finish(options.input ? null : false); }
                if (event.key === 'Tab') {
                    const controls = [...form.querySelectorAll('input,select,button:not(:disabled)')];
                    const current = controls.indexOf(document.activeElement);
                    event.preventDefault();
                    controls[(current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
                }
            };
            document.addEventListener('keydown', onKey, true);
            options.signal?.addEventListener('abort', onAbort, { once: true });
            overlay.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => finish(button.dataset.choice)));
            overlay.querySelector('[data-cancel]').addEventListener('click', () => finish(options.input ? null : false));
            overlay.addEventListener('click', event => { if (event.target === overlay) finish(options.input ? null : false); });
            form.addEventListener('submit', event => {
                event.preventDefault();
                if (options.choices) return;
                finish(options.input || options.select ? input.value.trim() : true);
            });
        });
    }

    async function createFileInPath(basePath) {
        const name = await promptDialog(t('desktop.new_file'), t('desktop.new_file_default'));
        if (!name) return;
        const path = workspaceJoinPath(basePath, name);
        try {
            const saved = await api('/api/desktop/file', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path, content: '' })
            });
            await refreshDesktopAfterFileChange();
            openApp('editor', { path: saved.path || path, content: '' });
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function createFolderInPath(basePath) {
        const name = await promptDialog(t('desktop.new_folder'), t('desktop.new_folder'));
        if (!name) return;
        try {
            await api('/api/desktop/directory', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: workspaceJoinPath(basePath, name) })
            });
            await refreshDesktopAfterFileChange();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function renamePath(path) {
        if (!path || desktopReadonly()) return;
        const current = String(path).split('/').pop();
        const name = await promptDialog(t('desktop.rename'), current);
        if (!name || name === current) return;
        try {
            const result = await api('/api/desktop/file', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ old_path: path, new_path: workspaceJoinPath(pathDir(path), name) })
            });
            window.AuraDesktopFileHistory?.record(result, t('desktop.context_rename'));
            await refreshDesktopAfterFileChange();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function deletePath(path) {
        if (!path || desktopReadonly()) return;
        const permanent = isInsideTrashPath(path);
        if (permanent || settingBool('files.confirm_delete')) {
            const confirmed = await confirmDialog(t(permanent ? 'desktop.app_delete_permanent' : 'desktop.confirm_delete'),
                permanent ? t('desktop.confirm_empty_trash_msg', { count: 1 }) : t('desktop.confirm_delete_msg', { path }));
            if (!confirmed) return;
        }
        try {
            if (!permanent) return await movePathToTrash(path);
            await api('/api/desktop/file?path=' + encodeURIComponent(path), { method: 'DELETE' });
            desktopSound('file.delete');
            await refreshDesktopAfterFileChange();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function movePathToTrash(path) {
        return movePathsToTrash([path]);
    }

    async function movePathsToTrash(paths) {
        if (desktopReadonly()) return [];
        const cleanPaths = [...new Set((paths || []).map(normalizeDesktopPath).filter(Boolean))];
        if (!cleanPaths.length) return [];
        let moves = [];
        try {
            const result = await api('/api/desktop/trash', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths: cleanPaths })
            });
            moves = result.moves || [];
        } catch (err) {
            moves = Array.isArray(err.body?.moves) ? err.body.moves : [];
            if (err.name !== 'AbortError') showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
        if (moves.length) {
            window.AuraDesktopFileHistory?.record(moves, t('desktop.context_delete'));
            moves.forEach(move => removeIconPosition('desktop-entry-' + move.from));
            desktopSound('file.trash');
            try { await refreshDesktopAfterFileChange(); }
            catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
        }
        return moves;
    }

    async function handleTrashDrop(btn) {
        if (!btn || isTrashIcon(btn)) return;
        if (btn.dataset.desktopEntry === 'true') {
            await movePathToTrash(btn.dataset.path || '');
            return;
        }
        await removeDesktopShortcut(btn.dataset.id || '');
    }

    async function emptyTrash() {
        if (desktopReadonly()) return;
        let changed = false;
        try {
            const entries = await listTrashEntries();
            if (entries.length === 0) {
                showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.trash_empty') });
                return;
            }
            if (settingBool('files.confirm_delete')) {
                const confirmed = await confirmDialog(t('desktop.confirm_empty_trash'), t('desktop.confirm_empty_trash_msg', { count: entries.length }));
                if (!confirmed) return;
            }
            for (const entry of entries) {
                if (entry && entry.path) {
                    await api('/api/desktop/file?path=' + encodeURIComponent(entry.path), { method: 'DELETE' });
                    changed = true;
                }
            }
            desktopSound('file.delete');
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        } finally {
            if (changed) {
                try { await refreshDesktopAfterFileChange(); }
                catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
            }
        }
    }

    async function listWorkspaceEntries(dir) {
        const body = await api('/api/desktop/files?path=' + encodeURIComponent(dir || ''));
        return Array.isArray(body.files) ? body.files : [];
    }

    async function uniqueRestoreDestination(dir, name) {
        const baseName = name || 'item';
        let entries = [];
        try {
            entries = await listWorkspaceEntries(dir);
        } catch (err) {
            if (dir === 'Desktop') return uniqueRestoreDestination('Documents', name);
            throw err;
        }
        const existing = new Set(entries.map(entry => String(entry.name || pathBaseName(entry.path)).toLowerCase()));
        for (let index = 1; index < 1000; index += 1) {
            const candidate = trashNameCandidate(baseName, index);
            if (!existing.has(candidate.toLowerCase())) return workspaceJoinPath(dir, candidate);
        }
        return workspaceJoinPath(dir, baseName + ' ' + Date.now());
    }

    async function restorePathsFromTrash(paths, destination) {
        if (desktopReadonly()) return [];
        const unique = [...new Set((paths || []).map(normalizeDesktopPath).filter(isInsideTrashPath))];
        if (!unique.length) return [];
        const resolutions = destination ? Object.fromEntries(unique.map(path => [path, { destination: String(destination) }])) : undefined;
        let moves = [];
        try {
            const result = await api('/api/desktop/trash', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ paths: unique, restore: true, ...(resolutions ? { resolutions } : {}) })
            });
            moves = result.moves || [];
        } catch (err) {
            moves = Array.isArray(err.body?.moves) ? err.body.moves : [];
            if (err.name !== 'AbortError') showDesktopNotification({ title: t('desktop.notification'), message: err.message || String(err) });
        }
        window.AuraDesktopFileHistory?.record(moves, t('desktop.context_restore'));
        const restored = moves.map(move => move.path);
        if (restored.length) {
            try { await refreshDesktopAfterFileChange(); }
            catch (err) { showDesktopNotification({ title: t('desktop.notification'), message: err.message }); }
            const message = restored.length === 1
                ? t('desktop.trash_restored', { path: restored[0] })
                : t('desktop.trash_restored_items', { count: restored.length });
            showDesktopNotification({ title: t('desktop.notification'), message });
        }
        return restored;
    }

    async function restorePathFromTrash(path) {
        const restored = await restorePathsFromTrash([path]);
        return restored[0] || '';
    }

    async function addDesktopShortcut(appId) {
        if (!appId) return;
        try {
            await api('/api/desktop/shortcuts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ app_id: appId })
            });
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function removeDesktopShortcut(id) {
        if (!id) return;
        try {
            await api('/api/desktop/shortcuts?id=' + encodeURIComponent(id), { method: 'DELETE' });
            removeIconPosition(id);
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function deleteDesktopApp(appId) {
        if (!appId || isBuiltinApp(appId)) return;
        const app = appById(appId);
        const name = app ? appName(app) : appId;
        const confirmed = await confirmDialog(t('desktop.confirm_delete_app'), t('desktop.confirm_delete_app_msg', { name }));
        if (!confirmed) return;
        try {
            await api('/api/desktop/apps?id=' + encodeURIComponent(appId), { method: 'DELETE' });
            removeIconPosition('app-' + appId);
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function deleteWidget(id) {
        if (!id) return;
        const confirmed = await confirmDialog(t('desktop.context_remove_widget'), t('desktop.confirm_delete_msg', { path: id }));
        if (!confirmed) return;
        try {
            await api('/api/desktop/widgets?id=' + encodeURIComponent(id), { method: 'DELETE' });
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function setWidgetVisible(id, visible) {
        if (!id) return;
        try {
            await api('/api/desktop/widgets?id=' + encodeURIComponent(id), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ visible })
            });
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function setAppVisibility(id, patch) {
        if (!id || !patch) return;
        try {
            await api('/api/desktop/apps?id=' + encodeURIComponent(id), {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(patch)
            });
            await loadBootstrap();
        } catch (err) {
            showDesktopNotification({ title: t('desktop.notification'), message: err.message });
        }
    }

    async function showWidgetManager() {
        closeContextMenu();
        const boot = state.bootstrap || {};
        const allWidgets = boot.all_widgets || [];
        const overlay = document.createElement('div');
        overlay.className = 'vd-modal-backdrop vd-widget-manager-backdrop';

        function renderCards() {
            const currentWidgets = (state.bootstrap && state.bootstrap.all_widgets) || [];
            return currentWidgets.map(widget => {
                const isOnDesktop = widget.visible !== false;
                const isBuiltin = widget.builtin === true;
                const statusBadge = isOnDesktop
                    ? `<span class="vd-wm-badge vd-wm-badge-on">${esc(t('desktop.widget_on_desktop'))}</span>`
                    : `<span class="vd-wm-badge vd-wm-badge-off">${esc(t('desktop.widget_available'))}</span>`;
                const builtinBadge = isBuiltin
                    ? `<span class="vd-wm-badge vd-wm-badge-builtin">${esc(t('desktop.widget_builtin'))}</span>`
                    : '';
                const pinnedBadge = widgetIsPinned(widget)
                    ? `<span class="vd-wm-badge vd-wm-badge-pinned">${esc(t('desktop.widget_pinned'))}</span>`
                    : '';
                const actions = [];
                if (isOnDesktop) {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-remove" data-action="hide" data-id="${esc(widget.id)}">${esc(t('desktop.widget_remove_from_desktop'))}</button>`);
                } else {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-add" data-action="show" data-id="${esc(widget.id)}">${esc(t('desktop.widget_add_to_desktop'))}</button>`);
                }
                if (!isBuiltin) {
                    const deleteLabel = widget.type === 'sticky-note' ? 'desktop.sticky_delete' : 'desktop.widget_delete_permanent';
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-delete" data-action="delete" data-id="${esc(widget.id)}">${esc(t(deleteLabel))}</button>`);
                }
                const iconKey = widget.icon || 'widgets';
                return `<div class="vd-wm-card${isBuiltin ? ' vd-wm-card-builtin' : ''}" data-widget-id="${esc(widget.id)}">
                    <div class="vd-wm-card-head">
                        ${iconMarkup(iconKey, widgetDisplayTitle(widget), 'vd-sprite-file', 24)}
                        <div class="vd-wm-card-info">
                            <div class="vd-wm-card-title">${esc(widgetDisplayTitle(widget))}</div>
                            <div class="vd-wm-card-badges">${statusBadge}${builtinBadge}${pinnedBadge}</div>
                        </div>
                    </div>
                    <div class="vd-wm-card-actions">${actions.join('')}</div>
                </div>`;
            }).join('');
        }

        overlay.innerHTML = `<div class="vd-widget-manager" role="dialog" aria-modal="true">
            <div class="vd-wm-header">
                <div class="vd-wm-title">${esc(t('desktop.widget_manager'))}</div>
                <div class="vd-window-actions">
                    <button type="button" class="vd-window-button" data-action="close" data-close title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', '', 'vd-window-control-icon', 14, 'action')}</button>
                </div>
            </div>
            <div class="vd-wm-cards vd-scroll">${renderCards()}</div>
        </div>`;
        document.body.appendChild(overlay);

        async function refresh() {
            await loadBootstrap();
            overlay.querySelector('.vd-wm-cards').innerHTML = renderCards();
            wireButtons();
        }

        function wireButtons() {
            overlay.querySelectorAll('.vd-wm-btn[data-action="show"]').forEach(btn => {
                btn.addEventListener('click', () => setWidgetVisible(btn.dataset.id, true).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="hide"]').forEach(btn => {
                btn.addEventListener('click', () => setWidgetVisible(btn.dataset.id, false).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="delete"]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const widget = ((state.bootstrap && state.bootstrap.all_widgets) || []).find(w => w.id === btn.dataset.id);
                    const name = widget ? widgetDisplayTitle(widget) : btn.dataset.id;
                    const isStickyNote = widget && widget.type === 'sticky-note';
                    const confirmed = await confirmDialog(
                        t(isStickyNote ? 'desktop.notes_delete_confirm' : 'desktop.widget_confirm_delete'),
                        t(isStickyNote ? 'desktop.sticky_delete_msg' : 'desktop.widget_confirm_delete_msg', { name })
                    );
                    if (!confirmed) return;
                    try {
                        await api('/api/desktop/widgets?id=' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' });
                        await refresh();
                    } catch (err) {
                        showDesktopNotification({ title: t('desktop.notification'), message: err.message });
                    }
                });
            });
        }

        function close() { overlay.remove(); }
        overlay.querySelector('[data-close]').addEventListener('click', close);
        overlay.querySelector('.vd-window-actions').addEventListener('click', event => event.stopPropagation());
        overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
        wireButtons();
    }

    async function showAppManager() {
        closeContextMenu();
        const overlay = document.createElement('div');
        overlay.className = 'vd-modal-backdrop vd-app-manager-backdrop';

        function renderCards() {
            return userFacingApps().map(app => {
                const inDock = app.dock_visible !== false;
                const inStart = app.start_visible !== false;
                const isBuiltin = app.builtin === true || isBuiltinApp(app.id);
                const canDelete = app.deletable === true && !isBuiltin;
                const dockBadge = inDock
                    ? `<span class="vd-wm-badge vd-wm-badge-on vd-wm-badge-dock">${esc(t('desktop.app_in_dock'))}</span>`
                    : `<span class="vd-wm-badge vd-wm-badge-off vd-wm-badge-dock">${esc(t('desktop.app_hidden_from_dock'))}</span>`;
                const startBadge = inStart
                    ? `<span class="vd-wm-badge vd-wm-badge-on vd-wm-badge-start">${esc(t('desktop.app_in_start'))}</span>`
                    : `<span class="vd-wm-badge vd-wm-badge-off vd-wm-badge-start">${esc(t('desktop.app_hidden_from_start'))}</span>`;
                const sourceBadge = isBuiltin
                    ? `<span class="vd-wm-badge vd-wm-badge-builtin">${esc(t('desktop.app_system'))}</span>`
                    : `<span class="vd-wm-badge vd-wm-badge-user">${esc(t('desktop.app_generated'))}</span>`;
                const actions = [];
                if (inDock) {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-remove" data-action="hide-dock" data-id="${esc(app.id)}">${esc(t('desktop.app_remove_from_dock'))}</button>`);
                } else {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-add" data-action="show-dock" data-id="${esc(app.id)}">${esc(t('desktop.app_add_to_dock'))}</button>`);
                }
                if (inStart) {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-remove" data-action="hide-start" data-id="${esc(app.id)}">${esc(t('desktop.app_remove_from_start'))}</button>`);
                } else {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-add" data-action="show-start" data-id="${esc(app.id)}">${esc(t('desktop.app_add_to_start'))}</button>`);
                }
                if (canDelete) {
                    actions.push(`<button type="button" class="vd-wm-btn vd-wm-btn-delete" data-action="delete" data-id="${esc(app.id)}">${esc(t('desktop.app_delete_permanent'))}</button>`);
                }
                return `<div class="vd-wm-card${isBuiltin ? ' vd-wm-card-builtin' : ''}" data-app-id="${esc(app.id)}">
                    <div class="vd-wm-card-head">
                        ${iconMarkup(iconForApp(app), iconGlyph(app), 'vd-sprite-file', 24)}
                        <div class="vd-wm-card-info">
                            <div class="vd-wm-card-title">${esc(appName(app))}</div>
                            <div class="vd-wm-card-badges">${dockBadge}${startBadge}${sourceBadge}</div>
                        </div>
                    </div>
                    <div class="vd-wm-card-actions">${actions.join('')}</div>
                </div>`;
            }).join('');
        }

        overlay.innerHTML = `<div class="vd-widget-manager vd-app-manager" role="dialog" aria-modal="true">
            <div class="vd-wm-header">
                <div class="vd-wm-title">${esc(t('desktop.app_manager'))}</div>
                <div class="vd-window-actions">
                    <button type="button" class="vd-window-button" data-action="close" data-close title="${esc(t('desktop.close'))}" aria-label="${esc(t('desktop.close'))}">${iconMarkup('x', '', 'vd-window-control-icon', 14, 'action')}</button>
                </div>
            </div>
            <div class="vd-wm-cards vd-scroll">${renderCards()}</div>
        </div>`;
        document.body.appendChild(overlay);

        async function refresh() {
            await loadBootstrap();
            overlay.querySelector('.vd-wm-cards').innerHTML = renderCards();
            wireButtons();
        }

        function wireButtons() {
            overlay.querySelectorAll('.vd-wm-btn[data-action="hide-dock"]').forEach(btn => {
                btn.addEventListener('click', () => setAppVisibility(btn.dataset.id, { dock_visible: false }).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="show-dock"]').forEach(btn => {
                btn.addEventListener('click', () => setAppVisibility(btn.dataset.id, { dock_visible: true }).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="hide-start"]').forEach(btn => {
                btn.addEventListener('click', () => setAppVisibility(btn.dataset.id, { start_visible: false }).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="show-start"]').forEach(btn => {
                btn.addEventListener('click', () => setAppVisibility(btn.dataset.id, { start_visible: true }).then(refresh));
            });
            overlay.querySelectorAll('.vd-wm-btn[data-action="delete"]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const app = allApps().find(candidate => candidate.id === btn.dataset.id);
                    const name = app ? appName(app) : btn.dataset.id;
                    const confirmed = await confirmDialog(t('desktop.confirm_delete_app'), t('desktop.confirm_delete_app_msg', { name }));
                    if (!confirmed) return;
                    try {
                        await api('/api/desktop/apps?id=' + encodeURIComponent(btn.dataset.id), { method: 'DELETE' });
                        await refresh();
                    } catch (err) {
                        showDesktopNotification({ title: t('desktop.notification'), message: err.message });
                    }
                });
            });
        }

        function close() { overlay.remove(); }
        overlay.querySelector('[data-close]').addEventListener('click', close);
        overlay.querySelector('.vd-window-actions').addEventListener('click', event => event.stopPropagation());
        overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
        wireButtons();
    }

    function contentEl(id) {
        const win = state.windows.get(id);
        return win && win.element.querySelector('[data-window-content]');
    }

    function menuLabel(item) {
        const fallback = item && (item.label || item.id || '');
        if (!item || !item.labelKey) return fallback;
        const translated = t(item.labelKey);
        return translated && translated !== item.labelKey ? translated : fallback;
    }

    function desktopText(key, fallback) {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    }

    // A menu item's shortcut is drawn and dispatched by handleWindowMenuShortcut before the app
    // sees the key. shortcutHint is only drawn: the app handles that key itself. With both, the hint
    // is the drawn spelling (for example "Strg+S"). disabledHint says why a disabled item is off
    // (the item's tooltip).
    function normalizeWindowMenuItems(items, menuId, actions, path) {
        return (Array.isArray(items) ? items : []).map((item, index) => {
            if (!item || item.hidden) return null;
            if (item.type === 'separator' || item.separator) return { type: 'separator' };
            const id = String(item.id || item.actionId || item.action || ('item-' + index));
            const actionKey = path.concat(id).join('/');
            const submenuItems = item.items || item.children;
            const normalized = {
                type: submenuItems ? 'submenu' : 'item',
                id,
                label: item.label || '',
                labelKey: item.labelKey || '',
                icon: item.icon || '',
                fallback: item.fallback || '',
                shortcut: item.shortcut || '',
                shortcutHint: item.shortcutHint || '',
                disabledHint: item.disabledHint || '',
                disabled: typeof item.disabled === 'function' ? !!item.disabled() : !!item.disabled,
                checked: typeof item.checked === 'function' ? !!item.checked() : !!item.checked,
                actionKey: ''
            };
            if (submenuItems) {
                normalized.items = normalizeWindowMenuItems(submenuItems, menuId, actions, path.concat(id));
            } else if (typeof item.action === 'function') {
                normalized.actionKey = actionKey;
                actions.set(actionKey, item.action);
            }
            return normalized;
        }).filter(Boolean);
    }

    function normalizeWindowMenus(windowId, rawMenus, actions) {
        return (Array.isArray(rawMenus) ? rawMenus : [])
            .concat(automaticWindowMenu(windowId))
            .filter(menu => menu && !menu.hidden)
            .map((menu, index) => {
                const id = String(menu.id || ('menu-' + index));
                return {
                    id,
                    label: menu.label || '',
                    labelKey: menu.labelKey || '',
                    items: normalizeWindowMenuItems(menu.items || [], id, actions, [windowId, id])
                };
            })
            .filter(menu => menu.items.length);
    }

    function windowBatchMenuItems(windowId) {
        const item = state.windows.get(windowId);
        if (!item || item.isGadget) return [];
        const eligible = Array.from(state.windows.values()).filter(win => !win.isGadget && !win.closing);
        const others = eligible.filter(win => win.id !== windowId && windowSpaceId(win) === windowSpaceId(item)).map(win => win.id);
        const sameApp = eligible.filter(win => win.appId === item.appId).map(win => win.id);
        return [
            { id: 'close-others', labelKey: 'desktop.close_other_windows', disabled: !others.length, action: () => closeDesktopWindowBatch(others) },
            { id: 'close-app', labelKey: 'desktop.close_app_windows', disabled: !sameApp.length, action: () => closeDesktopWindowBatch(sameApp) }
        ];
    }

    function automaticWindowMenu(windowId) {
        const item = state.windows.get(windowId);
        const hasMaximize = !!(item && item.element && item.element.querySelector('[data-action="maximize"]'));
        return {
            id: 'window',
            labelKey: 'desktop.menu_window',
            items: [
                ...(item && (item.appId === 'radio' || (item.titlebarSlot && !item.titlebarSlot.aiButton)) ? [{ id: 'ai-context', labelKey: 'desktop.window_ai_context', icon: 'chat', action: () => openAgentChatForWindow(windowId) }] : []),
                { id: 'minimize', labelKey: 'desktop.menu_minimize_window', icon: 'minus', action: () => minimizeWindow(windowId) },
                {
                    id: 'maximize',
                    labelKey: item && item.maximized ? 'desktop.menu_restore_window' : 'desktop.menu_maximize_window',
                    icon: 'maximize',
                    disabled: !hasMaximize,
                    action: () => hasMaximize && toggleMaximizeWindow(windowId)
                },
                { type: 'separator' },
                ...(item && !item.isGadget ? [{ id: 'layouts', labelKey: 'desktop.window_layouts', action: () => openWindowLayoutMenu(windowId) },
                    { id: 'restore-layout', labelKey: 'desktop.restore', disabled: !windowLayoutCanRestore(windowId), action: () => restoreWindowFromSnap(windowId) },
                    ...windowBatchMenuItems(windowId)] : []),
                { id: 'close', labelKey: 'desktop.menu_close_window', icon: 'x', shortcut: 'Alt+F4', action: () => closeWindow(windowId) }
            ]
        };
    }

    function renderWindowMenuItems(items) {
        return (items || []).map(item => {
            if (item.type === 'separator') return '<div class="vd-window-menu-separator" role="separator"></div>';
            const label = esc(menuLabel(item));
            const disabled = item.disabled ? ' disabled' : '';
            const checked = item.checked ? ' checked' : '';
            const icon = item.icon
                ? `<span class="vd-window-menu-icon">${iconMarkup(item.icon, item.fallback || item.icon, 'vd-window-menu-papirus-icon', 14)}</span>`
                : '<span class="vd-window-menu-icon empty"></span>';
            if (item.type === 'submenu') {
                return `<div class="vd-window-menu-submenu${disabled}" role="none">
                    <button type="button" class="vd-window-menu-item${checked}" role="menuitem" ${disabled ? 'disabled' : ''}>
                        ${icon}<span>${label}</span><span class="vd-window-menu-arrow">${iconMarkup('chevron-right', '', '', 12, 'action')}</span>
                    </button>
                    <div class="vd-window-menu-popover" role="menu">${renderWindowMenuItems(item.items)}</div>
                </div>`;
            }
            const keys = item.shortcutHint || item.shortcut;
            const hint = disabled && item.disabledHint ? ` title="${esc(item.disabledHint)}"` : '';
            return `<button type="button" class="vd-window-menu-item${checked}" role="menuitem" data-menu-action="${esc(item.actionKey)}" ${disabled}${hint}>
                ${icon}<span>${label}</span>${keys ? `<kbd>${esc(keys)}</kbd>` : '<kbd></kbd>'}
            </button>`;
        }).join('');
    }

    function setWindowMenus(windowId, menus) {
        if (!state.windows.has(windowId)) return;
        state.windowMenus.set(windowId, { rawMenus: Array.isArray(menus) ? menus : [], renderedMenus: [], actions: new Map() });
        renderWindowMenus(windowId);
    }

    function clearWindowMenus(windowId) {
        const win = state.windows.get(windowId);
        state.windowMenus.delete(windowId);
        if (!win || !win.element) return;
        win.element.classList.remove('has-window-menu', 'has-window-menu-compact');
        const bar = windowMenuBar(windowId);
        if (bar) bar.remove();
        if (state.openWindowMenu && state.openWindowMenu.windowId === windowId) state.openWindowMenu = null;
        syncDesktopMenuBar();
    }

    function renderWindowMenus(windowId) {
        const win = state.windows.get(windowId);
        const record = state.windowMenus.get(windowId);
        if (!win || !win.element || !record) return;
        const actions = new Map();
        const menus = normalizeWindowMenus(windowId, record.rawMenus, actions);
        record.renderedMenus = menus;
        record.actions = actions;
        win.element.classList.toggle('has-window-menu', menus.length > 0);
        const compactMenuID = '__vd_compact_menus';
        // Inside a title bar slot an app may fold its menus into this one button at any number of them.
        const slotted = !!win.titlebarSlot && win.titlebarSlot.inlineMenus;
        const compactMenus = menus.length > 5 || (slotted && menus.length > 1) ? [{
            id: compactMenuID,
            labelKey: 'desktop.menu_all',
            label: t('desktop.menu_all'),
            items: menus.map(menu => ({ type: 'submenu', id: 'group-' + menu.id, label: menu.label, labelKey: menu.labelKey, items: menu.items }))
        }] : [];
        win.element.classList.toggle('has-window-menu-compact', menus.length > 5);
        const menuHost = windowMenuHost(windowId);
        if (!menuHost) return;
        let bar = windowMenuBar(windowId);
        const focusedMenu = bar?.contains(document.activeElement)
            ? document.activeElement.closest('.vd-window-menu')?.dataset.menuId : '';
        if (state.openWindowMenu?.windowId === windowId) state.openWindowMenu = null;
        if (!menus.length) {
            if (bar) bar.remove();
            syncDesktopMenuBar();
            return;
        }
        if (!bar) {
            menuHost.insertAdjacentHTML('beforeend', '<nav class="vd-window-menubar" role="menubar"></nav>');
            bar = menuHost.querySelector('.vd-window-menubar');
            bar.dataset.ownerWindow = windowId;
        }
        bar.innerHTML = menus.concat(compactMenus).map(menu => `<div class="vd-window-menu${menu.id === compactMenuID ? ' vd-window-menu-compact' : ''}" data-menu-id="${esc(menu.id)}">
            <button type="button" class="vd-window-menu-button" role="menuitem" aria-haspopup="menu" aria-expanded="false" data-window-menu="${esc(menu.id)}"${slotted && menu.id === compactMenuID ? ` title="${esc(menuLabel(menu))}"` : ''}>${esc(menuLabel(menu))}</button>
            <div class="vd-window-menu-popover" role="menu">${renderWindowMenuItems(menu.items)}</div>
        </div>`).join('');
        positionDesktopSubmenus(bar);
        bar.querySelectorAll('[data-window-menu]').forEach(button => {
            const open = event => toggleWindowMenu(event, windowId, button.dataset.windowMenu);
            button.addEventListener('click', open);
            button.addEventListener('mouseenter', event => {
                if (state.openWindowMenu && state.openWindowMenu.windowId === windowId && state.openWindowMenu.menuId !== button.dataset.windowMenu) open(event);
            });
        });
        bar.querySelectorAll('[data-menu-action]').forEach(button => {
            button.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                if (button.disabled) return;
                runWindowMenuAction(windowId, button.dataset.menuAction);
            });
        });
        syncDesktopMenuBar();
        if (focusedMenu && document.activeElement === document.body) {
            bar.querySelector(`[data-window-menu="${cssSel(focusedMenu)}"]`)?.focus({ preventScroll: true });
        }
    }

    function toggleWindowMenu(event, windowId, menuId) {
        event.preventDefault();
        event.stopPropagation();
        focusWindow(windowId);
        const win = state.windows.get(windowId);
        const menu = win && windowMenuBar(windowId)?.querySelector(`.vd-window-menu[data-menu-id="${cssSel(menuId)}"]`);
        if (!menu) return;
        const isOpen = menu.classList.contains('open');
        closeWindowMenu();
        if (isOpen) return;
        menu.classList.add('open');
        menu.querySelector(':scope > .vd-window-menu-button').setAttribute('aria-expanded', 'true');
        fitWindowMenu(menu);
        state.openWindowMenu = { windowId, menuId };
        reportShellMenus();
    }

    function runWindowMenuAction(windowId, actionKey) {
        const record = state.windowMenus.get(windowId);
        const action = record && record.actions && record.actions.get(actionKey);
        closeWindowMenu();
        if (typeof action === 'function') action();
    }

    function flattenWindowMenuItems(menus) {
        const flat = [];
        (menus || []).forEach(menu => {
            (menu.items || []).forEach(function visit(item) {
                if (!item || item.type === 'separator') return;
                if (item.type === 'submenu') {
                    (item.items || []).forEach(visit);
                    return;
                }
                flat.push(item);
            });
        });
        return flat;
    }

    function editableShortcutTarget(event, shortcut) {
        const target = event.target;
        if (!target || !target.closest) return false;
        if (!target.closest('input, textarea, select, [contenteditable="true"]')) return false;
        const normalized = String(shortcut || '').toLowerCase();
        return !['ctrl+s', 'meta+s', 'f5', 'ctrl+=', 'meta+=', 'ctrl+-', 'meta+-', 'ctrl+0', 'meta+0'].includes(normalized);
    }

    function handleWindowMenuShortcut(event) {
        const windowId = state.activeWindowId;
        if (!windowId || event.defaultPrevented) return false;
        const record = state.windowMenus.get(windowId);
        if (!record) return false;
        for (const item of flattenWindowMenuItems(record.renderedMenus || [])) {
            if (!item.shortcut || item.disabled || !item.actionKey) continue;
            if (editableShortcutTarget(event, item.shortcut)) continue;
            if (!shortcutMatches(event, item.shortcut)) continue;
            event.preventDefault();
            event.stopPropagation();
            runWindowMenuAction(windowId, item.actionKey);
            return true;
        }
        return false;
    }

    function shortcutMatches(event, shortcut) {
        const parts = String(shortcut || '').split('+').map(part => part.trim().toLowerCase()).filter(Boolean);
        if (!parts.length) return false;
        const wantCtrl = parts.includes('ctrl') || parts.includes('control');
        const wantMeta = parts.includes('meta') || parts.includes('cmd') || parts.includes('command');
        const wantAlt = parts.includes('alt') || parts.includes('option');
        const wantShift = parts.includes('shift');
        const key = parts.find(part => !['ctrl', 'control', 'meta', 'cmd', 'command', 'alt', 'option', 'shift'].includes(part));
        if (!key) return false;
        const allowsImplicitShift = !wantShift && (key === '=' || key === '+');
        if (wantCtrl && !(event.ctrlKey || event.metaKey)) return false;
        if (wantMeta && !event.metaKey) return false;
        if (!wantCtrl && !wantMeta && (event.ctrlKey || event.metaKey)) return false;
        if (wantAlt !== !!event.altKey) return false;
        if (wantShift !== !!event.shiftKey && !(allowsImplicitShift && event.shiftKey)) return false;
        const eventKey = String(event.key || '').toLowerCase();
        const eventCode = String(event.code || '').toLowerCase();
        const aliases = { del: 'delete', esc: 'escape', space: ' ', return: 'enter' };
        const wanted = aliases[key] || key;
        return shortcutKeyMatches(eventKey, eventCode, wanted);
    }

    function renderAppContent(id, appId, context) {
        if (!contentEl(id)) return;
        context = context || {};
        context.fileDialogApp = appId;
        context.emailExport = options => desktopEmailExport(id, options);
        clearWindowMenus(id);
        setWindowTitlebarSlot(id, null);
        clearDesktopFileWindowDropState(id);
        wireDesktopFileWindowDrop(id);
        try {
        const appearance = appearanceAppKind(appById(appId));
        if (!appearance && (appId === 'icons' || appId === 'fonts')) return renderGeneratedApp(id, appId);
        const assets = appearance || appId;
        const modules = window.AuraDesktopModules;
        if (modules && typeof modules.appAssetsReady === 'function' && !modules.appAssetsReady(assets)) {
            const host = contentEl(id);
            if (host) host.innerHTML = `<div class="vd-empty">${esc(t('desktop.loading'))}</div>`;
            modules.loadAppAssets(assets)
                .then(() => renderAppContent(id, appId, context))
                .catch(err => renderAppError(id, appId, err));
            return;
        }
        if (appId === 'files') {
            const path = Object.prototype.hasOwnProperty.call(context || {}, 'path')
                ? (context.path || '')
                : (settingValue('files.default_folder') || '');
            const item = state.windows.get(id);
            if (item) {
                const subtitle = item.element.querySelector('.vd-window-subtitle');
                if (subtitle) subtitle.textContent = typeof path === 'string' && path || t('desktop.workspace_root');
            }
            return renderFiles(id, path);
        }
        if (appId === 'editor') return renderEditor(id, context.path || 'Documents/untitled.txt', context.path ? context.content : '');
        if (appId === 'writer' && window.WriterApp && typeof window.WriterApp.render === 'function') {
            // Writer lists its recent documents itself and records files it opens or saves from inside the window.
            return window.WriterApp.render(contentEl(id), id, { ...officeAppContext(context), afterFileChange: path => window.FileManager?.refreshLocalFileMetadata ? window.FileManager.refreshLocalFileMetadata(path) : refreshDesktopAfterFileChange(), recentFiles: readRecentFiles, recordRecentFile, forgetRecentFile: removeRecentFilesAtPath });
        }
        if (appId === 'layerling') {
            return window.LayerlingApp.render(contentEl(id), id, Object.assign(officeAppContext(context), {
                windowId: id, sessionKey: state.windows.get(id)?.sessionKey || id, modalDialog,
                makeFrame: () => makeSandboxedFrame(addDesktopSDKChannelFragment('/api/desktop/layerling/ui/'), 'layerling', '', id, 'vd-generated-frame vd-layerling-frame', 'Layerling', { allowSameOrigin: true, allowDownloads: true, allowPopups: true }),
            }));
        }
        if (appId === 'synth-studio') {
            if (!window.SynthStudioApp) {
                window.AuraDesktopModules.loadAppScript('synth-studio').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.SynthStudioApp.render(contentEl(id), id, Object.assign(officeAppContext(context), { windowId: id, sessionKey: state.windows.get(id)?.sessionKey || id }));
        }
        if (appId === 'sheets' && window.SheetsApp && typeof window.SheetsApp.render === 'function') {
            return window.SheetsApp.render(contentEl(id), id, officeAppContext(context));
        }
        if (appearance) {
            return window.DesktopAppearanceApp.render(contentEl(id), id, appId, {
                appearance, api, esc, t, state, fmtBytes, settingValue, saveDesktopPreference, loadBootstrap, desktopReadonly,
                iconMarkup, iconForApp, appName, userFacingApps, appearanceURL, desktopIconIndex, linuxIconFile,
                desktopFontFamily, loadDesktopFont, confirmDialog, openApp, targetApp: context.targetApp
            });
        }
        if (appId === 'settings') {
            if (!window.SettingsApp) {
                window.AuraDesktopModules.loadAppScript('settings').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.SettingsApp.render === 'function') {
                const ctx = Object.assign({}, context || {}, { contentEl, esc, t, iconMarkup, api, state, settingValue, settingBool, desktopSettings, applyDesktopSettings, saveDesktopPreference, allApps, desktopAssociationCandidates, setDefaultAppForExtension, desktopReadonly, renderStartButtonIcon, renderIcons, renderWidgets, renderStartApps, showDesktopNotification, loadBootstrap, saveDesktopWallpaper, chooseDesktopWallpaper, wallpaperForActiveSpace, persistSessionSnapshot, desktopThemes, desktopThemeById, currentDesktopTheme, followThemeWallpaper, previewDesktopSound, setDesktopSoundVolume, applySoundSettingsChange, previewDesktopScreensaver });
                return window.SettingsApp.render(contentEl(id), ctx);
            }
        }
        if (appId === 'calculator') {
            if (!window.CalculatorApp) {
                window.AuraDesktopModules.loadAppScript('calculator').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.CalculatorApp.render === 'function') {
                const ctx = Object.assign({}, context || {}, { contentEl, esc, t, iconMarkup, showDesktopNotification, showContextMenu, wireContextMenuBoundary, registerWindowCleanup });
                return window.CalculatorApp.render(contentEl(id), id, ctx);
            }
        }
        if (appId === 'todo') return renderTodo(id);
        if (appId === 'gallery') return renderGallery(id, Object.assign({}, context || {}, { saveDesktopWallpaper }));
        if (appId === 'music-player') return renderMusicPlayer(id);
        if (appId === 'audio-player') {
            if (!window.AudioPlayerApp) {
                window.AuraDesktopModules.loadAppScript('audio-player').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.AudioPlayerApp.render === 'function') {
                const ctx = Object.assign({}, context || {}, desktopFileDialogContext('audio-player'), { esc, api, t, iconMarkup, mediaPreviewURL, mediaPreviewKind, setWindowMenus, clearWindowMenus, registerWindowCleanup, openApp, confirmDialog, promptDialog, showContextMenu, readonly: desktopReadonly() });
                return window.AudioPlayerApp.render(contentEl(id), id, ctx);
            }
        }
        if (appId === 'calendar') return renderCalendar(id);
        if (appId === 'radio' && window.RadioApp && typeof window.RadioApp.render === 'function') {
            return window.RadioApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, iconMarkup, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary }));
        }
        if (appId === 'rtl-sdr' && window.RTLSDRApp) {
            return window.RTLSDRApp.render(contentEl(id), id, { esc, api, t, iconMarkup, openApp, confirmDialog, readonly: desktopReadonly() });
        }
        if (appId === 'bluetooth' && window.BluetoothApp) {
            return window.BluetoothApp.render(contentEl(id), id, { esc, api, t, iconMarkup, openApp, confirmDialog });
        }
        if (appId === 'personal-radio' && window.PersonalRadioApp) {
            return window.PersonalRadioApp.render(contentEl(id), id, withDesktopFileDialogs(context, { esc, api, t, iconMarkup, openApp, confirmDialog, promptDialog, setWindowMenus, clearWindowMenus, readonly: desktopReadonly() }));
        }
        if (appId === 'video-studio' && window.VideoStudioApp && typeof window.VideoStudioApp.render === 'function') {
            const win = state.windows.get(id);
            const launch = Object.assign({}, context || {}, win?.pendingCameraImport || {}, win?.pendingProjectId ? { projectId: win.pendingProjectId } : {});
            if (win) { delete win.pendingCameraImport; delete win.pendingProjectId; }
            return window.VideoStudioApp.render(contentEl(id), id, withDesktopFileDialogs(launch, {
                esc, api, t, iconMarkup, readonly: desktopReadonly(), confirmDialog, promptDialog, setWindowMenus, clearWindowMenus, setWindowTitlebarSlot,
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; }
            }));
        }
        if (appId === 'teevee' && window.TeeVeeApp && typeof window.TeeVeeApp.render === 'function') {
            return window.TeeVeeApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, iconMarkup, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary }));
        }
        if (appId === 'infra' && window.InfraApp) {
            return window.InfraApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, openApp, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary, confirmDialog, readonly: desktopReadonly(),
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                showConfirmModal: (title, message, confirmLabel) => confirmLabel
                    ? modalDialog({ title, message, choices: [{ value: 'discard', label: confirmLabel }] }).then(value => value === 'discard')
                    : confirmDialog(title, message),
                showNotify: message => showDesktopNotification({ title: 'Infra', message })
            }));
        }
        if (appId === 'ruview' && window.RuViewApp) {
            return window.RuViewApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, openApp, confirmDialog, modalDialog, setWindowMenus, clearWindowMenus, readonly: desktopReadonly(),
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; }
            }));
        }
        if (appId === 'docker-manager' && window.DockerManagerApp) {
            return window.DockerManagerApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary, readonly: desktopReadonly(),
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; }
            }));
        }
        if (appId === 'homedash' && window.HomeDashApp) {
            return window.HomeDashApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary, readonly: desktopReadonly(),
                desktopShortcuts: { hasDashboard: hasDesktopDashboardShortcut, addDashboard: addDesktopDashboardShortcut, removeDashboard: removeDesktopDashboardShortcut },
                updateWindowContext: (windowId, patch) => { updateWindowContext(windowId, patch); scheduleSessionPersist(); },
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
            }));
        }
        if (appId === 'fritz-deluxe' && window.FritzDeluxeApp) {
            return window.FritzDeluxeApp.render(contentEl(id), id, { esc, t, openApp, readonly: desktopReadonly() });
        }
        if (appId === 'dyndns' && window.DynDNSApp) {
            return window.DynDNSApp.render(contentEl(id), id, { esc, t, readonly: desktopReadonly() });
        }
        if (appId === 'ha-switchboard' && window.HASwitchboardApp) {
            return window.HASwitchboardApp.render(contentEl(id), id, { esc, t, api, saveSetting, settingValue, state });
        }
        if (appId === 'kaggle' && window.KaggleApp) {
            return window.KaggleApp.render(contentEl(id), id, { esc, t, api });
        }
if (appId === 'system-info') {
            if (!window.SystemInfoApp) {
                window.AuraDesktopModules.loadAppScript('system-info').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.SystemInfoApp.render === 'function') return window.SystemInfoApp.render(contentEl(id), id, Object.assign({}, context || {}, {esc, t, iconMarkup}));
        }
        if (appId === 'systemguard') {
            if (!window.SystemGuardApp) {
                window.AuraDesktopModules.loadAppScript('systemguard').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.SystemGuardApp.render(contentEl(id), id, { esc, t, readonly: desktopReadonly() });
        }
        if (appId === 'radar') {
            if (!window.RadarApp) {
                window.AuraDesktopModules.loadAppScript('radar').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.RadarApp.render(contentEl(id), id, withDesktopFileDialogs(context, {
                esc, t, api, iconMarkup, readonly: desktopReadonly(), openApp, confirmDialog,
                notify: showDesktopNotification, registerWindowCleanup
            }));
        }
        if (appId === 'espsdr') {
            return window.ESPSDRApp.render(contentEl(id), id, {
                t, registerWindowCleanup, getBootstrap: () => state.bootstrap || {}
            });
        }
        if (appId === 'turboflash') {
            return window.TurboFlashApp.render(contentEl(id), id, {
                t, registerWindowCleanup, getBootstrap: () => state.bootstrap || {}
            });
        }
        if (appId === 'svg-magic') {
            if (!window.SVGMagicApp) {
                window.AuraDesktopModules.loadAppScript('svg-magic').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.SVGMagicApp.render(contentEl(id), id, withDesktopFileDialogs(context, { api, t, readonly: desktopReadonly() }));
        }
        if (appId === 'disk-management') {
            if (!window.DiskManagementApp) {
                window.AuraDesktopModules.loadAppScript(appId).then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.DiskManagementApp.render(contentEl(id), id, {
                esc, t, openVolume: mountID => openApp('files', { path: { provider: 'host_volume', mount_id: mountID, path: '' } })
            });
        }
        if (appId === 'log-viewer') {
            if (!window.LogViewerApp) {
                window.AuraDesktopModules.loadAppScript('log-viewer').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.LogViewerApp.render === 'function') return window.LogViewerApp.render(contentEl(id), id, Object.assign({}, context || {}, {esc, t, iconMarkup, api, readonly: desktopReadonly()}));
        }
        if (appId === 'virtual-computers') {
            if (!window.VirtualComputersApp) {
                window.AuraDesktopModules.loadAppScript('virtual-computers').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.VirtualComputersApp.render === 'function') return window.VirtualComputersApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, api, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), openApp, toggleMaximize: () => toggleMaximizeWindow(id) }));
        }
        if (appId === 'agent-chat') return window.AgentChatApp && typeof window.AgentChatApp.render === 'function' ? window.AgentChatApp.render(id, Object.assign({}, context || {}, { __desktopRuntime: { contentEl, esc, desktopText, iconMarkup, api, loadBootstrap, showDesktopNotification, openApp } })) : renderAppError(id, appId, new Error(t('desktop.app_error_renderer_missing', { app: t('desktop.app_agent_chat') })));
        if (appId === 'live-speech') return window.LiveSpeechApp && typeof window.LiveSpeechApp.render === 'function' ? window.LiveSpeechApp.render(id, Object.assign({}, context || {}, { __desktopRuntime: { contentEl, esc, desktopText, iconMarkup, api, openApp } })) : renderAppError(id, appId, new Error(t('desktop.app_error_renderer_missing', { app: t('desktop.app_live_speech') })));
        if (appId === 'sip-phone') {
            if (!window.SipPhoneApp) {
                window.AuraDesktopModules.loadAppScript('sip-phone').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.SipPhoneApp.render === 'function') {
                return window.SipPhoneApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc,
                    t,
                    api,
                    iconMarkup,
                    notify: showDesktopNotification,
                    openApp
                }));
            }
        }
        if (appId === 'viewer') {
            if (!window.ViewerApp) {
                window.AuraDesktopModules.loadAppScript('viewer').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.ViewerApp.render === 'function') return window.ViewerApp.render(contentEl(id), id, viewerAppContext(context));
        }
        if (appId === 'viewer-3d') {
            if (!window.Viewer3DApp) {
                window.AuraDesktopModules.loadAppScript('viewer-3d').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.Viewer3DApp.render === 'function') return window.Viewer3DApp.render(contentEl(id), id, withDesktopFileDialogs(context, { esc, api, t, iconMarkup, notify: showDesktopNotification, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, openApp }));
        } if (appId === 'quick-connect') return renderQuickConnect(id, context);
        if (appId === 'code-studio' && window.CodeStudio && typeof window.CodeStudio.render === 'function') {
            return window.CodeStudio.render(contentEl(id), id, Object.assign(officeAppContext(context), { focusWindow, openApp, isActive: () => state.activeWindowId === id }));
        }
        if (appId === 'terminal') {
            if (!window.TerminalApp) {
                window.AuraDesktopModules.loadAppScript('terminal').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.TerminalApp.render === 'function') {
                return window.TerminalApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, api, iconMarkup, notify: showDesktopNotification, isActive: () => state.activeWindowId === id, registerWindowCleanup, readonly: desktopReadonly(), getBootstrap: () => state.bootstrap || {} }));
            }
        }
        if (appId === 'notes') {
            if (!window.NotesApp) {
                window.AuraDesktopModules.loadAppScript('notes').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.NotesApp.render === 'function') {
                return window.NotesApp.render(contentEl(id), id, { ...officeAppContext(context), recordRecentFile });
            }
        }
        if (appId === 'findit') {
            if (!window.FindItApp) {
                window.AuraDesktopModules.loadAppScript('findit').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.FindItApp.render === 'function') {
                return window.FindItApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc, api, t, iconMarkup, readonly: desktopReadonly(), openApp, confirmDialog, promptDialog,
                    modalDialog, updateWindowContext, registerWindowCleanup
                }));
            }
        }
        if (appId === 'ecalc') {
            if (!window.ECalcApp) {
                window.AuraDesktopModules.loadAppScript('ecalc').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.ECalcApp.render === 'function') {
                return window.ECalcApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t }));
            }
        }
        if (appId.startsWith('wbapp-') && allApps().some(app => app.id === appId && app.runtime === 'wasbas@1')) {
            const container = contentEl(id);
            window.AuraDesktopModules.loadAppAssets('wasbas-player').then(() => {
                if (contentEl(id) !== container) return;
                const dispose = window.WasBasIDE.playInstalled(container, appId, { api, esc, t });
                registerWindowCleanup(id, dispose);
            }).catch(err => renderAppError(id, appId, err));
            return;
        }
        if (appId === 'wasbas') {
            if (!window.WasBasApp) {
                window.AuraDesktopModules.loadAppScript('wasbas').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.WasBasApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                openApp, confirmDialog, promptDialog, loadBootstrap, wasBasIconPreview, showContextMenu,
                updateWindowContext: (winId, patch) => { updateWindowContext(winId, patch); scheduleSessionPersist(); }
            }));
        }
        if (appId === 'wasbas-manual') {
            if (!window.WasBasManualApp) {
                window.AuraDesktopModules.loadAppScript('wasbas-manual').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.WasBasManualApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                openApp, confirmDialog, promptDialog,
                updateWindowContext: (winId, patch) => { updateWindowContext(winId, patch); scheduleSessionPersist(); }
            }));
        }
        if (appId === 'unkernel') {
            if (!window.UnkernelApp) {
                window.AuraDesktopModules.loadAppScript('unkernel').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.UnkernelApp.render === 'function') {
                return window.UnkernelApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t }));
            }
        }
        if (appId === 'storymaker') {
            if (!window.StorymakerApp) {
                window.AuraDesktopModules.loadAppScript('storymaker').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.StorymakerApp.render === 'function') {
                return window.StorymakerApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), openApp, confirmDialog,
                    chooseDialog: (title, message, choices) => modalDialog({ title, message, choices }),
                    registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                    isActive: () => state.activeWindowId === id
                }));
            }
        }
        if (appId === 'chibi-sensei') {
            if (!window.ChibiSenseiApp) {
                window.AuraDesktopModules.loadAppScript('chibi-sensei').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.ChibiSenseiApp.render === 'function') {
                return window.ChibiSenseiApp.render(contentEl(id), id, withDesktopFileDialogs(context, {
                    esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), openApp, confirmDialog, modalDialog,
                    setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                    isActive: () => state.activeWindowId === id
                }));
            }
        }
        if (appId === 'tresor') {
            if (!window.TresorApp) {
                window.AuraDesktopModules.loadAppScript('tresor').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.TresorApp.render(contentEl(id), id, { esc, t, openFileDialog: options => openDesktopFileDialog(Object.assign({ app: appId }, options || {})), registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; } });
        }
        if (appId === 'openscad') {
            if (!window.OpenSCADApp) {
                window.AuraDesktopModules.loadAppScript('openscad').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.OpenSCADApp.render === 'function') {
                return window.OpenSCADApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), openApp, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, updateWindowContext }));
            }
        }
        if (appId === 'launchpad') return renderLaunchpad(id);
        if (appId === 'software-store') {
            if (!window.SoftwareStoreApp) {
                window.AuraDesktopModules.loadAppScript('software-store').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.SoftwareStoreApp.render === 'function') {
                return window.SoftwareStoreApp.render(contentEl(id), id, Object.assign({}, context || {}, (state.windows.get(id) || {}).context || {}, { esc, api, t, iconMarkup, themeIconPath, notify: showDesktopNotification, loadBootstrap, openApp, setWindowMenus, clearWindowMenus, wireContextMenuBoundary }));
            }
        }
        if (appId === 'looper' && window.LooperApp && typeof window.LooperApp.render === 'function') {
            return window.LooperApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), loadBootstrap, updateWindowContext, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, promptDialog, confirmDialog }));
        }
        if (appId === 'cheater' && window.CheaterApp && typeof window.CheaterApp.render === 'function') {
            return window.CheaterApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), loadBootstrap, openApp, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, updateWindowContext }));
        }
        if (appId === 'camera') {
            if (!window.CameraApp) {
                window.AuraDesktopModules.loadAppScript('camera').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.CameraApp.render === 'function') return window.CameraApp.render(contentEl(id), id, Object.assign({}, context || {}, {esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), loadBootstrap, openApp, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary}));
        }
        if (appId === 'network-cameras') {
            if (!window.NetworkCamerasApp) {
                window.AuraDesktopModules.loadAppScript('network-cameras').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.NetworkCamerasApp.render === 'function') return window.NetworkCamerasApp.render(contentEl(id), id, Object.assign({}, context || {}, (state.windows.get(id) || {}).context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, openApp, confirmDialog, setWindowMenus, clearWindowMenus }));
        }
        if (appId === 'meshcore') {
            if (!window.MeshCoreApp) {
                window.AuraDesktopModules.loadAppScript('meshcore').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.MeshCoreApp.render(contentEl(id), id, Object.assign({}, context || {}, { t, readonly: desktopReadonly(), updateWindowContext: (windowId, patch) => { updateWindowContext(windowId, patch); scheduleSessionPersist(); } }));
        }
        if (appId === 'noisemaker') {
            if (!window.NoisemakerApp) {
                window.AuraDesktopModules.loadAppScript('noisemaker').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.NoisemakerApp.render === 'function') return window.NoisemakerApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, openApp, confirmDialog, setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary, readonly: desktopReadonly() }));
        }
if (appId === 'zipper') {
            if (!window.ZipperApp) {
                window.AuraDesktopModules.loadAppScript('zipper').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.ZipperApp.render === 'function') return window.ZipperApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, setWindowMenus, clearWindowMenus, wireContextMenuBoundary, promptDialog, openFileDialog: options => openDesktopFileDialog(Object.assign({ app: appId }, options || {})), openApp, loadBootstrap, fileOps: window.AuraDesktopFileOps }));
        }
if (appId === 'pixel') {
            if (!window.PixelApp) {
                window.AuraDesktopModules.loadAppScript('pixel').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.PixelApp.render === 'function') return window.PixelApp.render(contentEl(id), id, withDesktopFileDialogs(context, {
                esc, api, t, iconMarkup,
                notify: showDesktopNotification,
                readonly: desktopReadonly(),
                loadBootstrap,
                setWindowMenus,
                clearWindowMenus,
                wireContextMenuBoundary,
                promptDialog,
                modalDialog,
                openApp,
                registerSessionAction: registerWindowSessionAction,
                decideSessionAction: decideDesktopSessionAction,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); },
                fileOps: window.AuraDesktopFileOps
            }));
        }
        if (appId === 'startrader') {
            if (!window.StarTraderApp) {
                window.AuraDesktopModules.loadAppScript('startrader').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.StarTraderApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
            }));
        }
        if (appId === 'aura-saga') {
            if (!window.AuraSagaApp) {
                window.AuraDesktopModules.loadAppScript('aura-saga').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.AuraSagaApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
            }));
        }
        if (appId === 'beyond') {
            if (!window.BeyondApp) {
                window.AuraDesktopModules.loadAppScript('beyond').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.BeyondApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification,
                lang: String(window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase(),
                isActive: () => state.activeWindowId === id,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                focusWindow: winId => { if (state.windows.has(winId)) focusWindow(winId); }
            }));
        }
        if (appId === 'runenpfad') {
            if (!window.RunenpfadApp) {
                window.AuraDesktopModules.loadAppScript('runenpfad').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.RunenpfadApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, t, api,
                isActive: () => state.activeWindowId === id
            }));
        }
        if (appId === 'aura-drift') {
            if (!window.AuraDriftApp) {
                window.AuraDesktopModules.loadAppScript('aura-drift').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.AuraDriftApp.render === 'function') {
                return window.AuraDriftApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc, t, api, readonly: desktopReadonly(),
                    isActive: () => state.activeWindowId === id
                }));
            }
        }
        if (appId === 'galaxa-deluxe') {
            if (!window.GalaxaDeluxe) {
                window.AuraDesktopModules.loadAppScript('galaxa-deluxe').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.GalaxaDeluxe.render === 'function') return window.GalaxaDeluxe.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, isActive: () => state.activeWindowId === id }));
        }
        if (appId === 'voxel-territory') {
            if (!window.VoxelTerritoryApp) {
                window.AuraDesktopModules.loadAppScript(appId).then(() => {
                    if (contentEl(id)?.isConnected) renderAppContent(id, appId, context);
                }).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.VoxelTerritoryApp.render(contentEl(id), id, { ...context, t, isActive: () => state.activeWindowId === id });
        }
        if (appId === 'pinball') {
            if (!window.PinballApp) {
                window.AuraDesktopModules.loadAppScript('pinball').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.PinballApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, isActive: () => state.activeWindowId === id }));
        }
        if (appId === 'minigolf') {
            if (!window.MinigolfApp) {
                window.AuraDesktopModules.loadAppScript('minigolf').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.MinigolfApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, isActive: () => state.activeWindowId === id }));
        }
        if (appId === 'chess') {
            if (!window.ChessApp) {
                window.AuraDesktopModules.loadAppScript('chess').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.ChessApp.render === 'function') {
                return window.ChessApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, setWindowMenus, clearWindowMenus }));
            }
        }
        if (appId === 'system-world') {
            if (!window.SysWorldApp) {
                window.AuraDesktopModules.loadAppScript('system-world').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.SysWorldApp.render === 'function') {
                return window.SysWorldApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, readonly: desktopReadonly(), openApp, confirmDialog, notify: showDesktopNotification, setWindowMenus, clearWindowMenus }));
            }
        }
        if (appId === 'nasscad') {
            if (!window.NasscadApp) {
                window.AuraDesktopModules.loadAppScript('nasscad').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.NasscadApp.render === 'function') {
                return window.NasscadApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    workspaceEntry: appById('nasscad')?.metadata?.workspace_entry,
                    esc,
                    t,
                    desktopEmbedURL,
                    ensureDesktopEmbedHasContent,
                    makeSandboxedFrame
                }));
            }
        }
        if (appId === 'people') {
            if (!window.PeopleApp) {
                window.AuraDesktopModules.loadAppScript('people').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.PeopleApp.render === 'function') return window.PeopleApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, notify: showDesktopNotification, openApp }));
        }
        if (appId === 'mailer') {
            if (!window.MailerApp) {
                window.AuraDesktopModules.loadAppScript('mailer').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.MailerApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, api, t, iconMarkup, readonly: desktopReadonly(), openApp, confirmDialog, promptDialog, showContextMenu, notify: showDesktopNotification,
                registerWindowCleanup,
                providers: (state.bootstrap || {}).providers || [],
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                closeWindow
            }), context || {});
        }
        if (appId === 'detective') {
            if (!window.DetectiveApp) {
                window.AuraDesktopModules.loadAppScript('detective').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.DetectiveApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, readonly: desktopReadonly(), openApp, confirmDialog }));
        }
        if (appId === 'newspaper') {
            if (!window.NewspaperApp) {
                window.AuraDesktopModules.loadAppScript('newspaper').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.NewspaperApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, readonly: desktopReadonly(), confirmDialog }));
        }
        if (appId === 'tubewatch') {
            if (!window.TubeWatchApp) {
                window.AuraDesktopModules.loadAppScript('tubewatch').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.TubeWatchApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, readonly: desktopReadonly(), confirmDialog, showContextMenu }));
        }
        if (appId === 'bookshelf') {
            if (!window.BookshelfApp) {
                window.AuraDesktopModules.loadAppScript('bookshelf').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            const win = state.windows.get(id);
            return window.BookshelfApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, api, t, iconMarkup, readonly: desktopReadonly(), confirmDialog,
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const target = state.windows.get(winId); if (target) target.beforeClose = handler; },
                openApp
            }));
        }
        if (appId === 'local-wikipedia') {
            if (!window.LocalWikipediaApp) {
                window.AuraDesktopModules.loadAppScript('local-wikipedia').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.LocalWikipediaApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, openApp }));
        }
        if (appId === 'retro-games') {
            if (!window.RetroGamesApp) {
                window.AuraDesktopModules.loadAppScript('retro-games').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.RetroGamesApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, api, t, iconMarkup, openApp, showContextMenu }));
        }
        if (appId === 'homepage-studio') {
            if (!window.HomepageStudioApp) {
                window.AuraDesktopModules.loadAppScript('homepage-studio').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.HomepageStudioApp.render === 'function') return window.HomepageStudioApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, api, t, iconMarkup, notify: showDesktopNotification, readonly: desktopReadonly(), confirmDialog,
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction,
                setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; }
            }));
        }
        if (appId === 'game-maker-studio') {
            if (!window.GameMakerStudioApp) {
                window.AuraDesktopModules.loadAppScript('game-maker-studio').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.GameMakerStudioApp.render === 'function') {
                return window.GameMakerStudioApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc, api, t, iconMarkup, notify: showDesktopNotification,
                    readonly: desktopReadonly(), openApp, confirmDialog, promptDialog
                }));
            }
        }
        if (appId === 'forma-studio') {
            if (!window.FormaStudioApp) {
                window.AuraDesktopModules.loadAppScript(appId).then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            return window.FormaStudioApp.render(contentEl(id), id, {
                esc, api, t, iconMarkup, openApp, readonly: desktopReadonly(), confirmDialog, ...desktopFileDialogContext()
            });
        }
        if (appId === 'cyd-creator') {
            if (!window.CYDCreatorApp) {
                window.AuraDesktopModules.loadAppScript('cyd-creator').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.CYDCreatorApp.render === 'function') {
                return window.CYDCreatorApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                    esc, api, t, iconMarkup, notify: showDesktopNotification,
                    readonly: desktopReadonly(), openApp, confirmDialog,
                    registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                    isActive: () => state.activeWindowId === id
                }));
            }
        }
        if (appId === 'pet-picker') {
            if (!window.PetPickerApp) {
                window.AuraDesktopModules.loadAppScript('pet-picker').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                return;
            }
            if (typeof window.PetPickerApp.render === 'function') {
                return window.PetPickerApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t, api, notify: showDesktopNotification }));
            }
        }
        if (appId === 'easydrag' && window.EasyDragApp && typeof window.EasyDragApp.render === 'function') {
            return window.EasyDragApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, api, t, iconMarkup, notify: showDesktopNotification,
                readonly: desktopReadonly(), openApp, updateWindowContext,
                setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary,
                confirmDialog, promptDialog,
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                isActive: () => state.activeWindowId === id
            }));
        }
        if (appId === 'mission-control' && window.MissionControlApp && typeof window.MissionControlApp.render === 'function') {
            return window.MissionControlApp.render(contentEl(id), id, Object.assign({}, context || {}, {
                esc, api, t, iconMarkup, notify: showDesktopNotification,
                readonly: desktopReadonly(), loadBootstrap, updateWindowContext,
                setWindowMenus, clearWindowMenus, showContextMenu, wireContextMenuBoundary,
                confirmDialog, promptDialog, openApp,
                registerSessionAction: registerWindowSessionAction, decideSessionAction: decideDesktopSessionAction, setWindowBeforeClose: (winId, handler) => { const win = state.windows.get(winId); if (win) win.beforeClose = handler; },
                isActive: () => state.activeWindowId === id
            }));
        }
        return renderGeneratedApp(id, appId);
        } catch (err) { renderAppError(id, appId, err); return undefined; }
    }

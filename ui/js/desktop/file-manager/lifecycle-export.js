    /**
     * Navigate an existing file manager instance to a new path.
     * Called by main.js when the user double-clicks a folder shortcut on the desktop.
     */
    function navigateTo(windowId, path) {
        const instance = instanceForWindow(windowId);
        if (instance && instance.host) {
            setActiveInstance(instance);
            navigate(typeof path === 'object' ? path : localLocation(path));
        }
    }

    async function dropDesktopFiles(windowId, paths, destPath) {
        const instance = instanceForWindow(windowId);
        if (!instance || !instance.host) return false;
        setActiveInstance(instance);
        await moveDroppedDesktopFilesToFolder(paths, destPath == null ? fm.currentPath : destPath);
        return true;
    }

    async function refreshLocalInstances() {
        const pending = [...instances.values()];
        for (const instance of pending) {
            if (!isLiveInstance(instance) || isRemote(instance)) continue;
            const path = instance.currentPath;
            await withInstance(instance, () => navigate(path, false));
        }
    }

    async function refreshLocalFileMetadata(path, renameInput = null) {
        const target = normalizeFmPath(path);
        const slash = target.lastIndexOf('/');
        if (!target) return;
        const directory = slash < 0 ? '' : target.slice(0, slash);
        const matches = view => view && !isRemote(view) && normalizeFmPath(view.currentPath) === directory;
        const pending = [...instances.values()];
        let firstError = null;
        for (const instance of pending) {
            if (!isLiveInstance(instance) || typeof instance.callbacks?.api !== 'function') continue;
            if (!matches(instance) && ![instance.leftPane, instance.rightPane].some(matches)) continue;
            const refreshKey = directory;
            const navigationGeneration = instance.navigationGeneration;
            const paneGenerations = new Map(
                [instance.leftPane, instance.rightPane]
                    .filter(matches)
                    .map(pane => [pane, pane.navigationGeneration])
            );
            const refreshes = instance.fileMetadataRefreshes instanceof Map ? instance.fileMetadataRefreshes : new Map();
            const refreshToken = {};
            refreshes.set(refreshKey, refreshToken);
            instance.fileMetadataRefreshes = refreshes;
            let result;
            try {
                result = await instance.callbacks.api('/api/desktop/files?path=' + encodeURIComponent(directory));
            } catch (error) {
                if (instance.fileMetadataRefreshes?.get(refreshKey) === refreshToken) refreshes.delete(refreshKey);
                firstError ||= error;
                continue;
            }
            if (!isLiveInstance(instance) || instance.fileMetadataRefreshes?.get(refreshKey) !== refreshToken) continue;
            refreshes.delete(refreshKey);
            const currentMatches = matches(instance) && instance.navigationGeneration === navigationGeneration;
            const panes = [instance.leftPane, instance.rightPane].filter(pane => matches(pane) && pane.navigationGeneration === paneGenerations.get(pane));
            if (!currentMatches && !panes.length) continue;
            const files = Array.isArray(result.files) ? result.files : [];
            const filteredFor = query => {
                const normalizedQuery = String(query || '').trim().toLowerCase();
                return normalizedQuery ? files.filter(file => String(file.name || '').toLowerCase().includes(normalizedQuery)) : null;
            };
            const keepVisibleSelection = (selected, filtered) => {
                const visibleFiles = (filtered || files).filter(file => instance.showHidden || !String(file.name || '').startsWith('.'));
                const visiblePaths = new Set(visibleFiles.map(file => file.path));
                return new Set([...selected].filter(selectedPath => visiblePaths.has(selectedPath)));
            };
            for (const pane of panes) {
                pane.files = files;
                pane.filteredFiles = filteredFor(pane.searchQuery);
                pane.selectedPaths = keepVisibleSelection(pane.selectedPaths, pane.filteredFiles);
            }
            if (currentMatches) {
                instance.files = files;
                instance.filteredFiles = filteredFor(instance.searchQuery);
                instance.selectedPaths = keepVisibleSelection(instance.selectedPaths, instance.filteredFiles);
            }
            withInstance(instance, () => {
                refreshOpenPropertiesForFile(instance, directory, files);
                if (currentMatches) {
                    const visiblePaths = applyFilter();
                    const restore = renameInput && document.activeElement === renameInput && activeFileArea()?.contains(renameInput);
                    if (restore && visiblePaths.has(target)) {
                        instance.selectedPaths = new Set([target]);
                        instance.lastClickedPath = target;
                    }
                    renderFileContent(instance.activePane, true);
                    if (restore) focusFileItem(target);
                }
                for (const pane of panes) {
                    const side = pane === instance.leftPane ? 'left' : 'right';
                    if (side !== instance.activePane) renderFileContent(side, true);
                }
            });
        }
        if (firstError) throw firstError;
    }

    function dispose(windowId) {
        const instance = instanceForWindow(windowId);
        if (!instance) return;
        instance.splitResizeObserver?.disconnect();
        instance.splitResizeObserver = null;
        instance.fileHistoryUnsubscribe?.();
        instance.fileHistoryUnsubscribe = null;
        instance.disposed = true;
        instance.storageLifetime.abort();
        instance.storageNavigation?.abort();
        instance.storageBusy?.abort();
        instance.quickLookOverlay?.remove();
        document.removeEventListener('aurago:desktop-policy', instance.storagePolicyListener);
        instance.navigationGeneration++;
        if (instance.callbacks && typeof instance.callbacks.clearWindowMenus === 'function') {
            instance.callbacks.clearWindowMenus(windowId);
        }
        if (instance.callbacks && typeof instance.callbacks.closeContextMenu === 'function') {
            instance.callbacks.closeContextMenu();
        }
        if (instance.host) {
            instance.host.innerHTML = '';
            instance.host = null;
        }
        instances.delete(windowId);
        if (fm === instance) {
            const next = instances.values().next();
            fm = next.done ? createInstance() : next.value;
        }
    }

    // The central file picker edits the same favourites list; every open file manager reloads and redraws it.
    window.addEventListener('aurago:fm-favorites', () => {
        instances.forEach(instance => {
            if (!isLiveInstance(instance)) return;
            try {
                const stored = JSON.parse(localStorage.getItem('aurago.fm.favorites') || '[]');
                instance.favorites = Array.isArray(stored) ? stored : [];
            } catch (_) {
                instance.favorites = [];
            }
            withInstance(instance, renderAll);
        });
    });

    // Expose the module
    window.FileManager = { render, navigateTo, dropDesktopFiles, refreshLocalInstances, refreshLocalFileMetadata, dispose,
        storageReady: id => isLiveInstance(instanceForWindow(id)),
        transferStorage: (id, entries, destination, mode, clipboard) => {
            const instance = instanceForWindow(id);
            if (!instance || instance.callbacks.readonly) return Promise.resolve(false);
            return withInstance(instance, () => storageTransferSelection(instance, entries, destination || storageLocation(), mode, clipboard));
        }
    };
})();

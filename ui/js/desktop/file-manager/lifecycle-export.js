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
        if (!instance || !instance.host || isReadonly(instance)) return false;
        if (destPath != null && !isRemote(instance) && unavailableLocalDestination(instance, destPath)) return false;
        setActiveInstance(instance);
        await moveDroppedDesktopFilesToFolder(paths, destPath == null ? fm.currentPath : destPath);
        return true;
    }

    function localDirectoryKey(path) {
        const normalized = normalizeFmPath(path);
        return normalized === '.' ? '' : normalized;
    }

    function unavailableLocalDestination(instance, path) {
        if (!isLiveInstance(instance) || instance.callbacks?.readonly || instance.storagePolicy?.readonly) return true;
        const directory = localDirectoryKey(path);
        const view = [instance, instance.leftPane, instance.rightPane].find(
            pane => pane && !isRemote(pane) && localDirectoryKey(pane.currentPath) === directory
        );
        return view && (view.loading || view.loadFailed);
    }

    async function refreshLocalInstances() {
        const directories = new Set();
        for (const instance of instances.values()) {
            if (!isLiveInstance(instance)) continue;
            for (const view of [instance, instance.leftPane, instance.rightPane]) {
                if (view && !isRemote(view)) directories.add(localDirectoryKey(view.currentPath));
            }
        }
        for (const directory of directories) {
            await refreshLocalDirectory(directory, '', null, { clearOnFailure: true });
        }
    }

    async function refreshLocalFileMetadata(path, renameInput = null) {
        const target = normalizeFmPath(path);
        if (!target) return;
        const slash = target.lastIndexOf('/');
        const directory = slash < 0 ? '' : target.slice(0, slash);
        return refreshLocalDirectory(directory, target, renameInput);
    }

    async function refreshLocalDirectory(path, target = '', renameInput = null, { clearOnFailure = false } = {}) {
        const directory = localDirectoryKey(path);
        const matches = view => view && !isRemote(view) && localDirectoryKey(view.currentPath) === directory;
        const pending = [...instances.values()];
        let firstError = null;
        for (const instance of pending) {
            if (!isLiveInstance(instance) || typeof instance.callbacks?.api !== 'function') continue;
            if (!matches(instance) && ![instance.leftPane, instance.rightPane].some(matches)) continue;
            const refreshKey = directory;
            if (matches(instance) && instance.loading) {
                // Invalidate a listing requested before this change, even for the same path.
                instance.navigationGeneration++;
                const activePane = instance.splitViewEnabled ? instance[instance.activePane + 'Pane'] : null;
                if (matches(activePane)) activePane.navigationGeneration = instance.navigationGeneration;
            }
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
            let result, failure;
            try {
                result = await instance.callbacks.api('/api/desktop/files?path=' + encodeURIComponent(directory));
            } catch (error) {
                failure = error;
            }
            if (!isLiveInstance(instance) || instance.fileMetadataRefreshes?.get(refreshKey) !== refreshToken) continue;
            refreshes.delete(refreshKey);
            const panes = [instance.leftPane, instance.rightPane].filter(pane => matches(pane) && pane.navigationGeneration === paneGenerations.get(pane));
            const activePane = instance.splitViewEnabled ? instance[instance.activePane + 'Pane'] : null;
            // A pane switch changes the window generation, but the live filter belongs to the new active pane.
            const currentMatches = matches(instance) && (instance.navigationGeneration === navigationGeneration || panes.includes(activePane));
            if (!currentMatches && !panes.length) continue;
            if (failure && clearOnFailure) {
                // A move may have removed the folder itself. Do not leave stale entries actionable.
                withInstance(instance, () => showNotification({ type: 'error', message: t('desktop.fm.error_load') }));
                result = { files: [] };
            } else if (failure) {
                firstError ||= failure;
                withInstance(instance, () => {
                    const activeLoading = currentMatches && instance.loading;
                    if (activeLoading || panes.some(pane => pane.loading)) {
                        showNotification({ type: 'error', message: t('desktop.fm.error_load') });
                    }
                    if (activeLoading) {
                        instance.loading = false;
                        instance.loadFailed = true;
                        renderFileContent(instance.activePane, true);
                    }
                    for (const pane of panes) {
                        if (!pane.loading) continue;
                        pane.loading = false;
                        pane.loadFailed = true;
                        if (pane !== activePane) renderFileContent(pane === instance.leftPane ? 'left' : 'right', true);
                    }
                });
                continue;
            }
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
                pane.loading = false;
                pane.loadFailed = !!failure;
                pane.files = files;
                pane.filteredFiles = filteredFor(pane.searchQuery);
                pane.selectedPaths = keepVisibleSelection(pane.selectedPaths, pane.filteredFiles);
            }
            if (currentMatches) {
                instance.loading = false;
                instance.loadFailed = !!failure;
                instance.files = files;
                instance.filteredFiles = filteredFor(instance.searchQuery);
                instance.selectedPaths = keepVisibleSelection(instance.selectedPaths, instance.filteredFiles);
            }
            withInstance(instance, () => {
                refreshOpenPropertiesForFile(instance, directory, files);
                if (currentMatches) {
                    const visiblePaths = applyFilter();
                    const focusedPath = activeFileArea()?.contains(document.activeElement) && document.activeElement.dataset.path;
                    const restore = renameInput && document.activeElement === renameInput && activeFileArea()?.contains(renameInput);
                    if (restore && visiblePaths.has(target)) {
                        instance.selectedPaths = new Set([target]);
                        instance.lastClickedPath = target;
                    }
                    renderFileContent(instance.activePane, true);
                    if (restore) focusFileItem(target);
                    else if (focusedPath && visiblePaths.has(focusedPath)) focusFileItem(focusedPath);
                }
                for (const pane of panes) {
                    if (pane !== activePane) renderFileContent(pane === instance.leftPane ? 'left' : 'right', true);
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
        instance.quickLookOverlay?.close();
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
    window.FileManager = { render, navigateTo, dropDesktopFiles, refreshLocalInstances, refreshLocalFileMetadata, refreshLocalDirectory, dispose,
        storageReady: (id, target) => {
            const instance = instanceForWindow(id);
            if (!isLiveInstance(instance)) return false;
            if (target) {
                // A different navigation must never release a transfer waiting for this listing.
                target.signal ??= instance.storageNavigation?.signal;
                if (target.signal?.aborted || instance.loadFailed || isRemote(instance) ||
                    localDirectoryKey(instance.currentPath) !== localDirectoryKey(target.path)) {
                    target.cancelled = true;
                    return false;
                }
            }
            return !instance.loading && !instance.loadFailed;
        },
        transferStorage: (id, entries, destination, mode, clipboard) => {
            const instance = instanceForWindow(id);
            if (!instance || instance.callbacks.readonly || (!destination && isReadonly(instance))) return Promise.resolve(false);
            if (destination?.provider === 'local' && unavailableLocalDestination(instance, destination.path)) return Promise.resolve(false);
            return withInstance(instance, () => storageTransferSelection(instance, entries, destination || storageLocation(), mode, clipboard));
        }
    };
})();

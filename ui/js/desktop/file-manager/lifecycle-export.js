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

    function dispose(windowId) {
        const instance = instanceForWindow(windowId);
        if (!instance) return;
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
    window.FileManager = { render, navigateTo, dropDesktopFiles, refreshLocalInstances, dispose,
        storageReady: id => isLiveInstance(instanceForWindow(id)),
        transferStorage: (id, entries, destination, mode, clipboard) => {
            const instance = instanceForWindow(id);
            if (!instance || instance.callbacks.readonly) return Promise.resolve(false);
            return withInstance(instance, () => storageTransferSelection(instance, entries, destination || storageLocation(), mode, clipboard));
        }
    };
})();

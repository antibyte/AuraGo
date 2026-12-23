    // Quick Connect SFTP navigation state, bundled inside the Desktop shell IIFE
    // (scripts/build-ui-bundles.js). One navigator per open SFTP panel: a newer
    // listing aborts the older request, and the committed path and root change only
    // after a successful listing. root is 'home' or 'filesystem'; roots names the
    // ones the server offers for the device.
    function joinSFTPPath(dir, name) {
        const base = String(dir || '/');
        const leaf = String(name || '');
        return base === '/' ? '/' + leaf : base.replace(/\/+$/, '') + '/' + leaf;
    }

    function parentSFTPPath(dir) {
        const path = String(dir || '/');
        if (path === '/') return '/';
        return path.replace(/\/[^/]+\/?$/, '') || '/';
    }

    function createSFTPNavigator(listDirectory) {
        const nav = {
            path: '/', root: 'home', roots: [], uploadMax: 0, entries: [], backend: '', rootLabel: '',
            seq: 0, controller: null, loading: false, pending: null, disposed: false
        };
        nav.load = async function load(targetPath, targetRoot) {
            const root = targetRoot || nav.root;
            if (nav.disposed) return { status: 'disposed' };
            const seq = ++nav.seq;
            if (nav.controller) nav.controller.abort();
            const controller = new AbortController();
            nav.controller = controller;
            nav.loading = true;
            nav.pending = { path: targetPath, root };
            try {
                const resp = await listDirectory(targetPath, controller.signal, root);
                if (seq !== nav.seq || nav.disposed) return { status: 'stale' };
                const entries = Array.isArray(resp && resp.entries) ? resp.entries.slice() : [];
                entries.sort((a, b) => {
                    if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
                    return String(a.name).localeCompare(String(b.name));
                });
                nav.path = targetPath;
                nav.root = root;
                // Older servers send neither roots nor a limit.
                nav.roots = Array.isArray(resp && resp.roots) ? resp.roots.slice() : [];
                nav.uploadMax = Number(resp && resp.upload_max_bytes) || 0;
                nav.entries = entries;
                nav.backend = String((resp && resp.backend) || '');
                nav.rootLabel = String((resp && resp.root_label) || '');
                return { status: 'ok', path: targetPath, entries };
            } catch (error) {
                if (seq !== nav.seq || nav.disposed || (error && error.name === 'AbortError')) return { status: 'stale' };
                return { status: 'error', error };
            } finally {
                if (nav.controller === controller) {
                    nav.controller = null;
                    nav.loading = false;
                    nav.pending = null;
                }
            }
        };
        nav.dispose = function dispose() {
            nav.disposed = true;
            nav.seq += 1;
            if (nav.controller) nav.controller.abort();
            nav.controller = null;
            nav.loading = false;
            nav.pending = null;
            if (nav.dialogController) nav.dialogController.abort();
            nav.dialogController = null;
        };
        return nav;
    }

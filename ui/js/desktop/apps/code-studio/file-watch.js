    // Files on disk are newer than what the page knows: Aura, another app of the desktop or a command has written them. The way
    // in is only here, and what follows is one event that goes to every window on the workspace:
    //
    //   on('files-changed', ({ paths, gone }) => …)   paths: files, or folders with everything in them. Without paths it is not
    //                                                 known which: there may be many. gone: those of them that were deleted
    //   filesChangedOnDisk(paths, { gone, workspaceId })
    //                                                 for whoever has let the server write files. Without paths: many of them
    //
    // Whoever shows files or knows something about them listens, once. Nobody else listens to the server for it.

    const DISK_NEWS_MS = 150;     // what is written in one go is one event
    const diskNews = new Map();   // workspace -> { paths: Map(path -> gone), many }
    let diskNewsReaders = 0;

    function filesChangedOnDisk(paths = null, { gone = [], workspaceId = state.workspaceId } = {}) {
        const change = paths ? { paths: Array.from(new Set([...paths, ...gone].map(normalizeCodeStudioPath))).filter(path => path !== WORKSPACE_ROOT), gone: gone.map(normalizeCodeStudioPath) } : { gone: [] };
        if (paths && !change.paths.length) return;
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => emit('files-changed', change)));
    }

    // changes: [[path, gone]] in the order in which it happened, null for many files.
    function collectDiskNews(workspaceId, changes) {
        if (changes && !changes.length) return;
        if (!diskNews.has(workspaceId)) {
            diskNews.set(workspaceId, { paths: new Map(), many: false });
            setTimeout(() => {
                const { paths, many } = diskNews.get(workspaceId);
                diskNews.delete(workspaceId);
                filesChangedOnDisk(many ? null : Array.from(paths.keys()), { gone: many ? [] : Array.from(paths.keys()).filter(path => paths.get(path)), workspaceId });
            }, DISK_NEWS_MS);
        }
        const news = diskNews.get(workspaceId);
        if (changes) changes.forEach(([path, gone]) => news.paths.set(path, gone));
        else news.many = true;
    }

    // What the desktop says when files were written there, by its apps or by the tools of Aura. Its folder is the local workspace.
    // Most events are about something else, such as a new widget, and name no file.
    function desktopFileChanges({ operation = '', path, output_path, old_path, new_path, from, dest_path, moves }) {
        if (operation === 'undo_agent_turn' || operation.endsWith('_uncertain')) return null;
        const list = Array.isArray(moves) ? moves : [];
        const deleted = operation.startsWith('delete');
        const names = [
            ...[old_path, from, ...list.map(move => move.from)].map(name => [name, true]),
            ...[path, output_path, new_path, dest_path, ...list.map(move => move.path)].map(name => [name, deleted])
        ];
        return names.filter(([name]) => typeof name === 'string' && name.trim())
            .map(([name, gone]) => [normalizeCodeStudioPath(WORKSPACE_ROOT + '/' + name), gone]).filter(([name]) => name !== WORKSPACE_ROOT);
    }

    // code_studio_file_changed { workspace_id, path } comes from Aura's tool for a workspace. After a command it has no path.
    function hearDiskNews(raw) {
        const event = raw && raw.type === 'virtual_desktop_event' && raw.payload ? raw.payload : raw;
        const payload = event && event.payload;
        if (!payload) return;
        if (event.type === 'desktop_changed') collectDiskNews(WS_MODEL.LOCAL_ID, desktopFileChanges(payload));
        if (event.type !== 'code_studio_file_changed' || !payload.workspace_id) return;
        const path = payload.path ? normalizeCodeStudioPath(payload.path) : '';
        if (path) windowsOnWorkspace(payload.workspace_id).forEach(instance => runWithInstance(instance, () => noteAuraChange(path)));
        collectDiskNews(payload.workspace_id, path ? [[path, false]] : null);
    }

    // The desktop does not say who has written a file. What comes with Aura's own answer is hers.
    function noteAuraFiles(event) {
        if (!event || event.type !== 'desktop_changed' || !event.payload || state.workspaceId !== WS_MODEL.LOCAL_ID) return;
        (desktopFileChanges(event.payload) || []).forEach(([path, gone]) => { if (!gone) noteAuraChange(path); });
    }

    // One reader for the page, as long as there is a window.
    on('workspace', (_detail, instance) => {
        const sse = window.AuraSSE;
        if (instance.readsDiskNews || !sse) return;
        instance.readsDiskNews = true;
        diskNewsReaders += 1;
        if (diskNewsReaders === 1) sse.on('virtual_desktop_event', hearDiskNews);
        addDisposer(instance, () => {
            diskNewsReaders -= 1;
            if (!diskNewsReaders) sse.off('virtual_desktop_event', hearDiskNews);
        });
    });

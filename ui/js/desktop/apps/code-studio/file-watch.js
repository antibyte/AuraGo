    // Files on disk are others than the page knows: an action of the studio, Aura, another app of the desktop or a command has
    // written them. One event goes to every window on the workspace:
    //
    //   on('files-changed', ({ paths, gone, followed, head }) => …)
    //        paths      files, or folders with everything in them. Without paths it is not known which: there may be many
    //        gone       those of them that are not there any more
    //        followed   those that a rename or a move has brought there. What the page knows about them has moved along
    //        head       a Git command was it, so other commits may be checked out
    //   filesChangedOnDisk(paths, { gone, followed, head, workspaceId, only })
    //        for whoever has let the server write files, once for the whole action. only: this window and no other
    //   textsToRead(change)   the paths whose text may be another one, null for all
    //   treeIsRead()          resolves when the tree shows what the last event was about
    //
    // Whoever shows files or knows something about them listens, once, and nobody tells the parts one by one. A file that is
    // saved from its tab is the event file-save instead. Nobody else listens to the server for changes.

    const DISK_NEWS_MS = 150;     // what is written in one go is one event
    const diskNews = new Map();   // workspace -> { paths: Map(path -> gone), many }
    let diskNewsReaders = 0;

    function filesChangedOnDisk(paths = null, { gone = [], followed = [], head = false, only = null, workspaceId = (only || state).workspaceId } = {}) {
        const names = list => Array.from(new Set(list.map(normalizeCodeStudioPath))).filter(path => path !== WORKSPACE_ROOT);
        const change = paths ? { paths: names([...paths, ...gone]), gone: names(gone), followed: names(followed), head } : { gone: [], followed: [], head };
        if (paths && !change.paths.length) return;
        const windows = only ? [only].filter(isLiveInstance) : windowsOnWorkspace(workspaceId);
        windows.forEach(instance => runWithInstance(instance, () => emit('files-changed', change)));
    }

    function textsToRead({ paths, followed }) {
        return paths ? paths.filter(path => !followed.includes(path)) : null;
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

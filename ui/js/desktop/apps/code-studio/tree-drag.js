    // Dragging in the file tree: rows into another folder, and files and folders from the computer into the one under the
    // pointer. The folder that takes them is marked with everything in it; on a collapsed folder a short wait unfolds it.

    const TREE_DRAG_TYPE = 'application/x-aurago-code-studio';
    const TREE_UNFOLD_MS = 700;
    let treeDrag = null; // What is dragged from a tree: { workspaceId, entries }. The browser hides the data until the drop.

    function wireTreeDrag(scroller, host) {
        host.addEventListener('dragstart', bind(event => {
            const item = treeItemAt(event.target);
            if (!item || !item.entry || !state.treeView.view.canDrag) {
                event.preventDefault();
                return;
            }
            const entries = treeTargets(item);
            treeDrag = { workspaceId: state.workspaceId, entries };
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(TREE_DRAG_TYPE, JSON.stringify(entries.map(entry => entry.path)));
            const image = document.createElement('div');
            image.className = 'cs-tree-drag';
            image.innerHTML = `${entries.length === 1 && entries[0].type === 'file' ? fileBadge(entries[0].path) : csIcon(entries.length === 1 ? 'folder' : 'files', 14)}<span>${esc(entries.length === 1 ? entries[0].name : tr('codeStudio.chosenCount', '{{count}} chosen', { count: formatNumber(entries.length) }))}</span>`;
            studioRoot().append(image);
            event.dataTransfer.setDragImage(image, -12, 10);
            setTimeout(() => image.remove());
        }));
        host.addEventListener('dragend', bind(() => {
            treeDrag = null;
            markTreeDrop(null);
        }));
        scroller.addEventListener('dragover', bind(event => {
            const kind = treeDragKind(event);
            if (!kind) return;
            // Also where nothing can be dropped: the browser would open the file in place of the desktop.
            event.preventDefault();
            const folder = treeDropFolder(event);
            const refused = !canWrite() || (kind === 'rows' && (treeDrag.workspaceId !== state.workspaceId || !FILE_MOVES.movable(treeDrag.entries, folder).entries.length));
            event.dataTransfer.dropEffect = refused ? 'none' : kind === 'rows' ? 'move' : 'copy';
            markTreeDrop(refused ? null : folder);
            unfoldBelowPointer(refused && kind !== 'rows' ? null : treeItemAt(event.target));
        }));
        scroller.addEventListener('dragleave', bind(event => { if (!scroller.contains(event.relatedTarget)) markTreeDrop(null); }));
        scroller.addEventListener('drop', bind(event => {
            const kind = treeDragKind(event);
            if (!kind) return;
            event.preventDefault();
            const folder = treeDropFolder(event);
            const rows = treeDrag;
            treeDrag = null;
            markTreeDrop(null);
            if (!canWrite()) {
                flashStatus(unavailableReason('upload'), 5000);
                return;
            }
            if (kind === 'files') uploadDropped(event.dataTransfer, folder);
            else if (rows.workspaceId === state.workspaceId) movePaths(rows.entries, folder);
        }));
    }

    function treeDragKind(event) {
        const types = Array.from(event.dataTransfer ? event.dataTransfer.types : []);
        return treeDrag && types.includes(TREE_DRAG_TYPE) ? 'rows' : types.includes('Files') ? 'files' : '';
    }

    // The folder under the pointer. A file stands for the folder it is in, the space beside the rows for the whole tree.
    function treeDropFolder(event) {
        const item = treeItemAt(event.target);
        if (!item) return state.currentPath;
        const part = event.target.closest('[data-tree-part]');
        if (part) return part.dataset.treePart;
        return item.type === 'file' ? parentPath(item.path) : item.path;
    }

    function markTreeDrop(folder) {
        const { treeView } = state;
        if (!treeView) return;
        if (!folder) unfoldBelowPointer(null);
        if (treeView.tree.drop === folder) return;
        treeView.tree.drop = folder;
        treeView.scroller.classList.toggle('is-drop', folder === state.currentPath);
        drawTreeRows();
    }

    function unfoldBelowPointer(item) {
        const { treeView } = state;
        const path = item && item.type === 'directory' && !item.expanded ? item.path : '';
        if (treeView.unfoldPath === path) return;
        treeView.unfoldPath = path;
        clearTimeout(treeView.unfoldTimer);
        if (!path) return;
        treeView.unfoldTimer = setTimeout(bind(() => {
            const row = state.treeView === treeView && treeView.unfoldPath === path && TREE_MODEL.rowOfPath(treeView.rows, path);
            if (row && !row.expanded) toggleTreeFolder(path);
        }), TREE_UNFOLD_MS);
    }

    // The files of a drop, each with the way to it below what was dropped: [{ file, path }], and the folders that are empty.
    // The browser only names them while the event runs, so this has to be called in the event.
    function droppedFiles(transfer) {
        const entries = Array.from(transfer.items || []).filter(item => item.kind === 'file')
            .map(item => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null)).filter(Boolean);
        if (!entries.length) return Promise.resolve({ files: Array.from(transfer.files || [], file => ({ file, path: file.name })), folders: [], unread: [] });
        const found = { files: [], folders: [], unread: [] };
        const walk = async (entry, above) => {
            const path = above + entry.name;
            try {
                if (entry.isFile) {
                    found.files.push({ file: await new Promise((resolve, reject) => entry.file(resolve, reject)), path });
                    return;
                }
                const reader = entry.createReader();
                const inside = [];
                // The browser hands out a folder in pieces of 100 names.
                for (let some; !some || some.length;) {
                    some = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
                    inside.push(...some);
                }
                if (!inside.length) found.folders.push(path);
                for (const next of inside) await walk(next, path + '/');
            } catch (_) {
                found.unread.push({ path });
            }
        };
        return entries.reduce((before, entry) => before.then(() => walk(entry, '')), Promise.resolve()).then(() => found);
    }

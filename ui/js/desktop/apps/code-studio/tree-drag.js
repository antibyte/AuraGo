    // Dragging in the file tree: rows into another folder, and files and folders from the computer into the one under the
    // pointer. The folder that takes them is marked with everything in it; on a collapsed folder a short wait unfolds it.
    // With Ctrl, on a Mac with Option, the rows are copied. A word beside the pointer says what a drop would do.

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
            event.dataTransfer.effectAllowed = 'copyMove';
            event.dataTransfer.setData(TREE_DRAG_TYPE, JSON.stringify(entries.map(entry => entry.path)));
            const image = document.createElement('div');
            image.className = 'cs-tree-drag';
            image.innerHTML = `${entries.length === 1 && entries[0].type === 'file' ? fileBadge(entries[0].path) : csIcon(entries.length === 1 ? 'folder' : 'files', 14)}<span>${signHTML(entries.length === 1 ? entries[0].name : tr('codeStudio.chosenCount', '{{count}} chosen', { count: formatNumber(entries.length) }))}</span>`;
            studioRoot().append(image);
            event.dataTransfer.setDragImage(image, -12, 10);
            setTimeout(() => image.remove());
        }));
        host.addEventListener('dragend', bind(() => {
            treeDrag = null;
            endTreeDrop();
        }));
        scroller.addEventListener('dragover', bind(event => {
            const kind = treeDragKind(event);
            if (!kind) return;
            // Also where nothing can be dropped: the browser would open the file in place of the desktop.
            event.preventDefault();
            const folder = treeDropFolder(event);
            const { does, text } = treeDropPlan(kind, folder, treeDragCopies(event));
            const refused = !does;
            event.dataTransfer.dropEffect = does || 'none';
            markTreeDrop(refused ? null : folder);
            showDropWord(event, text, refused);
            unfoldBelowPointer(refused && kind !== 'rows' ? null : treeItemAt(event.target));
        }));
        scroller.addEventListener('dragleave', bind(event => { if (!scroller.contains(event.relatedTarget)) endTreeDrop(); }));
        scroller.addEventListener('drop', bind(event => {
            const kind = treeDragKind(event);
            if (!kind) return;
            event.preventDefault();
            const folder = treeDropFolder(event);
            const rows = treeDrag;
            const copies = treeDragCopies(event);
            const { does, text } = kind === 'rows' ? treeDropPlan(kind, folder, copies, rows) : treeDropPlan(kind, folder);
            treeDrag = null;
            endTreeDrop();
            if (!does) flashStatus(text, 5000);
            else if (kind === 'files') uploadDropped(event.dataTransfer, folder);
            else if (copies) copyPaths(rows.entries, folder);
            else movePaths(rows.entries, folder);
        }));
    }

    const treeDragCopies = event => (studioKeyboard().mac ? event.altKey : event.ctrlKey);

    // What a drop on the folder does: 'move', 'copy' or '' for nothing, and the word for it.
    function treeDropPlan(kind, folder, copies = false, drag = treeDrag) {
        const to = { folder: folderLabel(folder) };
        const no = text => ({ does: '', text });
        if (!canWrite()) return no(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
        if (kind === 'files') return { does: 'copy', text: tr('codeStudio.dropUpload', 'Upload to {{folder}}', to) };
        if (drag.workspaceId !== state.workspaceId) return no(tr('codeStudio.dropElsewhere', 'This is from another workspace. Download it there and upload it here.'));
        const { reason, entries } = (copies ? FILE_MOVES.copyable : FILE_MOVES.movable)(drag.entries, folder);
        if (reason === 'inside') return no(copies ? tr('codeStudio.copyInside', 'A folder cannot be copied into itself.') : tr('codeStudio.moveInside', 'A folder cannot be moved into itself.'));
        const key = studioKeyboard().mac ? '⌥' : shortcutWords().Ctrl;
        if (reason === 'same') return no(tr('codeStudio.dropSame', 'It is here already. With {{key}} you duplicate it.', { key }));
        if (copies) return { does: 'copy', text: entries.every(entry => entry.beside) ? tr('codeStudio.duplicate', 'Duplicate') : tr('codeStudio.dropCopy', 'Copy to {{folder}}', to) };
        return { does: 'move', text: tr('codeStudio.dropMove', 'Move to {{folder}} (copy with {{key}})', { ...to, key }) };
    }

    // Beside the pointer, below what is dragged, and always inside the window.
    function showDropWord(event, text, refused) {
        const root = studioRoot();
        let word = root.querySelector(':scope > .cs-drop-word');
        if (!word) {
            word = document.createElement('div');
            word.className = 'cs-drop-word';
            word.setAttribute('aria-hidden', 'true');
            root.append(word);
        }
        setText(word, text);
        word.classList.toggle('is-refused', refused);
        const box = root.getBoundingClientRect();
        const left = Math.min(event.clientX - box.left + 12, box.width - word.offsetWidth - 8);
        const top = Math.min(event.clientY - box.top + 24, box.height - word.offsetHeight - 8);
        word.style.transform = `translate(${Math.max(8, Math.round(left))}px, ${Math.max(8, Math.round(top))}px)`;
    }

    function endTreeDrop() {
        markTreeDrop(null);
        const word = studioRoot() && studioRoot().querySelector(':scope > .cs-drop-word');
        if (word) word.remove();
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

    // Cutting, copying and pasting in the file tree, and the commands for it. What was cut or copied is known to every window:
    // it can be pasted in another one, as long as that shows the same workspace. What was cut looks so until it is pasted or
    // given up with Escape.

    let treeClipboard = null; // { workspaceId, workspace, cut, entries }

    function drawAllTrees() {
        instances.forEach(instance => { if (isLiveInstance(instance)) runWithInstance(instance, drawTreeRows); });
    }

    // Of a row: 'top' for what was cut, 'inside' for what goes with its folder, '' for the rest.
    function cutInTree(item) {
        if (!treeClipboard || !treeClipboard.cut || treeClipboard.workspaceId !== state.workspaceId) return '';
        const entry = treeClipboard.entries.find(one => FILE_MOVES.isWithin(item.path, one.path));
        return !entry ? '' : item.parts.some(part => part.path === entry.path) ? 'top' : 'inside';
    }

    function takeIntoClipboard(entries, cut) {
        if (!entries.length || !mayChangeFiles()) return;
        treeClipboard = { workspaceId: state.workspaceId, workspace: workspaceDisplayLabel(), cut, entries };
        const names = fileNames(entries);
        flashStatus(cut ? tr('codeStudio.cutReady', 'Go to a folder and paste: {{names}}', { names }) : tr('codeStudio.copyReady', 'Copied. Go to a folder and paste: {{names}}', { names }), 6000);
        drawAllTrees();
    }

    // Answers false when nothing is cut.
    function giveUpCut() {
        if (!treeClipboard || !treeClipboard.cut || treeClipboard.workspaceId !== state.workspaceId) return false;
        treeClipboard = null;
        drawAllTrees();
        return true;
    }

    // Why nothing can be pasted here, '' when it can.
    function pasteReason() {
        if (!treeClipboard) return tr('codeStudio.nothingToPaste', 'Cut or copy something in the file tree first.');
        if (treeClipboard.workspaceId === state.workspaceId) return '';
        return tr('codeStudio.pasteElsewhere', 'This comes from another workspace ({{workspace}}): {{names}}. Download it there and upload it here.', { names: fileNames(treeClipboard.entries, 1), workspace: treeClipboard.workspace });
    }

    async function pasteTreeFiles(folder) {
        const reason = pasteReason();
        if (reason) {
            flashStatus(reason, 6000);
            return undefined;
        }
        const clipboard = treeClipboard;
        const { cut, entries } = clipboard;
        flashStatus(''); // It still says that a folder has to be chosen.
        if (!cut) return copyPaths(entries, folder);
        if (!mayChangeFiles()) return undefined;
        // Without a move it stays cut: another job is still running, or the user did not want to replace what is there.
        const moved = await movePaths(entries, folder);
        if (!moved || treeClipboard !== clipboard) return undefined;
        treeClipboard = null;
        drawAllTrees();
        return undefined;
    }

    // What was cut or copied got another path, or is gone.
    function clipboardPathMoved(workspaceId, from, to) {
        if (!treeClipboard || treeClipboard.workspaceId !== workspaceId) return;
        treeClipboard.entries = treeClipboard.entries.map(entry => {
            const path = FILE_MOVES.movedPath(entry.path, from, to);
            return path === entry.path ? entry : { ...entry, path, name: baseName(path) };
        });
    }

    on('files-changed', ({ gone }) => {
        if (!gone.length || !treeClipboard || treeClipboard.workspaceId !== state.workspaceId) return;
        treeClipboard.entries = treeClipboard.entries.filter(entry => !gone.some(path => FILE_MOVES.isWithin(entry.path, path)));
        if (!treeClipboard.entries.length) treeClipboard = null;
    });

    /* ---- For the menus ---- */

    function treePasteItems(folder) {
        if (!treeClipboard) return [];
        const names = fileNames(treeClipboard.entries, 1);
        const reason = pasteReason();
        const label = reason ? tr('codeStudio.paste', 'Paste') : treeClipboard.cut ? tr('codeStudio.pasteHere', 'Move here: {{names}}', { names }) : tr('codeStudio.pasteCopy', 'Copy here: {{names}}', { names });
        return [treeMenuItem('tree-paste', label, 'paste', () => pasteTreeFiles(folder), { shortcut: 'Ctrl+V', disabled: !!reason, reason })];
    }

    function treeClipboardItems(targets) {
        return [
            treeMenuItem('tree-cut', tr('codeStudio.cut', 'Cut'), 'cut', () => takeIntoClipboard(targets, true), { shortcut: 'Ctrl+X' }),
            treeMenuItem('tree-copy', tr('desktop.copy', 'Copy'), 'copy', () => takeIntoClipboard(targets, false), { shortcut: 'Ctrl+C' }),
            treeMenuItem('tree-duplicate', tr('codeStudio.duplicate', 'Duplicate'), 'duplicate', () => duplicatePaths(targets), { shortcut: 'Shift+Alt+Down' })
        ];
    }

    // A finger has no Ctrl and no Shift. It adds one row after the other to those that are chosen.
    function treeChoiceItems(item) {
        if (TREE_HOVER.matches) return [];
        const { list } = state.treeView;
        const label = list.isChosen(item) && list.chosen.length > 1 ? tr('codeStudio.chooseLess', 'Take out of the choice') : tr('codeStudio.chooseMore', 'Choose as well');
        return [treeMenuItem('choose', label, 'check', () => {
            if (!list.isChosen(item) || list.chosen.length > 1) list.toggle(item);
            drawTreeRows();
            flashStatus(tr('codeStudio.chosenCount', '{{count}} chosen', { count: formatNumber(list.chosen.length) }), 3000);
        })];
    }

    /* ---- As commands: for the menu "Edit" and the command search ---- */

    // The row the keyboard is on or was on last.
    function treeCommandRow() {
        const { treeView } = state;
        return treeView && viewIsVisible('files') ? treeView.rows[treeView.list.active] || null : null;
    }

    // With the others that are chosen.
    function commandEntries() {
        const row = treeCommandRow();
        return row && row.entry ? treeTargets(row) : [];
    }

    function pasteFolder() {
        const row = treeCommandRow();
        return !row ? targetDirectory() : row.type === 'file' ? parentPath(row.path) : row.path;
    }

    function nothingInTree() { return tr('codeStudio.treeChooseFirst', 'Choose something in the file tree first.'); }

    registerStudioCommands('file', [
        ['tree-cut', () => tr('codeStudio.cutFiles', 'Cut files'), {
            icon: 'cut', writes: true, why: () => nothingInTree(), when: () => commandEntries().length > 0, run: () => takeIntoClipboard(commandEntries(), true)
        }],
        ['tree-copy', () => tr('codeStudio.copyFiles', 'Copy files'), {
            icon: 'copy', writes: true, why: () => nothingInTree(), when: () => commandEntries().length > 0, run: () => takeIntoClipboard(commandEntries(), false)
        }],
        ['tree-paste', () => tr('codeStudio.pasteFiles', 'Paste files'), { icon: 'paste', writes: true, why: () => pasteReason(), when: () => !pasteReason(), run: () => pasteTreeFiles(pasteFolder()) }],
        ['tree-duplicate', () => tr('codeStudio.duplicateFiles', 'Duplicate files'), {
            icon: 'duplicate', writes: true, why: () => nothingInTree(), when: () => commandEntries().length > 0, run: () => duplicatePaths(commandEntries())
        }],
        ['tree-download', () => tr('codeStudio.downloadFiles', 'Download files'), {
            icon: 'download', why: () => nothingInTree(), when: () => commandEntries().length > 0, run: () => downloadEntries(commandEntries())
        }]
    ]);

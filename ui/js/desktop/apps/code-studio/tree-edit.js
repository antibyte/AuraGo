    // Typing a name in the file tree: a new file, a new folder or another name for something, right where it stands. Enter or a
    // click elsewhere takes the name, Escape leaves everything as it was. What is wrong with a name is said below the field.
    //
    //   askTreeName({ type, folder })         a new file ('file') or folder ('directory') in the folder
    //   askTreeName({ path, type })           another name
    // Both take save(text, edit) => promise. The field stays open while it runs, and when it fails, with the reason. save() sets
    // edit.saved before it reads the folder again, so the new row takes the place of the field. Resolves with what save()
    // returned, or with null when the user gave up.

    async function askTreeName({ path = '', folder = '', type, taken, save }) {
        const target = state;
        showView('files');
        if (!target.treeView) return null;
        cancelTreeEdit();
        const same = sameWorkspace(target);
        const from = target.treeView.rows[target.treeView.list.active];
        if (folder) {
            if (fileTree().query) setTreeFilter('');
            if (folder !== target.currentPath) {
                await revealInTree(folder + '/-');
                if (!same()) return null;
            }
        } else if (!TREE_MODEL.rowOfPath(target.treeView.rows, path)) {
            await revealInTree(path);
            if (!same()) return null;
        }
        return runWithInstance(target, () => {
            const row = path && TREE_MODEL.rowOfPath(state.treeView.rows, path);
            if (path && !row) return null;
            return new Promise(resolve => {
                const at = path ? row.parts.findIndex(part => part.path === path) : -1;
                const beside = (from, to) => (path ? row.parts.slice(from, to).map(part => part.name) : []);
                const before = path ? baseName(path) : '';
                const edit = { path, folder, type, key: path ? row.key : 'draft', before, value: before, busy: false, saved: false, back: from ? from.path : '', taken, save, resolve };
                // Folders that share the row stay readable around the field.
                edit.around = [beside(0, at).map(name => name + '/').join(''), beside(at + 1).map(name => '/' + name).join('')];
                fileTree().edit = edit;
                renderTree();
                state.treeView.list.reveal(edit.key);
                const field = treeField();
                if (!field) {
                    endTreeEdit(edit, null);
                    return;
                }
                field.focus({ preventScroll: true });
                field.setSelectionRange(0, FILE_MOVES.endingAt(edit.value, type === 'directory'));
            });
        });
    }

    function treeField() {
        return state.treeView ? state.treeView.host.querySelector('[data-tree-name]') : null;
    }

    // One field lives as long as its row does. A new drawing of the tree leaves it alone.
    function mountTreeField(row, label, edit) {
        const name = edit.path ? tr('codeStudio.newName', 'New name') : edit.type === 'directory' ? tr('codeStudio.newFolderName', 'Name of the new folder') : tr('codeStudio.newFileName', 'Name of the new file');
        const [prefix, suffix] = edit.around.map(text => text && `<span>${esc(text)}</span>`);
        label.innerHTML = `${prefix}<input class="cs-tree-field" data-tree-name type="text" value="${esc(edit.value)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="${esc(name)}">${suffix}<span class="cs-tree-field-error" role="alert"></span>`;
        const input = label.querySelector('input');
        const showBadge = () => { if (edit.type !== 'directory') drawTreeBadge(row, input.value); };
        showBadge();
        // The keys belong to the text. The list would take the arrows, and the window its shortcuts.
        input.addEventListener('keydown', bind(event => {
            event.stopPropagation();
            if (event.isComposing) return;
            if (event.key === 'Enter') {
                event.preventDefault();
                submitTreeEdit(edit, input);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                if (!edit.busy) endTreeEdit(edit, null, true);
            }
        }));
        input.addEventListener('input', bind(() => {
            edit.value = input.value;
            showBadge();
            showTreeNameError(input, treeNameProblem(edit, false));
        }));
        // Going somewhere else takes a good name and drops a bad one. A look at another window is not going somewhere else, and
        // neither is a list that draws its rows again: the browser reports that as blur too, in the middle of the drawing.
        const leave = bind(() => {
            if (edit.busy || !input.isConnected || input === document.activeElement || !document.hasFocus() || fileTree().edit !== edit) return;
            if (treeNameProblem(edit, true) || edit.value.trim() === edit.before) endTreeEdit(edit, null);
            else submitTreeEdit(edit, input);
        });
        input.addEventListener('blur', () => setTimeout(leave));
    }

    function drawTreeDraft(row, item) {
        const { edit } = fileTree();
        if (row.csDrawn === item.draft) return;
        row.csDrawn = item.draft;
        const folder = item.draft === 'directory';
        row.innerHTML = `<span class="cs-tree-twisty">${folder ? csIcon('chevron-right', 12) : ''}</span>${folder ? '' : '<span class="cs-tree-badge"></span>'}<span class="cs-file-name cs-row-label"></span>`;
        mountTreeField(row, row.querySelector('.cs-file-name'), edit);
    }

    // What is wrong with the text, in words. strict: also that there is none yet.
    function treeNameProblem(edit, strict) {
        switch (FILE_MOVES.checkName(edit.value, { before: edit.before, taken: edit.taken })) {
            case 'empty': return strict || edit.value.trim() ? tr('codeStudio.nameEmpty', 'A part of the name is missing.') : '';
            case 'dots': return tr('codeStudio.nameDots', '"." and ".." are no names.');
            case 'sign': return tr('codeStudio.nameSign', 'This character does not work in a name.');
            case 'long': return tr('codeStudio.nameLong', 'This name is too long.');
            case 'exists': return tr('codeStudio.nameTaken', '{{name}} is already there.', { name: edit.value.trim() });
            default: return '';
        }
    }

    function showTreeNameError(input, text) {
        const box = input.parentElement && input.parentElement.querySelector('.cs-tree-field-error');
        if (!box) return;
        setText(box, text);
        setAttribute(input, 'aria-invalid', text ? 'true' : null);
        if (!text) return;
        // Below the field, or above it when the tree ends there.
        box.style.setProperty('--cs-field-left', input.offsetLeft + 'px');
        const area = state.treeView.scroller.getBoundingClientRect();
        box.classList.toggle('is-above', input.getBoundingClientRect().bottom + box.offsetHeight + 6 > area.bottom);
    }

    async function submitTreeEdit(edit, input) {
        const target = state;
        if (edit.busy) return;
        const text = edit.value.trim();
        if (!text || text === edit.before) {
            endTreeEdit(edit, null, true);
            return;
        }
        const problem = treeNameProblem(edit, true);
        if (problem) {
            showTreeNameError(input, problem);
            return;
        }
        const focused = document.activeElement === input;
        const row = input.closest('[data-row]');
        const busy = on => {
            edit.busy = on;
            input.readOnly = on;
            setAttribute(row, 'aria-busy', on ? 'true' : null);
        };
        busy(true);
        let result;
        try {
            result = await edit.save(text, edit);
        } catch (err) {
            if (!isLiveInstance(target)) return;
            runWithInstance(target, () => {
                busy(false);
                if (fileTree().edit !== edit || !input.isConnected) {
                    endTreeEdit(edit, null);
                    const changed = err.code === 'workspace_changed';
                    if (edit.saved || (changed && err.sent)) return; // It is done. Whoever did it has said so.
                    showNotice({ text: tr('codeStudio.nothingChanged', 'Nothing was changed'), detail: changed ? tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.') : fileErrorText(err), tone: 'danger' });
                    return;
                }
                showTreeNameError(input, fileErrorText(err));
                if (document.activeElement !== input) input.focus({ preventScroll: true });
            });
            return;
        }
        if (isLiveInstance(target)) runWithInstance(target, () => endTreeEdit(edit, result, focused));
    }

    // back: the keyboard returns to the row it came from.
    function endTreeEdit(edit, result, back = false) {
        const tree = fileTree();
        if (tree.edit === edit) {
            tree.edit = null;
            renderTree();
            if (back && state.treeView) {
                if (result && result.path) focusTreeRow(result.path);
                else if (!focusTreeRow(edit.path || edit.back)) focusTree();
            }
        }
        edit.resolve(result);
    }

    function cancelTreeEdit() {
        const { edit } = fileTree();
        if (edit && !edit.busy) endTreeEdit(edit, null);
    }

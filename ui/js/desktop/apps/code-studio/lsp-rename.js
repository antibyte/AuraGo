    // Rename a symbol (F2 in the editor; F2 in the file tree still renames files): a small box at the symbol, then the preview
    // of lsp-apply.js.

    async function lspActRename(view) {
        const target = state;
        const ctx = lspActContext(view);
        if (!ctx) return;
        if (!canWrite(target)) {
            flashStatus(lspActReadOnlyText());
            return;
        }
        const client = await lspActClient(target, ctx.language);
        if (!client || !view.dom.isConnected) return;
        const capabilities = client.serverCapabilities || null;
        const provider = capabilities ? capabilities.renameProvider : true;
        if (!provider) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspCannotRename', 'This symbol cannot be renamed.')));
            return;
        }
        const doc = view.state.doc;
        const head = view.state.selection.main.head;
        const position = CodeStudioLSPProtocol.offsetToPosition(doc, head);
        const word = view.state.wordAt(head);
        let range = word ? { from: word.from, to: word.to } : null;
        let current = word ? doc.sliceString(word.from, word.to) : '';
        if (typeof provider === 'object' && provider.prepareProvider) {
            let prepared;
            try {
                prepared = await lspActRequest(target, ctx.language, 'textDocument/prepareRename', { textDocument: { uri: ctx.uri }, position });
            } catch (err) {
                if (isLiveInstance(target)) runWithInstance(target, () => lspActReportError(err));
                return;
            }
            if (!isLiveInstance(target) || view.state.doc !== doc) return;
            if (!prepared) {
                runWithInstance(target, () => flashStatus(tr('codeStudio.lspCannotRename', 'This symbol cannot be renamed.')));
                return;
            }
            // prepareRename answers a Range, { range, placeholder } or { defaultBehavior: true } (keep the word).
            const preparedRange = prepared.range && prepared.range.start ? prepared.range : (prepared.start && prepared.end ? prepared : null);
            if (preparedRange) {
                range = { from: lspActOffset(doc, preparedRange.start), to: lspActOffset(doc, preparedRange.end) };
                current = typeof prepared.placeholder === 'string' ? prepared.placeholder : doc.sliceString(range.from, range.to);
            }
        }
        if (!range || !current) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspNoSymbol', 'There is no symbol at the cursor.')));
            return;
        }
        const newName = await runWithInstance(target, () => lspActRenameInput(target, view, range.from, current));
        if (!newName || newName === current || !isLiveInstance(target) || !view.dom.isConnected || view.state.doc !== doc) return;
        const docsBefore = runWithInstance(target, lspActCaptureDocs);
        runWithInstance(target, () => flashStatus(tr('codeStudio.lspWorking', 'Waiting for the language server...'), LSP_ACT_TIMEOUT_MS));
        let edit;
        try {
            edit = await lspActRequest(target, ctx.language, 'textDocument/rename', { textDocument: { uri: ctx.uri }, position, newName });
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => lspActReportError(err));
            return;
        }
        if (!isLiveInstance(target)) return;
        lspActClearStatus(target);
        if (!edit) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspNoChanges', 'Nothing to change.')));
            return;
        }
        await runWithInstance(target, () => lspActApplyWorkspaceEdit(target, edit, {
            mode: 'rename',
            title: tr('codeStudio.lspPreviewRename', 'Rename {{from}} to {{to}}', { from: current, to: newName }),
            originPath: ctx.path,
            docsBefore,
            focusView: view
        }));
    }

    // The new name goes into a small box at the symbol: Enter renames, Escape or a click elsewhere cancels.
    // Resolves to the trimmed name or null.
    function lspActRenameInput(target, view, pos, value) {
        return new Promise(resolve => {
            const label = tr('codeStudio.lspRenameLabel', 'New name');
            let result = null;
            const box = openPopover(lspActAnchor(view, pos),
                `<input type="text" class="cs-field" value="${esc(value)}" aria-label="${esc(label)}" title="${esc(label)}" autocomplete="off" spellcheck="false" autocapitalize="off" enterkeyhint="done">`,
                { className: 'cs-lsp-rename-box', label, gap: 4, focus: 'input', returnFocus: view.contentDOM, onClose: () => resolve(result) });
            const input = box.body.querySelector('input');
            input.select();
            input.addEventListener('keydown', event => {
                if (event.isComposing || event.key !== 'Enter') return;
                event.preventDefault();
                event.stopPropagation();
                result = input.value.trim() || null;
                box.close();
            });
        });
    }

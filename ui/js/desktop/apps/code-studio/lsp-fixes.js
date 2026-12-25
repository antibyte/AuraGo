    // Quick fixes (Ctrl+. and the light bulb of the gutter): what the server offers for the line.

    // LSP diagnostics of one line for the codeAction context. A problem that kept the server's own diagnostic
    // (problem.lsp, see the contract notes) sends it unchanged; otherwise the diagnostic is rebuilt from the problem.
    function lspActLineDiagnostics(path, doc, lineNumber) {
        return problemsForFile(path)
            .filter(problem => LSP_ACT_SOURCES.has(problem.source))
            .filter(problem => {
                const range = problem.lsp && problem.lsp.range;
                const first = range && range.start ? range.start.line + 1 : problem.line;
                const last = range && range.end ? range.end.line + 1 : first;
                return first <= lineNumber && lineNumber <= last;
            })
            .map(problem => lspActProblemDiagnostic(problem, doc));
    }

    function lspActProblemDiagnostic(problem, doc) {
        const raw = problem.lsp;
        if (raw && raw.range && raw.range.start && raw.range.end && typeof raw.message === 'string') return raw;
        const line = Math.max(0, (Number(problem.line) || 1) - 1);
        const text = line < doc.lines ? doc.line(line + 1).text : '';
        const character = Math.min(Math.max(0, (Number(problem.column) || 1) - 1), text.length);
        const word = /^[\p{L}\p{N}_$]+/u.exec(text.slice(character));
        const end = { line, character: Math.min(text.length, character + (word ? word[0].length : 1)) };
        const diagnostic = { range: { start: { line, character }, end }, severity: LSP_ACT_SEVERITY[problem.severity] || 1, message: String(problem.message || '') };
        if (problem.code !== undefined && problem.code !== null && problem.code !== '') diagnostic.code = problem.code;
        return diagnostic;
    }

    // Commands and code actions in one list: preferred actions first, then quick fixes, other actions, refactorings and
    // source actions, each group in the server's order.
    function lspActNormalizeActions(result) {
        const rank = kind => {
            if (kind === 'quickfix' || kind.startsWith('quickfix.')) return 0;
            if (kind.startsWith('refactor')) return 2;
            if (kind.startsWith('source')) return 3;
            return 1;
        };
        return (Array.isArray(result) ? result : [])
            .filter(item => item && typeof item.title === 'string' && item.title.trim())
            .map((item, index) => {
                const command = typeof item.command === 'string';
                return {
                    raw: item,
                    command,
                    title: item.title,
                    kind: command ? '' : String(item.kind || ''),
                    preferred: !command && item.isPreferred === true,
                    disabled: !command && item.disabled ? String(item.disabled.reason || item.title) : '',
                    index
                };
            })
            .sort((a, b) => (Number(b.preferred) - Number(a.preferred)) || (rank(a.kind) - rank(b.kind)) || (a.index - b.index));
    }

    // wholeLine: the lightbulb asks for the whole line; Ctrl+. asks for the selection.
    async function lspActQuickFixes(view, pos, wholeLine) {
        const target = state;
        const ctx = lspActContext(view);
        if (!ctx) return;
        if (!canWrite(target)) {
            flashStatus(lspActReadOnlyText());
            return;
        }
        const client = await lspActClient(target, ctx.language);
        if (!view.dom.isConnected) return;
        const doc = view.state.doc;
        const line = doc.lineAt(Math.min(Math.max(0, pos), doc.length));
        // Without an answer of the server there may still be a way on. It stands alone in the menu then.
        const offerAura = () => {
            if (isLiveInstance(target) && view.dom.isConnected && lineFixItems(view, line.number).length) lspActShowFixMenu(target, view, line.from, [], line.number);
        };
        if (!client) {
            runWithInstance(target, offerAura);
            return;
        }
        const selection = view.state.selection.main;
        const from = wholeLine ? line.from : selection.from;
        const to = wholeLine ? line.to : selection.to;
        const range = { start: CodeStudioLSPProtocol.offsetToPosition(doc, from), end: CodeStudioLSPProtocol.offsetToPosition(doc, to) };
        const diagnostics = runWithInstance(target, () => lspActLineDiagnostics(ctx.path, doc, line.number));
        const docsBefore = runWithInstance(target, lspActCaptureDocs);
        runWithInstance(target, () => flashStatus(tr('codeStudio.lspWorking', 'Waiting for the language server…'), LSP_ACT_TIMEOUT_MS));
        let result;
        try {
            result = await lspActRequest(target, ctx.language, 'textDocument/codeAction', {
                textDocument: { uri: ctx.uri },
                range,
                context: { diagnostics, triggerKind: 1 }
            });
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => { lspActReportError(err); offerAura(); });
            return;
        }
        if (!isLiveInstance(target)) return;
        lspActClearStatus(target);
        const actions = lspActNormalizeActions(result);
        if (!actions.length) {
            runWithInstance(target, () => { flashStatus(tr('codeStudio.lspQuickFixNone', 'No quick fixes available here.')); offerAura(); });
            return;
        }
        if (!view.dom.isConnected) return;
        const again = () => lspActStart(view, () => lspActQuickFixes(view, wholeLine ? pos : view.state.selection.main.head, wholeLine));
        const run = Object.assign({}, ctx, { client, view, docsBefore, again });
        runWithInstance(target, () => lspActShowFixMenu(target, view, wholeLine ? line.from : selection.head, actions, line.number, action => {
            let pending;
            try {
                pending = runWithInstance(target, () => lspActRunCodeAction(target, run, action));
            } catch (err) {
                pending = Promise.reject(err);
            }
            Promise.resolve(pending).catch(err => {
                if (isLiveInstance(target)) runWithInstance(target, () => lspActReportError(err));
            });
        }));
    }

    // The quick-fix menu at the cursor. What Aura offers for the line stands at its end.
    function lspActShowFixMenu(target, view, pos, actions, line, onPick) {
        const shown = actions.slice(0, LSP_ACT_MAX_MENU);
        const isFix = action => !action.kind || /^quickfix/.test(action.kind);
        const entry = action => ({ label: action.title, icon: isFix(action) ? 'quick-fix' : 'edit', disabled: !!action.disabled, reason: action.disabled || '', run: () => onPick(action) });
        const fixes = shown.filter(isFix);
        const others = shown.filter(action => !isFix(action));
        const items = [...fixes.map(entry), ...(fixes.length && others.length ? [{ type: 'separator' }] : []), ...others.map(entry)];
        if (actions.length > LSP_ACT_MAX_MENU) items.push({ type: 'separator' }, { label: lspActMoreText(actions.length - LSP_ACT_MAX_MENU), disabled: true });
        const own = lineFixItems(view, line);
        if (own.length) items.push(...(items.length ? [{ type: 'separator' }] : []), ...own);
        openMenu(lspActAnchor(view, pos), items, { className: 'cs-lsp-fix-menu', label: tr('codeStudio.lspQuickFix', 'Quick Fix…'), gap: 2, enter: true, returnFocus: view.contentDOM });
    }

    // A code action applies its edit first and then runs its command, as the protocol orders it. A plain command goes
    // straight to workspace/executeCommand; the server answers with workspace/applyEdit when it changes files.
    async function lspActRunCodeAction(target, ctx, action) {
        if (!isLiveInstance(target)) return;
        if (action.command) {
            await lspActExecuteCommand(target, ctx.language, action.raw);
            return;
        }
        let item = action.raw;
        const provider = ctx.client && ctx.client.serverCapabilities ? ctx.client.serverCapabilities.codeActionProvider : null;
        if (!item.edit && !item.command && item.data !== undefined && provider && typeof provider === 'object' && provider.resolveProvider) {
            if (!lspActWritable(target)) return;
            try {
                item = (await lspActWithCommand(target, ctx.language, () => lspActRequest(target, ctx.language, 'codeAction/resolve', item))) || item;
            } catch (err) {
                if (isLiveInstance(target)) runWithInstance(target, () => lspActReportError(err));
                return;
            }
            if (!isLiveInstance(target)) return;
        }
        const command = item.command && typeof item.command.command === 'string' ? item.command : null;
        if (!item.edit && !command) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspNoChanges', 'Nothing to change.')));
            return;
        }
        if (item.edit) {
            const outcome = await runWithInstance(target, () => lspActApplyWorkspaceEdit(target, item.edit, {
                mode: 'fix',
                title: item.title,
                originPath: ctx.path,
                docsBefore: ctx.docsBefore,
                focusView: ctx.view,
                again: ctx.again
            }));
            if (!outcome.applied) return;
        }
        if (command) await lspActExecuteCommand(target, ctx.language, command);
    }

    // Read-only is checked again right before a command or resolve goes out; the menu may have been built earlier.
    function lspActWritable(target) {
        if (!isLiveInstance(target)) return false;
        if (canWrite(target)) return true;
        runWithInstance(target, () => flashStatus(lspActReadOnlyText()));
        return false;
    }

    // Runs a request the user started from the quick-fix menu. While it is in flight a workspace/applyEdit of that
    // language counts as solicited (lspActServerApplyEdit); the open buffers are captured for its stale check.
    async function lspActWithCommand(target, language, request) {
        const mark = { language, docs: runWithInstance(target, lspActCaptureDocs) };
        target.lspActCommandDocs = mark;
        try {
            return await request();
        } finally {
            if (target.lspActCommandDocs === mark) target.lspActCommandDocs = null;
        }
    }

    async function lspActExecuteCommand(target, language, command) {
        if (!lspActWritable(target)) return;
        const before = target.lspActServerEdits || 0;
        const params = { command: command.command };
        if (Array.isArray(command.arguments)) params.arguments = command.arguments;
        try {
            await lspActWithCommand(target, language, () => lspActRequest(target, language, 'workspace/executeCommand', params));
        } catch (err) {
            // While the server waits for a previewed workspace/applyEdit the command itself may time out; that edit
            // reports its own result.
            if (!isLiveInstance(target) || (lspActIsTimeout(err) && (target.lspActServerEdits || 0) !== before)) return;
            runWithInstance(target, () => lspActReportError(err));
        }
    }

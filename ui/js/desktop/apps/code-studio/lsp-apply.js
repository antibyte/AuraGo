    // Changes that a language server sends, for a rename or a quick fix: first a dialog that lists the files, then one applier.
    // Open tabs change in their editor as one step that can be undone and stay unsaved; closed files are read and written
    // through the file API. The pure helpers are in lsp-edits.js.

    // Lists the files of an edit with their change counts before anything is applied, and after Apply the files that
    // failed. Mounted on the body like the other Code Studio dialogs; Escape and the backdrop cancel the preview.
    // options: { title, files, skipped } for the preview, or { title, result: { summary, note, failures } }.
    // Returns { decision, showResult, close }; decision resolves to true on Apply.
    function lspActDialog(target, options) {
        const settings = options || {};
        const title = settings.title
            ? (settings.server ? tr('codeStudio.lspPreviewServerAsks', 'Language server asks to: {{title}}', { title: settings.title }) : settings.title)
            : tr('codeStudio.lspPreviewTitle', 'Apply these changes?');
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop';
        document.body.appendChild(overlay);
        const releaseFocus = trapDialogFocus(overlay);
        let mode = 'preview';
        let closed = false;
        let unregister = () => {};
        let resolveDecision = () => {};
        const decision = new Promise(resolve => { resolveDecision = resolve; });
        const onKey = event => {
            if (event.key !== 'Escape' || mode === 'busy') return;
            event.preventDefault();
            event.stopPropagation();
            close();
        };
        function close() {
            if (closed) return;
            closed = true;
            resolveDecision(false);
            unregister();
            overlay.removeEventListener('keydown', onKey);
            overlay.remove();
            releaseFocus();
        }
        const list = (items, className, max) => {
            if (!items.length) return '';
            const limit = max || items.length;
            const more = items.length > limit ? `<li class="cs-lsp-dialog-more">${esc(lspActMoreText(items.length - limit))}</li>` : '';
            return `<ul class="${className}">${items.slice(0, limit).map(text => `<li>${esc(text)}</li>`).join('')}${more}</ul>`;
        };
        const frame = (body, actions) => `<div class="cs-modal cs-lsp-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
            <h3 class="cs-lsp-dialog-title" title="${esc(title)}">${esc(title)}</h3>
            ${body}
            <div class="cs-modal-actions">${actions}</div>
        </div>`;
        function showPreview() {
            const files = settings.files || [];
            const skipped = settings.skipped || [];
            const total = files.reduce((sum, file) => sum + file.count, 0);
            const rows = files.slice(0, LSP_ACT_MAX_DIALOG_FILES).map(file => {
                const open = runWithInstance(target, () => !!lspActOpenTab(file.path));
                const where = open
                    ? tr('codeStudio.lspPreviewOpenTab', 'open tab, stays unsaved')
                    : tr('codeStudio.lspPreviewDisk', 'written to disk');
                return `<li><span class="cs-lsp-dialog-path" title="${esc(file.path)}">${esc(searchResultLabel(file.path))}</span><em class="cs-replace-count">${esc(file.count)}</em><span class="cs-lsp-dialog-where${open ? ' is-open' : ''}">${esc(where)}</span></li>`;
            }).join('') + (files.length > LSP_ACT_MAX_DIALOG_FILES
                ? `<li class="cs-lsp-dialog-more">${esc(lspActMoreText(files.length - LSP_ACT_MAX_DIALOG_FILES))}</li>`
                : '');
            const skippedPart = skipped.length
                ? `<p class="cs-lsp-dialog-note">${esc(tr('codeStudio.lspPreviewSkipped', 'These parts are not applied:'))}</p>${list(skipped, 'cs-lsp-dialog-skipped', LSP_ACT_MAX_DIALOG_SKIPPED)}`
                : '';
            overlay.innerHTML = frame(
                `<p class="cs-lsp-dialog-summary">${esc(countedText('codeStudio.lspPreviewSummary', ['1 change in 1 file', '{{count}} changes in 1 file', '{{count}} changes in {{files}} files'], total, files.length))}</p><ul class="cs-lsp-dialog-files">${rows}</ul>${skippedPart}`,
                `<button type="button" class="cs-btn" data-lsp-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button><button type="button" class="cs-btn is-primary" data-lsp-apply><span>${esc(tr('codeStudio.lspPreviewApply', 'Apply'))}</span></button>`
            );
            overlay.querySelector('[data-lsp-cancel]').addEventListener('click', close);
            const apply = overlay.querySelector('[data-lsp-apply]');
            apply.addEventListener('click', () => {
                mode = 'busy';
                overlay.querySelectorAll('button').forEach(button => { button.disabled = true; });
                resolveDecision(true);
            });
            // Cancel is the default: a dialog that appears while the user types must not apply on a stray Enter.
            overlay.querySelector('[data-lsp-cancel]').focus();
        }
        function showResult(result) {
            if (closed) return;
            mode = 'result';
            const failures = result.failures || [];
            const failedPart = failures.length
                ? `<p class="cs-lsp-dialog-note is-error">${esc(tr('codeStudio.lspResultFailed', 'These files were not changed:'))}</p>${list(failures, 'cs-lsp-dialog-skipped')}`
                : '';
            overlay.innerHTML = frame(
                `<p class="cs-lsp-dialog-summary">${esc(result.summary || '')}</p>${result.note ? `<p class="cs-lsp-dialog-note">${esc(result.note)}</p>` : ''}${failedPart}`,
                `<button type="button" class="cs-btn is-primary" data-lsp-close><span>${esc(tr('desktop.close', 'Close'))}</span></button>`
            );
            const button = overlay.querySelector('[data-lsp-close]');
            button.addEventListener('click', close);
            button.focus();
        }
        runWithInstance(target, () => { unregister = registerDisposer(close); });
        overlay.addEventListener('keydown', onKey);
        overlay.addEventListener('mousedown', event => {
            if (event.target === overlay && mode !== 'busy') close();
        });
        if (settings.result) showResult(settings.result);
        else showPreview();
        return { decision, showResult, close };
    }

    // --- WorkspaceEdit applier ---

    // Applies a WorkspaceEdit. options: { mode: 'rename' | 'fix' | 'server', title, originPath, docsBefore, focusView }.
    // A rename always shows the preview. Other edits show it when they touch another file than originPath (the file
    // the user is in) or carry parts that cannot be applied. A server edit applies directly only with allowDirect
    // (a command the user started is in flight). Resolves to { applied, cancelled, reason }.
    async function lspActApplyWorkspaceEdit(target, edit, options) {
        const settings = options || {};
        if (!canWrite(target)) {
            if (isLiveInstance(target)) runWithInstance(target, () => flashStatus(lspActReadOnlyText()));
            return { applied: false, reason: 'Code Studio is read-only.' };
        }
        if (target.lspActBusy) {
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspWorking', 'Waiting for the language server…')));
            return { applied: false, reason: 'Another edit is being applied.' };
        }
        const here = sameWorkspace(target);
        const plan = CodeStudioLSPEdits.workspaceEditToFileChanges(edit);
        const skipped = plan.skipped.map(lspActSkipMessage);
        if (!plan.files.length) {
            if (skipped.length) {
                runWithInstance(target, () => lspActDialog(target, { title: settings.title, server: settings.mode === 'server', result: {
                    summary: tr('codeStudio.lspResultNone', 'Nothing was changed.'),
                    failures: skipped
                } }));
                return { applied: false, reason: 'The edit only contains changes that cannot be applied.' };
            }
            runWithInstance(target, () => flashStatus(tr('codeStudio.lspNoChanges', 'Nothing to change.')));
            return { applied: true };
        }
        const direct = settings.mode !== 'rename' && (settings.mode !== 'server' || settings.allowDirect === true) && !skipped.length && plan.files.length === 1
            && !!settings.originPath && plan.files[0].path === settings.originPath;
        target.lspActBusy = true;
        let dialog = null;
        let report;
        try {
            if (!direct) {
                dialog = runWithInstance(target, () => lspActDialog(target, { title: settings.title, server: settings.mode === 'server', files: plan.files, skipped }));
                const confirmed = await dialog.decision;
                if (!confirmed || !canWrite(target)) {
                    dialog.close();
                    if (confirmed && isLiveInstance(target)) runWithInstance(target, () => flashStatus(lspActReadOnlyText()));
                    return { applied: false, cancelled: true, reason: 'The user cancelled the edit.' };
                }
            }
            report = await lspActApplyFiles(target, plan.files, settings, here);
        } finally {
            target.lspActBusy = false;
        }
        report.failures = skipped.concat(report.failures);
        if (!here()) report.written = []; // They are not files of the workspace the window shows now.
        if (isLiveInstance(target)) runWithInstance(target, () => lspActFinish(target, report, settings, dialog));
        else if (dialog) dialog.close();
        return report.failures.length ? { applied: false, reason: report.failures.join('\n') } : { applied: true };
    }

    // Files one after the other: one file's failure never stops the others, and what was applied stays applied. Only a change
    // of the workspace stops the rest.
    async function lspActApplyFiles(target, files, settings, here) {
        const report = { count: 0, files: 0, buffers: 0, written: [], failures: [] };
        for (const file of files) {
            const label = searchResultLabel(file.path);
            if (!here()) {
                report.failures.push(lspActMovedText(label));
                continue;
            }
            let outcome;
            try {
                outcome = await lspActApplyFile(target, file, label, settings, here);
            } catch (err) {
                outcome = { ok: false, message: lspActFailure(label, err) };
            }
            if (outcome.ok) {
                report.count += file.count;
                report.files += 1;
                if (outcome.buffer) report.buffers += 1;
                else report.written.push(file.path);
            } else {
                report.failures.push(outcome.message);
            }
        }
        return report;
    }

    function lspActMovedText(label) {
        return label + ': ' + tr('codeStudio.workspaceChanged', 'The workspace was changed in the meantime, so this was not carried out.');
    }

    // An open tab takes the change in its buffer. A closed file is read, changed and written back; the server refuses the
    // write when something else changed the file in between.
    async function lspActApplyFile(target, file, label, settings, here) {
        const open = runWithInstance(target, () => lspActOpenTab(file.path));
        if (open) return runWithInstance(target, () => lspActApplyToTab(open, file, label, settings));
        let read;
        try {
            read = await runAsyncStep(target, () => apiClient.file(file.path));
        } catch (err) {
            return { ok: false, message: lspActFailure(label, err) };
        }
        if (!here()) return { ok: false, message: lspActMovedText(label) };
        // A tab opened while the file was read takes the change in its buffer instead.
        const opened = runWithInstance(target, () => lspActOpenTab(file.path));
        if (opened) return runWithInstance(target, () => lspActApplyToTab(opened, file, label, settings));
        // Text with U+FFFD is not valid UTF-8; writing it back would corrupt the file.
        const disk = DOC.splitDiskText(read && read.content);
        if (!read || read.binary === true || disk.text.includes(LSP_ACT_INVALID_TEXT)) {
            return { ok: false, message: tr('codeStudio.replaceSkippedEncoding', '{{path}}: not plain UTF-8 text, skipped', { path: label }) };
        }
        let next;
        try {
            next = DOC.joinDiskText(CodeStudioLSPEdits.planTextEdits(disk.text, file.batches).text, disk.eol);
        } catch (err) {
            return { ok: false, message: lspActFailure(label, err) };
        }
        if (!canWrite(target)) return { ok: false, message: label + ': ' + lspActReadOnlyText() };
        try {
            await runAsyncStep(target, () => putFile(file.path, next, typeof read.sha === 'string' ? read.sha : undefined));
        } catch (err) {
            if (DOC.saveErrorKind(err) === 'file_changed') return { ok: false, message: tr('codeStudio.lspFailStale', '{{path}}: changed while the language server was working', { path: label }) };
            return { ok: false, message: lspActFailure(label, err) };
        }
        // A tab opened after the write re-reads the file while its buffer is untouched.
        const late = here() ? runWithInstance(target, () => lspActOpenTab(file.path)) : null;
        if (late) await reloadCleanTabFromDisk(target, late);
        return { ok: true, buffer: false };
    }

    // Open files change in their buffer and stay unsaved.
    // - A live editor gets one transaction: one undo step that never joins typing. A split of the same file follows
    //   through its linked view, so the change is dispatched once, on tab.view.
    // - The textarea fallback takes the new text.
    // - A tab without a live editor changes its saved editor state, which the next render restores together with the
    //   undo history. With unsaved changes it is refused: the server may have computed the edit on the saved file.
    function lspActApplyToTab(tab, file, label, settings) {
        if (!canWrite()) return { ok: false, message: label + ': ' + lspActReadOnlyText() };
        const stale = { ok: false, message: tr('codeStudio.lspFailStale', '{{path}}: changed while the language server was working', { path: label }) };
        if (tab.pathMutation) return stale;
        if (settings.docsBefore && settings.docsBefore.has(tab) && !lspActSameDoc(settings.docsBefore.get(tab), lspActDocKey(tab))) return stale;
        try {
            const view = lspActLiveView(tab);
            if (view && view.state && view.state.doc) {
                const plan = CodeStudioLSPEdits.planTextEdits(view.state.doc.toString(), file.batches);
                if (plan.steps.length) view.dispatch(...lspActSpecs(plan.steps));
                return { ok: true, buffer: true };
            }
            if (view && typeof view.setValue === 'function') {
                view.setValue(CodeStudioLSPEdits.planTextEdits(view.getValue(), file.batches).text);
                return { ok: true, buffer: true };
            }
            if (tab.modified) {
                return { ok: false, message: tr('codeStudio.lspFailHiddenUnsaved', '{{path}}: unsaved changes in a hidden tab; save it and try again', { path: label }) };
            }
            const snapshot = tab.editorSnapshot && tab.editorSnapshot.state && tab.editorSnapshot.state.doc ? tab.editorSnapshot : null;
            const plan = CodeStudioLSPEdits.planTextEdits(snapshot ? snapshot.state.doc.toString() : String(tab.content || ''), file.batches);
            if (snapshot && plan.steps.length) snapshot.state = snapshot.state.update(...lspActSpecs(plan.steps)).state;
            updateTabContent(tab, plan.text);
            return { ok: true, buffer: true };
        } catch (err) {
            return { ok: false, message: lspActFailure(label, err) };
        }
    }

    // Transaction specs for the steps of planTextEdits: later steps refer to the text the earlier ones produced.
    function lspActSpecs(steps) {
        const cm = state.cmModule;
        return steps.map((changes, index) => {
            const spec = { changes, userEvent: 'input.lsp' };
            if (index > 0) spec.sequential = true;
            else if (cm && cm.isolateHistory) spec.annotations = cm.isolateHistory.of('full');
            return spec;
        });
    }

    function lspActFinish(target, report, settings, dialog) {
        if (report.written.length) {
            lspNotifyFilesChanged(report.written.map(path => ({ path, type: 2 })));
            scheduleGitRefresh();
        }
        renderTabs();
        renderStatus();
        const summary = !report.count ? tr('codeStudio.lspResultNone', 'Nothing was changed.')
            : countedText('codeStudio.lspResultSummary', ['Applied 1 change in 1 file.', 'Applied {{count}} changes in 1 file.', 'Applied {{count}} changes in {{files}} files.'], report.count, report.files);
        const note = report.buffers && report.files > 1
            ? countedText('codeStudio.replaceUnsavedNote', ['1 open file was changed in the editor and is not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.'], report.buffers, 0)
            : '';
        if (report.failures.length) {
            const result = { summary, note, failures: report.failures };
            if (dialog) dialog.showResult(result);
            else lspActDialog(target, { title: settings.title, server: settings.mode === 'server', result });
            return;
        }
        if (dialog) dialog.close();
        flashStatus(note ? summary + ' ' + note : summary);
        const view = settings.focusView;
        if (view && view.dom && view.dom.isConnected) view.focus();
    }

    // --- Server-sent workspace/applyEdit ---

    // gopls and typescript-language-server send workspace/applyEdit while they run a command. Only while a command the
    // user picked is in flight (lspActCommandDocs) and for a single-file edit of the active file may it apply without
    // a preview; it then runs the stale check against the buffers captured when the command started. Any other
    // request is unsolicited and always previews. Cancelling an unsolicited preview pauses such requests for 30 s.
    async function lspActServerApplyEdit(language, params) {
        const target = isLiveInstance(state) ? state : currentInstance();
        if (!target) return { applied: false, failureReason: 'Code Studio is not open.' };
        const command = target.lspActCommandDocs && target.lspActCommandDocs.language === language ? target.lspActCommandDocs : null;
        if (!command) {
            const until = target.lspActRefusedUntil && target.lspActRefusedUntil[language];
            if (until && Date.now() < until) return { applied: false, failureReason: 'refused: recently cancelled' };
        }
        target.lspActServerEdits = (target.lspActServerEdits || 0) + 1;
        const origin = runWithInstance(target, () => {
            const tab = activeTab();
            return isSourceTab(tab) ? tab.path : '';
        });
        const title = params && typeof params.label === 'string' && params.label.trim() ? lspActCapText(params.label.trim(), LSP_ACT_MAX_LABEL) : '';
        const docsBefore = command ? command.docs : runWithInstance(target, lspActCaptureDocs);
        const outcome = await runWithInstance(target, () => lspActApplyWorkspaceEdit(target, params && params.edit, {
            mode: 'server',
            title,
            originPath: origin,
            docsBefore,
            allowDirect: !!command
        }));
        if (!command && outcome.cancelled) {
            target.lspActRefusedUntil = Object.assign({}, target.lspActRefusedUntil, { [language]: Date.now() + LSP_ACT_REFUSE_MS });
        }
        return outcome.applied ? { applied: true } : { applied: false, failureReason: outcome.reason || 'The edit was not applied.' };
    }

    lspOnServerRequest('workspace/applyEdit', lspActServerApplyEdit);

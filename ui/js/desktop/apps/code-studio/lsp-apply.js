    // Changes that a language server sends, for a rename or a quick fix: first a dialog that lists the files, then one applier.
    // Open tabs change in their editor as one step that can be undone and stay unsaved; closed files are read and written
    // through the file API. All of them, or none when one is not the version any more that the change was worked out for, see
    // lsp-versions.js. The pure helpers are in lsp-edits.js.

    // Lists the files of an edit with their change counts before anything is applied, those that have changed since, and after
    // Apply the files that failed. It lies over its window like the other dialogs; Escape and the backdrop cancel the preview.
    // options: { title, files, skipped, moved, again } for the preview, or { title, result: { summary, note, failures } }.
    // Returns { decision, showMoved, showResult, close, isClosed }; decision resolves to true on Apply, to 'again' when the user wants
    // the change worked out anew. showMoved(moved) shows the preview once more and returns the next decision.
    function lspActDialog(target, options) {
        const settings = options || {};
        const title = settings.title
            ? (settings.server ? tr('codeStudio.lspPreviewServerAsks', 'Language server asks to: {{title}}', { title: settings.title }) : settings.title)
            : tr('codeStudio.lspPreviewTitle', 'Apply these changes?');
        const overlay = document.createElement('div');
        overlay.className = 'cs-modal-backdrop';
        // Cancel is the default: a dialog that appears while the user types must not apply on a stray Enter.
        const layer = runWithInstance(target, () => mountDialogLayer(overlay, () => overlay.querySelector('[data-lsp-cancel], [data-lsp-close]')));
        let mode = 'preview';
        let closed = false;
        let unregister = () => {};
        let resolveDecision = () => {};
        const nextDecision = () => new Promise(resolve => { resolveDecision = resolve; });
        const decision = nextDecision();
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
            target.questions.delete(close);
            overlay.removeEventListener('keydown', onKey);
            layer.release();
        }
        const list = (items, className, max) => {
            if (!items.length) return '';
            const limit = max || items.length;
            const more = items.length > limit ? `<li class="cs-lsp-dialog-more">${esc(lspActMoreText(items.length - limit))}</li>` : '';
            return `<ul class="${className}">${items.slice(0, limit).map(text => `<li>${signHTML(text)}</li>`).join('')}${more}</ul>`;
        };
        const frame = (body, actions) => `<div class="cs-modal cs-lsp-dialog" role="dialog" aria-modal="true" aria-label="${esc(signName(title))}">
            <h3 class="cs-lsp-dialog-title" title="${esc(signName(title))}">${signHTML(title)}</h3>
            ${body}
            <div class="cs-modal-actions">${actions}</div>
        </div>`;
        // moved: files that are something else now. Then there is nothing to apply, only to begin again.
        function showPreview(moved) {
            const files = settings.files || [];
            const unfit = new Map(moved.map(({ file, why }) => [file.path, why]));
            const skipped = settings.skipped || [];
            const total = files.reduce((sum, file) => sum + file.count, 0);
            const rows = files.slice().sort((a, b) => unfit.has(b.path) - unfit.has(a.path)).slice(0, LSP_ACT_MAX_DIALOG_FILES).map(file => {
                const open = runWithInstance(target, () => !!lspActOpenTab(file.path));
                const where = unfit.has(file.path) ? (unfit.get(file.path) === 'unsaved' ? tr('codeStudio.lspMovedUnsaved', 'not saved yet') : tr('codeStudio.lspMovedFile', 'changed since'))
                    : open ? tr('codeStudio.lspPreviewOpenTab', 'open tab, stays unsaved')
                    : tr('codeStudio.lspPreviewDisk', 'written to disk');
                return `<li${unfit.has(file.path) ? ' class="is-moved"' : ''}><span class="cs-lsp-dialog-path" title="${esc(signName(file.path))}">${signHTML(searchResultLabel(file.path))}</span><em class="cs-replace-count">${esc(file.count)}</em><span class="cs-lsp-dialog-where${open ? ' is-open' : ''}">${esc(where)}</span></li>`;
            }).join('') + (files.length > LSP_ACT_MAX_DIALOG_FILES
                ? `<li class="cs-lsp-dialog-more">${esc(lspActMoreText(files.length - LSP_ACT_MAX_DIALOG_FILES))}</li>`
                : '');
            const skippedPart = skipped.length
                ? `<p class="cs-lsp-dialog-note">${esc(tr('codeStudio.lspPreviewSkipped', 'These parts are not applied:'))}</p>${list(skipped, 'cs-lsp-dialog-skipped', LSP_ACT_MAX_DIALOG_SKIPPED)}`
                : '';
            const movedPart = moved.length ? `<p class="cs-lsp-dialog-note is-moved" role="alert">${csIcon('warning', 14)}<span>${esc(lspActMovedNote(moved, !!settings.again))}</span></p>` : '';
            const saves = moved.some(({ why }) => why === 'unsaved');
            const go = !moved.length ? `<button type="button" class="cs-btn is-primary" data-lsp-apply><span>${esc(tr('codeStudio.lspPreviewApply', 'Apply'))}</span></button>`
                : !settings.again ? ''
                : `<button type="button" class="cs-btn is-primary" data-lsp-again>${csIcon('refresh', 14)}<span>${esc(saves ? tr('codeStudio.lspAgainSave', 'Save and work out again') : tr('codeStudio.lspAgain', 'Work out again'))}</span></button>`;
            overlay.innerHTML = frame(
                `${movedPart}<p class="cs-lsp-dialog-summary">${esc(countedText('codeStudio.lspPreviewSummary', ['1 change in 1 file', '{{count}} changes in 1 file', '{{count}} changes in {{files}} files'], total, files.length))}</p><ul class="cs-lsp-dialog-files">${rows}</ul>${skippedPart}`,
                `<button type="button" class="cs-btn" data-lsp-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>${go}`
            );
            overlay.querySelector('[data-lsp-cancel]').addEventListener('click', close);
            const agree = (hook, answer) => {
                const button = overlay.querySelector(hook);
                if (button) button.addEventListener('click', () => {
                    mode = 'busy';
                    overlay.querySelectorAll('button').forEach(item => { item.disabled = true; });
                    resolveDecision(answer);
                });
            };
            agree('[data-lsp-apply]', true);
            agree('[data-lsp-again]', 'again');
            layer.focus();
        }
        function showMoved(moved) {
            if (closed) return Promise.resolve(false);
            mode = 'preview';
            const next = nextDecision();
            showPreview(moved);
            return next;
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
            overlay.querySelector('[data-lsp-close]').addEventListener('click', close);
            layer.focus();
        }
        runWithInstance(target, () => { unregister = registerDisposer(close); });
        close.asks = () => mode === 'preview';
        target.questions = target.questions || new Set();
        target.questions.add(close); // It goes with the workspace, see cancelQuestions().
        overlay.addEventListener('keydown', onKey);
        overlay.addEventListener('mousedown', event => {
            if (event.target === overlay && mode !== 'busy') close();
        });
        if (settings.result) showResult(settings.result);
        else showPreview(settings.moved || []);
        return { decision, showMoved, showResult, close, isClosed: () => closed };
    }

    // One sentence for all: the list below says which files it is.
    function lspActMovedNote(moved, canRepeat) {
        const text = moved.every(({ why }) => why === 'unsaved')
            ? countedText('codeStudio.lspUnsavedNote', ['1 file has text that is not saved, and the language server does not know it. Nothing was written.', '', '{{count}} files have text that is not saved, and the language server does not know it. Nothing was written.'], moved.length, 0)
            : countedText('codeStudio.lspMovedNote', ['1 file has changed since this was worked out, so the places do not fit any more. Nothing was written.', '', '{{count}} files have changed since this was worked out, so the places do not fit any more. Nothing was written.'], moved.length, 0);
        return canRepeat ? text : `${text} ${tr('codeStudio.lspStartAgain', 'Start it once more.')}`;
    }

    // --- WorkspaceEdit applier ---

    // Applies a WorkspaceEdit. options: { mode: 'rename' | 'fix' | 'server', title, originPath, docsBefore, focusView, again }.
    // A rename always shows the preview. Other edits show it when they touch another file than originPath (the file
    // the user is in), carry parts that cannot be applied, or do not fit any more. A server edit applies directly only with
    // allowDirect (a command the user started is in flight). again() starts the same anew for the files as they are then.
    // Resolves to { applied, cancelled, reason }.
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
        const { workspaceId } = target;
        const ask = requestsOf(target);
        const { here } = ask;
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
        target.lspActBusy = true;
        let dialog = null;
        let report;
        try {
            let { moved, now } = await lspActKeepVersions(target, plan.files, settings, here);
            // What cannot be read or written at all stands in the preview, not in the message after half of it.
            const files = plan.files.filter(({ base }) => !base.problem);
            skipped.push(...plan.files.filter(({ base }) => base.problem).map(({ base }) => base.problem));
            const direct = settings.mode !== 'rename' && (settings.mode !== 'server' || settings.allowDirect === true) && !skipped.length && files.length === 1
                && !!settings.originPath && files[0].path === settings.originPath;
            if (!files.length) {
                runWithInstance(target, () => lspActDialog(target, { title: settings.title, server: settings.mode === 'server', result: { summary: tr('codeStudio.lspResultNone', 'Nothing was changed.'), failures: skipped } }));
                return { applied: false, reason: skipped.join('\n') };
            }
            if (!direct || moved.length) {
                dialog = runWithInstance(target, () => lspActDialog(target, { title: settings.title, server: settings.mode === 'server', files, skipped, moved, again: settings.again }));
                let decision = await dialog.decision;
                // While the user reads, somebody else can write. Nothing goes to the disk before all files were looked at.
                while (decision === true && canWrite(target)) {
                    ({ moved, now } = await lspActCompareVersions(target, files, here));
                    if (!moved.length) break;
                    decision = await dialog.showMoved(moved);
                }
                if (decision !== true || !canWrite(target)) {
                    dialog.close();
                    if (decision === 'again') setTimeout(() => lspActAgain(target, moved, settings.again), 0); // After this one has ended.
                    else if (decision && isLiveInstance(target)) runWithInstance(target, () => flashStatus(lspActReadOnlyText()));
                    return { applied: false, cancelled: true, reason: moved.length ? 'The files have changed since the edit was computed.' : 'The user cancelled the edit.' };
                }
            }
            report = await lspActApplyFiles(target, ask, files, now);
        } catch (err) {
            if (dialog) dialog.close();
            if (err.code !== 'workspace_changed') throw err;
            return { applied: false, reason: 'Another workspace is open now.' };
        } finally {
            target.lspActBusy = false;
        }
        report.failures = skipped.concat(report.failures);
        // A tab that was opened meanwhile shows the new text, too, and so do the other windows.
        filesChangedOnDisk(report.written, { workspaceId });
        if (isLiveInstance(target)) runWithInstance(target, () => lspActFinish(target, report, settings, dialog));
        else if (dialog) dialog.close();
        return report.failures.length ? { applied: false, reason: report.failures.join('\n') } : { applied: true };
    }

    // Files one after the other: one file's failure never stops the others, and what was applied stays applied. Only a change
    // of the workspace stops the rest. now: the versions that were just compared.
    async function lspActApplyFiles(target, ask, files, now) {
        const report = { count: 0, files: 0, buffers: 0, written: [], failures: [] };
        for (const file of files) {
            const label = searchResultLabel(file.path);
            if (!ask.here()) {
                report.failures.push(lspActMovedText(label));
                continue;
            }
            let outcome;
            try {
                outcome = await lspActApplyFile(target, ask, file, label, now.get(file.path));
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

    // An open tab takes the change in its buffer, also one that was opened a moment ago. A closed file is written back; the
    // server refuses that when something else has changed it since it was compared.
    async function lspActApplyFile(target, ask, file, label, version) {
        const open = runWithInstance(target, () => lspActOpenTab(file.path));
        if (open) return runWithInstance(target, () => lspActApplyToTab(open, file, label));
        const stale = { ok: false, message: tr('codeStudio.lspFailStale', '{{path}}: changed while the language server was working', { path: label }) };
        if (version.tab) return stale; // It was closed just now.
        let next;
        try {
            next = DOC.joinDiskText(CodeStudioLSPEdits.planTextEdits(version.text, file.batches).text, version.eol);
        } catch (err) {
            return { ok: false, message: lspActFailure(label, err) };
        }
        if (!canWrite(target)) return { ok: false, message: label + ': ' + lspActReadOnlyText() };
        try {
            await SURELY.write(ask, file.path, next, { sha: version.sha });
        } catch (err) {
            if (err.code === 'workspace_changed') return err.sent ? { ok: true, buffer: false } : { ok: false, message: lspActMovedText(label) };
            return DOC.saveErrorKind(err) === 'file_changed' ? stale : { ok: false, message: lspActFailure(label, err) };
        }
        return { ok: true, buffer: false };
    }

    // Open files change in their buffer as one step of undo and stay unsaved, or are written by auto save.
    function lspActApplyToTab(tab, file, label) {
        if (!canWrite()) return { ok: false, message: label + ': ' + lspActReadOnlyText() };
        const text = lspActDocKey(tab);
        if (lspActWhyMoved(file, { tab, text })) return { ok: false, message: tr('codeStudio.lspFailStale', '{{path}}: changed while the language server was working', { path: label }) };
        try {
            const plan = CodeStudioLSPEdits.planTextEdits(editorValue(tab), file.batches);
            if (plan.steps.length) applyTabChanges(tab, lspActChanges(tab, plan), 'input.lsp');
            return { ok: true, buffer: true };
        } catch (err) {
            return { ok: false, message: lspActFailure(label, err) };
        }
    }

    // The steps of planTextEdits as one change: later steps refer to the text the earlier ones produced.
    function lspActChanges(tab, { steps, text }) {
        const cm = state.cmModule;
        if (!cm) return textChanges(tab, text);
        return steps.reduce((all, changes) => {
            const next = cm.ChangeSet.of(changes, all ? all.newLength : editorValue(tab).length);
            return all ? all.compose(next) : next;
        }, null);
    }

    function lspActFinish(target, report, settings, dialog) {
        renderTabs();
        renderStatus();
        const summary = !report.count ? tr('codeStudio.lspResultNone', 'Nothing was changed.')
            : countedText('codeStudio.lspResultSummary', ['Applied 1 change in 1 file.', 'Applied {{count}} changes in 1 file.', 'Applied {{count}} changes in {{files}} files.'], report.count, report.files);
        const note = report.buffers && report.files > 1
            ? countedText('codeStudio.replaceUnsavedNote', ['1 open file was changed in the editor and is not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.'], report.buffers, 0)
            : '';
        if (report.failures.length) {
            const result = { summary, note, failures: report.failures };
            if (dialog && !dialog.isClosed()) dialog.showResult(result);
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

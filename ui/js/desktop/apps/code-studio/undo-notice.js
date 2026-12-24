    // Notices with a way back, and the shared undo for everything that takes contents out of the workspace: discarding changes
    // and resolving conflicts in Git, deleting in the tree, replacing in closed files.
    //
    // Before:  const sentence = await removalOutlook([{ path, size?, binary?, folder? }]);
    //          What can come back and what cannot, as a sentence for the question. It only promises what the history will do.
    // After:   offerUndo({ text, answers: [answer], restored(paths) })
    //          answers are the answers of the server with "kept" and "not_kept". Shows the text, names what is lost for good and
    //          offers Undo while something was kept. Undo writes a file back only while nobody else has changed it, reloads
    //          tree, clean tabs and Git, and says what it did. restored() is called with the paths that are back.
    //          For another way back than the history: offerUndo({ text, count, bringBack: async () => ({ restored, changed, failed }) }).
    //          detail, tone and actions are those of showNotice.
    // Plain:   showNotice({ text, detail, tone, actions: [{ label, icon, run }], stays })
    //
    // One notice at a time and window. The last ten removals of a window can also be undone with the command undo-removal.

    const NOTICE_TIME = 6000;
    const NOTICE_TIME_ACTIONS = 14000;
    const REMOVALS_KEPT = 10;

    function noticeHost() {
        const root = studioRoot();
        if (!root) return null;
        let host = root.querySelector(':scope > .cs-notice-host');
        if (!host) {
            // The live region has to be there before its text, or a screen reader does not read it.
            host = document.createElement('div');
            host.className = 'cs-notice-host';
            host.setAttribute('role', 'status');
            root.append(host);
        }
        return host;
    }

    function showNotice({ text, detail, tone, actions, stays }) {
        const host = noticeHost();
        if (!host) return null;
        const instance = state;
        hideNotice();
        const notice = document.createElement('div');
        notice.className = 'cs-notice cs-card';
        notice.innerHTML = `${tone ? `<span class="cs-notice-icon" data-cs-tone="${esc(tone)}">${csIcon(tone === 'danger' ? 'error' : tone === 'warning' ? 'warning' : 'check', 16)}</span>` : ''}
            <span class="cs-notice-text"><span>${esc(text)}</span>${detail ? `<small>${esc(detail)}</small>` : ''}</span>`;
        (actions || []).forEach(action => {
            const button = studioButton('cs-btn is-small', () => {
                hideNotice();
                action.run();
            });
            button.dataset.noticeAction = action.id || '';
            button.innerHTML = (action.icon ? csIcon(action.icon, 14) : '') + `<span>${esc(action.label)}</span>`;
            notice.append(button);
        });
        const close = studioButton('cs-iconbtn is-small', hideNotice);
        close.innerHTML = csIcon('close', 14);
        close.title = tr('codeStudio.closeNotice', 'Close message');
        close.setAttribute('aria-label', close.title);
        notice.append(close);
        host.append(notice);
        // Nobody has to hurry: the time stands still while the pointer or the keyboard is on the notice.
        const wait = () => {
            clearTimeout(instance.noticeTimer);
            if (!stays) instance.noticeTimer = setTimeout(bindInstance(instance, hideNotice), actions && actions.length ? NOTICE_TIME_ACTIONS : NOTICE_TIME);
        };
        const rest = () => clearTimeout(instance.noticeTimer);
        ['pointerenter', 'focusin'].forEach(name => notice.addEventListener(name, rest));
        ['pointerleave', 'focusout'].forEach(name => notice.addEventListener(name, () => { if (!notice.matches(':hover, :focus-within')) wait(); }));
        notice.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            hideNotice();
            focusEditor();
        }));
        wait();
        return notice;
    }

    function hideNotice() {
        clearTimeout(state.noticeTimer);
        const host = studioRoot() && studioRoot().querySelector(':scope > .cs-notice-host');
        if (host) host.replaceChildren();
    }

    function fileNames(paths, most = 3) {
        const names = paths.slice(0, most).map(path => baseName(typeof path === 'string' ? path : path.path)).join(', ');
        return paths.length > most ? tr('codeStudio.namesAndMore', '{{names}} and {{count}} more', { names, count: paths.length - most }) : names;
    }

    async function removalOutlook(items) {
        const never = tr('codeStudio.undoNever', 'This cannot be undone.');
        const { comesBack, lost } = window.CodeStudioUndoModel.outlook(items);
        if (comesBack === 'none') return never;
        const probe = items.find(item => window.CodeStudioUndoModel.canComeBack(item)) || items[0];
        // The history can be switched off. Without a quick answer nothing is promised.
        const enabled = await Promise.race([apiClient.historyEnabled(probe.path).catch(() => false), new Promise(resolve => setTimeout(resolve, 1500, false))]);
        if (!enabled) return never;
        if (lost.length) return tr('codeStudio.undoNotAll', 'You can undo it, but not for {{names}}.', { names: fileNames(lost) });
        if (comesBack === 'texts') return tr('codeStudio.undoTexts', 'Text files in it can be brought back afterwards, pictures and other binary files cannot.');
        if (comesBack === 'some') return tr('codeStudio.undoFirst', 'Only the first {{count}} files can be brought back afterwards.', { count: window.CodeStudioUndoModel.MAX_FILES });
        return tr('codeStudio.undoPossible', 'You can undo this afterwards.');
    }

    function offerUndo({ text, detail, tone, actions, answers, restored, count, bringBack }) {
        const model = window.CodeStudioUndoModel;
        const { kept, lost } = model.readKept(...(answers || []));
        const gone = lost.count ? (lost.count === 1 && lost.paths.length
            ? tr('codeStudio.undoLostOne', '{{name}} cannot be brought back.', { name: baseName(lost.paths[0]) })
            : tr('codeStudio.undoLost', '{{count}} files cannot be brought back.', { count: lost.count })) : '';
        const entry = {
            workspaceId: state.workspaceId, restored, count: count || kept.length,
            bringBack: bringBack || (() => model.bringBack(kept, item => apiClient.restoreVersion(item)))
        };
        if (entry.count) state.removals = [...(state.removals || []), entry].slice(-REMOVALS_KEPT);
        const undo = { id: 'undo', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: () => undoRemoval(entry) };
        showNotice({ text, detail: [detail, gone].filter(Boolean).join(' '), tone: tone || (lost.count ? 'warning' : ''), actions: [...(entry.count ? [undo] : []), ...(actions || [])] });
    }

    function lastRemoval() {
        return (state.removals || []).filter(entry => entry.workspaceId === state.workspaceId).pop() || null;
    }

    async function undoRemoval(entry = lastRemoval()) {
        const target = state;
        if (!entry || !canWrite(target) || entry.workspaceId !== target.workspaceId || !(target.removals || []).includes(entry)) return;
        target.removals = target.removals.filter(item => item !== entry);
        const result = await entry.bringBack();
        if (!isLiveInstance(target) || target.workspaceId !== entry.workspaceId) return;
        const paths = result.restored.map(item => item.path);
        runWithInstance(target, () => {
            if (paths.length) {
                lspNotifyFilesChanged(paths.map(path => ({ path, type: 1 })));
                if (entry.restored) entry.restored(paths);
                refreshGitWorkspaceView();
                scheduleGitRefresh();
            }
            showUndoResult(result);
        });
    }

    function showUndoResult({ restored, changed, failed }) {
        const lines = [];
        if (changed.length) lines.push(tr('codeStudio.undoChanged', 'Changed since then and left alone: {{names}}.', { names: fileNames(changed) }));
        if (failed.length) lines.push(tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: failed[0].error && failed[0].error.message || '' }));
        const text = !restored.length ? tr('codeStudio.undoNothing', 'Nothing was undone')
            : restored.length === 1 ? tr('codeStudio.undoDoneOne', 'Undone: {{name}}', { name: baseName(restored[0].path) })
            : tr('codeStudio.undoDone', 'Undone: {{count}} files', { count: restored.length });
        showNotice({ text, detail: lines.join(' '), tone: lines.length ? 'warning' : 'success', stays: !!failed.length });
    }

    on('workspace', () => {
        const removals = state.removals || [];
        if (removals.some(entry => entry.workspaceId !== state.workspaceId)) {
            state.removals = removals.filter(entry => entry.workspaceId === state.workspaceId);
            hideNotice();
        }
    });

    registerCommand({
        id: 'undo-removal', category: 'edit', icon: 'undo', writes: true,
        label: () => tr('codeStudio.undoLast', 'Undo the last deletion, discard or replace'), when: () => !!lastRemoval(), run: () => undoRemoval()
    });

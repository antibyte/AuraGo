    // Notices with a way back, and the shared undo for everything that takes contents out of the workspace: discarding changes
    // and resolving conflicts in Git, deleting in the tree, replacing in closed files.
    //
    // Before:  const sentence = await removalOutlook([{ path, size?, binary?, folder? }]);
    //          What can come back and what cannot, as a sentence for the question. It only promises what the history will do.
    // After:   offerUndo({ text, answers: [answer], restored(paths) })
    //          answers are the answers of the server with "kept" and "not_kept". Shows the text, names what is lost for good and
    //          offers Undo while something was kept. Undo writes a file back only while nobody else has changed it, reloads
    //          tree, clean tabs and Git, and says what it did. restored() is called with the paths that are back.
    //          For another way back than the history: offerUndo({ text, count, bringBack: async (ask, items) => ({ restored, changed, failed, left }) }).
    //          failed: [{ path, error, item }]. Those with the item are offered once more, as items.
    //          Every request goes through ask(), which ends with workspace_changed once the window shows another workspace;
    //          left names what was not reached then, items is that list when the undo goes on. Other fields as in showNotice.
    // Stopped: keepUndo(workspaceId, { text, answers }) or, as above, { text, count, bringBack }
    //          For an action during which the window changed to another workspace. Says so, and offers Undo once it is back.
    // Plain:   showNotice({ text, detail, tone, actions: [{ label, icon, run }], stays, busy })    busy: with the sign that something is going on
    //
    // One notice at a time and window. The last ten removals of a window can also be undone with the command undo-removal.

    const NOTICE_TIME = 6000;
    const NOTICE_TIME_ACTIONS = 14000;
    const REMOVALS_KEPT = 10;
    const UNDO_WAIT_MS = 500;

    function undoNoticeHost() {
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

    function showNotice({ text, detail, tone, actions, stays, busy }) {
        const host = undoNoticeHost();
        if (!host) return null;
        const instance = state;
        const { workspaceId } = instance;
        const before = host.contains(document.activeElement) ? instance.noticeReturn : document.activeElement;
        hideNotice();
        instance.noticeReturn = before;
        const notice = document.createElement('div');
        notice.className = 'cs-notice cs-card';
        notice.innerHTML = `${busy ? '<span class="cs-notice-icon"><span class="cs-loader"></span></span>' : ''}${tone ? `<span class="cs-notice-icon" data-cs-tone="${esc(tone)}">${csIcon(tone === 'danger' ? 'error' : tone === 'warning' ? 'warning' : 'check', 16)}</span>` : ''}
            <span class="cs-notice-text"><span>${signHTML(text)}</span>${detail ? `<small>${signHTML(detail)}</small>` : ''}</span>`;
        const row = document.createElement('span');
        row.className = 'cs-notice-actions';
        const buttons = actions || [];
        // Beside the text, or below it where they would leave it no room.
        // In a narrow window a long text needs the whole width, like two buttons.
        notice.dataset.actions = buttons.length > 2 ? 'many' : buttons.length > 1 || (buttons.length && String(detail || '').length > 60) ? 'two' : buttons.length ? 'one' : '';
        buttons.forEach(action => {
            const button = studioButton('cs-btn is-small', () => {
                hideNotice();
                if (state.workspaceId === workspaceId) action.run();
            });
            button.dataset.noticeAction = action.id || '';
            button.innerHTML = (action.icon ? csIcon(action.icon, 14) : '') + `<span>${signHTML(action.label)}</span>`;
            row.append(button);
        });
        if (buttons.length) notice.append(row);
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
        }));
        wait();
        return notice;
    }

    function hideNotice() {
        clearTimeout(state.noticeTimer);
        const host = studioRoot() && studioRoot().querySelector(':scope > .cs-notice-host');
        if (!host) return;
        const focused = host.contains(document.activeElement);
        host.replaceChildren();
        if (!focused) return;
        // The keyboard goes back to where it was; a row that was deleted is no longer there.
        const { noticeReturn } = state;
        if (noticeReturn && noticeReturn.isConnected && noticeReturn !== document.body && !noticeReturn.disabled) noticeReturn.focus();
        else focusEditor();
    }

    function fileNames(paths, most = 3) {
        const names = signNames(paths.slice(0, most).map(path => baseName(typeof path === 'string' ? path : path.path)));
        return paths.length > most ? tr('codeStudio.namesAndMore', '{{names}} and {{count}} more', { names, count: formatNumber(paths.length - most) }) : names;
    }

    // The same for an answer that counts paths and names the first of them: { count, paths }.
    function countedNames({ count, paths }, most = 3) {
        const shown = Math.min(most, paths.length);
        const names = signNames(paths.slice(0, shown).map(path => baseName(path)));
        return count > shown ? tr('codeStudio.namesAndMore', '{{names}} and {{count}} more', { names, count: formatNumber(count - shown) }) : names;
    }

    // Does the local history take what is thrown away now? It can be switched off. Without a quick answer nothing is promised.
    function historyKeeps(path) {
        return Promise.race([apiClient.historyEnabled(path).catch(() => false), new Promise(resolve => setTimeout(resolve, 1500, false))]);
    }

    const undoPossible = () => tr('codeStudio.undoPossible', 'You can undo this afterwards.');

    // Is that the sentence that promises all of it?
    function allComesBack(outlook) { return outlook === undoPossible(); }

    async function removalOutlook(items) {
        const never = tr('codeStudio.undoNever', 'This cannot be undone.');
        const { comesBack, lost } = window.CodeStudioUndoModel.outlook(items);
        if (comesBack === 'none') return never;
        const inside = path => items.some(item => item.folder && (path === item.path || path.startsWith(item.path + '/')));
        const repositories = state.gitReview.found.list.map(({ path }) => GIT_MODEL.workspacePath(path, '')).filter(inside);
        const commits = repositories.length ? ' ' + tr('codeStudio.undoCommits', 'The Git commits of {{names}} are gone for good.', { names: fileNames(repositories) }) : '';
        const probe = items.find(item => window.CodeStudioUndoModel.canComeBack(item)) || items[0];
        if (!await historyKeeps(probe.path)) return never;
        if (lost.length) return tr('codeStudio.undoNotAll', 'You can undo it, but not for {{names}}.', { names: fileNames(lost) }) + commits;
        if (comesBack === 'texts') return tr('codeStudio.undoTexts', 'Text files in it can be brought back afterwards, pictures and other binary files cannot.') + commits;
        if (comesBack === 'some') return tr('codeStudio.undoFirst', 'Only the first {{count}} files can be brought back afterwards.', { count: window.CodeStudioUndoModel.MAX_FILES });
        return undoPossible();
    }

    // What an action took out, with the way back.
    function removalEntry({ answers, restored, count, bringBack, items }) {
        const model = window.CodeStudioUndoModel;
        const { kept, lost } = model.readKept(...(answers || []));
        return {
            workspaceId: state.workspaceId, restored, gone: keptText(lost), items, count: count || kept.length,
            bringBack: bringBack || ((ask, some = kept) => model.bringBack(some, item => SURELY.restore(ask, item)))
        };
    }

    function rememberRemoval(entry) {
        if (entry.count) state.removals = [...(state.removals || []), entry].slice(-REMOVALS_KEPT);
    }

    function undoActions(entry) {
        return entry.count ? [{ id: 'undo', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: () => undoRemoval(entry) }] : [];
    }

    function offerUndo({ text, detail, tone, actions, ...removal }) {
        const entry = removalEntry(removal);
        rememberRemoval(entry);
        showNotice({ text, detail: [detail, entry.gone].filter(Boolean).join(' '), tone: tone || (entry.gone ? 'warning' : ''), actions: [...undoActions(entry), ...(actions || [])] });
    }

    function keepUndo(workspaceId, { text, ...removal }) {
        const entry = { ...removalEntry(removal), workspaceId, waits: text };
        rememberRemoval(entry);
        if (state.workspaceId === workspaceId) offerWaitingUndo();
        else showNotice({ text, detail: [entry.gone, entry.count ? tr('codeStudio.undoWaits', 'When you switch back, you can undo it.') : ''].filter(Boolean).join(' '), tone: 'warning', stays: true });
    }

    function offerWaitingUndo() {
        const entry = (state.removals || []).filter(item => item.waits && item.workspaceId === state.workspaceId).pop();
        if (!entry) return;
        showNotice({ text: entry.waits, detail: entry.gone, tone: 'warning', stays: true, actions: undoActions(entry) });
        entry.waits = '';
    }

    function lastRemoval() {
        return (state.removals || []).filter(entry => entry.workspaceId === state.workspaceId).pop() || null;
    }

    async function undoRemoval(entry = lastRemoval()) {
        const target = state;
        if (!entry || entry.workspaceId !== target.workspaceId || !(target.removals || []).includes(entry)) return;
        if (!canWrite(target)) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 5000);
            return;
        }
        target.removals = target.removals.filter(item => item !== entry);
        // A window keeps its name while it changes to another workspace. The files belong to the workspace, not to the window.
        // What came back is counted, whatever the window shows by then.
        const here = sameWorkspace(target);
        const ask = askingFrom(target, here, true);
        let wait = null;
        const timer = setTimeout(bindInstance(target, () => { if (here()) wait = showNotice({ text: tr('codeStudio.undoRuns', 'Undoing…'), busy: true, stays: true }); }), UNDO_WAIT_MS);
        const { restored, changed, failed, left = [], changedText } = await entry.bringBack(ask, entry.items).finally(() => {
            clearTimeout(timer);
            if (wait && wait.isConnected) runWithInstance(target, hideNotice);
        });
        const paths = restored.map(item => item.path);
        // A file that went back to its old place (was: where it lay) has given its new one free, or back to the file that it
        // had replaced there (again).
        // A copy is taken away (removed). A text that was only changed in its tab (open) is no news.
        const back = restored.filter(item => item.was);
        filesChangedOnDisk([...restored.filter(item => !item.open && !item.removed).map(item => item.path), ...back.map(item => item.was)], {
            gone: [...back.filter(item => !item.again).map(item => item.was), ...restored.filter(item => item.removed).map(item => item.path)],
            followed: back.map(item => item.path), workspaceId: entry.workspaceId
        });
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            if (paths.length && here() && entry.restored) entry.restored(paths);
            if (!left.length) {
                const items = failed.filter(one => one.item && !isUnsure(one)).map(({ item }) => item);
                showUndoResult({ restored, changed, failed, changedText, again: items.length ? { ...entry, items, count: items.length } : null });
                return;
            }
            const count = left.length + paths.length + changed.length + failed.length;
            keepUndo(entry.workspaceId, {
                ...entry, items: left, count: left.length,
                text: tr('codeStudio.undoStopped', 'Undo stopped after {{done}} of {{count}} files because the workspace was changed.', { done: paths.length, count })
            });
        });
    }

    // changedText(names): another sentence about those that were changed. again: what is left to be undone, for another try.
    function showUndoResult({ restored, changed, failed, again, changedText = names => tr('codeStudio.undoChanged', 'Changed since then and left alone: {{names}}.', { names }) }) {
        const lines = [];
        if (changed.length) lines.push(changedText(fileNames(changed)));
        if (failed.length) lines.push(failedFilesText(failed));
        const text = !restored.length ? nothingDoneText(tr('codeStudio.undoNothing', 'Nothing was undone'), failed)
            : restored.length === 1 ? tr('codeStudio.undoDoneOne', 'Undone: {{name}}', { name: baseName(restored[0].path) })
            : tr('codeStudio.undoDone', 'Undone: {{count}} files', { count: restored.length });
        if (again) rememberRemoval(again);
        const actions = again ? [{ id: 'again', label: tr('codeStudio.tryAgain', 'Try again'), icon: 'undo', run: () => undoRemoval(again) }] : [];
        showNotice({ text, detail: lines.join(' '), tone: lines.length ? 'warning' : 'success', stays: !!failed.length, actions });
    }

    // Removals wait for the window to come back to their workspace.
    on('workspace', offerWaitingUndo);

    registerStudioCommands('edit', [
        ['undo-removal', () => tr('codeStudio.undoLast', 'Undo the last deletion, discard or replace'), {
            icon: 'undo', writes: true, why: () => tr('codeStudio.undoNoRemoval', 'Nothing was deleted, discarded or replaced here'), when: () => !!lastRemoval(), run: () => undoRemoval()
        }]
    ]);

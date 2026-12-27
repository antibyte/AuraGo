    // What the user sees of the trouble between a tab and its file: the page of a file that cannot be shown, and the notice
    // that floats over the end of the editor when a save failed or the file on disk is another one. The notice lies over the
    // code instead of moving it. The rules behind both are in document-files.js.

    const PROBLEM_RETRY_MS = [3000, 6000, 12000, 30000];

    function hostOrContainerText() {
        return workspaceIsRemote() ? tr('codeStudio.noConnectionTo', 'No connection to {{host}}', { host: workspaceHostLabel() }) : tr('codeStudio.containerSilent', 'The container does not answer');
    }

    /* ---- Page in place of the editor ---- */

    // { title, hint, icon } for the reasons of readTabFile.
    function readProblemText(tab, problem) {
        const name = baseName(tab.path);
        const size = problem.size ? formatBytes(problem.size) : '';
        switch (problem.kind) {
            case 'binary': return { icon: 'file-binary', title: tr('codeStudio.problemBinary', '{{name}} is not a text file', { name }), hint: size };
            case 'too-large': return {
                icon: 'file-large', title: tr('codeStudio.problemLarge', '{{name}} is too large for the editor', { name }),
                hint: size && problem.limit ? tr('codeStudio.problemLargeHint', '{{size}}. The editor opens files up to {{limit}}.', { size, limit: formatBytes(problem.limit) }) : size
            };
            case 'gone': return { icon: 'file', title: tr('codeStudio.problemGone', '{{name}} does not exist any more', { name }), hint: tr('codeStudio.problemGoneHint', 'It was deleted, moved or renamed.') };
            case 'not-here': return { icon: 'file', title: tr('codeStudio.problemNotHere', 'There is no {{name}} here', { name }), hint: codeStudioDesktopPath(parentPath(tab.path)) };
            case 'no-file': return { icon: 'folder', title: tr('codeStudio.problemNoFile', '{{name}} is not a file', { name }), hint: tr('codeStudio.problemNoFileHint', 'Folders and devices cannot be opened in the editor.') };
            case 'connection': return { icon: 'offline', title: hostOrContainerText(), hint: tr('codeStudio.problemWaiting', '{{name}} opens as soon as the connection is back.', { name }) };
            case 'offline': return { icon: 'offline', title: tr('codeStudio.auragoSilent', 'AuraGo does not answer'), hint: tr('codeStudio.problemWaiting', '{{name}} opens as soon as the connection is back.', { name }) };
            case 'signed-out': return { icon: 'lock', title: tr('codeStudio.signedOut', 'You are signed out'), hint: tr('codeStudio.problemSignedOut', 'Sign in, then open {{name}} again.', { name }) };
            case 'locked': return { icon: 'lock', title: tr('codeStudio.problemLocked', '{{name}} is locked', { name }), hint: tr('codeStudio.lockedHint', 'Code Studio or Docker is switched off in the settings.') };
            case 'access': return { icon: 'lock', title: tr('codeStudio.noAccessTo', 'No access to {{host}}', { host: workspaceHostLabel() || tr('codeStudio.container', 'Container') }), hint: tr('codeStudio.accessHint', 'Check the sign-in data of this server.') };
            case 'denied': return { icon: 'lock', title: tr('codeStudio.problemDenied', 'No permission to read {{name}}', { name }), hint: '' };
            default: return { icon: 'error', title: tr('codeStudio.problemOther', '{{name}} could not be opened', { name }), hint: '' };
        }
    }

    function readProblemLine(tab, problem) {
        const { title, hint } = readProblemText(tab, problem);
        return hint ? title + '. ' + hint : title;
    }

    function openSignInPage() {
        // In a new tab: this page holds text that is saved nowhere else.
        window.open(window.AuraAuth && window.AuraAuth.loginURL ? window.AuraAuth.loginURL() : '/auth/login', '_blank', 'noopener');
    }

    function mountProblemPage(host, tab) {
        if (tabIsUnread(tab)) return mountUnreadPage(host, tab);
        if (tabView(tab)) return mountFileView(host, tab);
        const instance = state;
        const page = document.createElement('div');
        page.className = 'cs-empty cs-problem-page';
        page.tabIndex = -1;
        page.setAttribute('role', 'group');
        host.append(page);
        let timer = 0;
        let attempt = 0;
        let busy = false;
        const retry = async byHand => {
            if (busy) return;
            busy = true;
            clearTimeout(timer);
            const button = page.querySelector('[data-problem-retry]');
            if (button && byHand) button.setAttribute('aria-busy', 'true');
            await runAsyncStep(instance, () => reloadCleanTabFromDisk(instance, tab));
            busy = false;
            if (!page.isConnected || !isLiveInstance(instance) || !tab.problem) return;
            runWithInstance(instance, draw);
        };
        const draw = () => {
            const { kind } = tab.problem;
            const { icon, title, hint } = readProblemText(tab, tab.problem);
            const action = (hook, icon, label, tone = '') => `<button type="button" class="cs-btn${tone}" ${hook}>${csIcon(icon, 14)}<span>${esc(label)}</span></button>`;
            const actions = [];
            if (kind === 'signed-out') actions.push(action('data-problem-login', 'user', tr('codeStudio.signIn', 'Sign in'), ' is-primary'));
            if (['binary', 'too-large'].includes(kind)) actions.push(action('data-problem-download', 'download', tr('codeStudio.download', 'Download'), ' is-primary'));
            if (kind === 'gone') actions.push(action('data-problem-close', 'close', tr('codeStudio.closeTab', 'Close tab')));
            else if (DOC.canRetry(kind)) actions.push(action('data-problem-retry', 'refresh', tr('codeStudio.tryAgain', 'Try again'), kind === 'signed-out' ? '' : ' is-primary'));
            const focused = page.contains(document.activeElement);
            page.setAttribute('aria-label', title);
            page.innerHTML = `${csIcon(icon, 28)}
                <div class="cs-empty-title">${signHTML(title)}</div>
                ${hint ? `<div class="cs-empty-hint">${signHTML(hint)}</div>` : ''}
                <div class="cs-empty-actions">${actions.join('')}</div>`;
            const wire = (hook, run) => { const button = page.querySelector(hook); if (button) button.addEventListener('click', bind(run)); };
            wire('[data-problem-retry]', () => { attempt = 0; retry(true); });
            wire('[data-problem-login]', openSignInPage);
            wire('[data-problem-download]', () => downloadFile({ type: 'file', path: tab.path, name: baseName(tab.path) }));
            wire('[data-problem-close]', () => closeTab(state.openTabs.indexOf(tab)));
            if (focused) (page.querySelector('button') || page).focus({ preventScroll: true });
            // A container that starts or a connection that breaks mostly heals by itself.
            clearTimeout(timer);
            if (kind === 'connection' || kind === 'offline') {
                timer = setTimeout(() => { attempt += 1; retry(false); }, PROBLEM_RETRY_MS[Math.min(attempt, PROBLEM_RETRY_MS.length - 1)]);
            }
        };
        draw();
        return {
            page,
            focus: () => (page.querySelector('button') || page).focus({ preventScroll: true }),
            destroy: () => { clearTimeout(timer); page.remove(); }
        };
    }

    /* ---- Notice over the editor ---- */

    function saveFailureReason(tab) {
        switch (tab.saveError) {
            case 'connection': return hostOrContainerText() + '.';
            case 'offline': return tr('codeStudio.auragoSilent', 'AuraGo does not answer') + '.';
            case 'signed-out': return tr('codeStudio.signedOut', 'You are signed out') + '.';
            case 'locked': return tr('codeStudio.lockedHint', 'Code Studio or Docker is switched off in the settings.');
            case 'access': return tr('codeStudio.accessHint', 'Check the sign-in data of this server.');
            case 'denied': return tr('codeStudio.saveDenied', 'There is no permission to write this file.');
            case 'disk-full': return tr('codeStudio.saveDiskFull', 'There is no space left on the disk.');
            case 'too-large': return tab.saveLimit ? tr('codeStudio.saveTooLarge', 'It is larger than {{limit}}, which is the limit for files.', { limit: formatBytes(tab.saveLimit) }) : tr('codeStudio.saveTooLargePlain', 'It is too large.');
            case 'no-place': return tr('codeStudio.saveNoPlace', 'Its folder cannot be used.');
            case 'file_unreadable': return tr('codeStudio.saveUnreadable', 'It could not be compared with the version on disk, so nothing was written.');
            default: return tr('codeStudio.saveOther', 'The server could not write it.');
        }
    }

    // One line for places without room for the notice.
    function saveFailureLine(tab) {
        const name = baseName(tab.path);
        if (tabIsLeftOver(tab)) return tr('codeStudio.fileLeft', '{{name}} is no longer there', { name });
        if (tab.conflict) return tab.conflict.kind === 'deleted' ? tr('codeStudio.conflictDeleted', '{{name}} was deleted', { name }) : tr('codeStudio.conflictChanged', '{{name}} was changed by something else', { name });
        return tr('codeStudio.notSaved', '{{name}} is not saved', { name }) + '. ' + saveFailureReason(tab);
    }

    function tabNotice(tab) {
        const name = baseName(tab.path);
        const locked = !canWrite();
        const reason = tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (tabIsLeftOver(tab)) {
            return {
                key: 'gone', icon: 'file', tone: 'quiet', title: tr('codeStudio.fileLeft', '{{name}} is no longer there', { name }),
                text: tr('codeStudio.fileLeftText', 'It was deleted or renamed, or a branch without it is checked out. This is its last text.'),
                actions: [
                    { id: 'close', label: tr('codeStudio.closeTab', 'Close tab'), primary: true, run: () => closeTab(state.openTabs.indexOf(tab)) },
                    { id: 'create', label: tr('codeStudio.createAgain', 'Create again'), disabled: locked, reason, run: () => overwriteConflictedTab(tab) }
                ]
            };
        }
        if (tab.conflict && tab.conflict.kind === 'deleted') {
            return {
                key: 'deleted', icon: 'warning', title: tr('codeStudio.conflictDeleted', '{{name}} was deleted', { name }), text: tr('codeStudio.conflictDeletedText', 'Your text is only here in the tab now.'),
                actions: [
                    { id: 'create', label: tr('codeStudio.createAgain', 'Create again'), primary: true, disabled: locked, reason, run: () => overwriteConflictedTab(tab) },
                    { id: 'close', label: tr('codeStudio.closeTab', 'Close tab'), run: () => closeTab(state.openTabs.indexOf(tab)) }
                ]
            };
        }
        // Text of last time says from when it is.
        const typed = tab.restored ? ' ' + tr('codeStudio.draftTyped', 'Last typed {{time}}.', { time: gitRelativeDate(new Date(tab.restored.at).toISOString()) }) : '';
        if (tab.conflict) {
            const lost = tab.conflict.kept === false;
            return {
                key: 'changed-' + tab.conflict.kept, icon: 'warning', title: tr('codeStudio.conflictChanged', '{{name}} was changed by something else', { name }),
                text: (lost ? tr('codeStudio.conflictLost', 'Your changes are not saved. There is no copy of the version on disk: overwriting deletes it for good.')
                    : tab.conflict.kept ? tr('codeStudio.conflictKept', 'Your changes are not saved. If you overwrite, the other version stays in the timeline.')
                        : tr('codeStudio.conflictText', 'Your changes are not saved.')) + typed,
                actions: [
                    ...(diskIsCompared(tab) ? [] : [{ id: 'compare', label: tr('codeStudio.compare', 'Compare'), run: () => compareWithSaved(tab) }]),
                    { id: 'reload', label: tr('codeStudio.reloadFromDisk', 'Load from disk'), run: () => reloadConflictedTab(tab) },
                    { id: 'overwrite', label: tr('codeStudio.overwrite', 'Overwrite'), danger: lost, disabled: locked, reason, run: () => overwriteConflictedTab(tab) }
                ]
            };
        }
        if (tab.saveError && tab.modified) {
            const signedOut = tab.saveError === 'signed-out';
            const actions = [{ id: 'copy', label: tr('codeStudio.copyText', 'Copy text'), run: () => copyTextToClipboard(tab.content) }];
            if (DOC.canRetry(tab.saveError)) actions.push({ id: 'save', label: tr('codeStudio.saveAgain', 'Save again'), primary: !signedOut, disabled: locked, reason, run: () => saveTabWithActions(state, tab) });
            if (signedOut) actions.push({ id: 'login', label: tr('codeStudio.signIn', 'Sign in'), primary: true, run: openSignInPage });
            return { key: 'error-' + tab.saveError, icon: 'error', tone: 'danger', title: tr('codeStudio.notSaved', '{{name}} is not saved', { name }), text: saveFailureReason(tab), actions };
        }
        if (tab.restored && tab.modified) {
            return {
                key: 'restored', icon: 'history', tone: 'quiet', title: tr('codeStudio.draftBack', 'Your unsaved text is back'), text: typed.trim(),
                actions: [
                    ...(tab.restored.alternatives ? [{ id: 'recovery', label: tr('codeStudio.recoveryCompare', 'Compare versions'), run: () => openRecovery(tab.path) }] : []),
                    ...(tab.saved === null || diskIsCompared(tab) ? [] : [{ id: 'compare', label: tr('codeStudio.compare', 'Compare'), run: () => compareWithSaved(tab) }]),
                    { id: 'discard', label: tr('codeStudio.discard', 'Discard'), run: () => discardDraft(tab) }
                ],
                close: () => {
                    tab.restored = null;
                    renderTabNotice(tab);
                }
            };
        }
        return null;
    }

    // The comparison of a file with the disk shows this notice too. It does not lead to itself.
    function diskIsCompared(tab) {
        const front = activeTab();
        return !!front && front.kind === 'diff' && front.left.type === 'disk' && front.left.path === tab.path;
    }

    const activeConflict = () => activeTab() && activeTab().conflict;
    registerStudioCommands('file', [
        ['reload-from-disk', () => tr('codeStudio.reloadFromDisk', 'Load from disk'), { icon: 'refresh', when: () => !!activeConflict() && activeConflict().kind === 'changed', run: () => reloadConflictedTab(activeTab()) }],
        ['overwrite-on-disk', () => tr('codeStudio.overwrite', 'Overwrite'), { icon: 'save', writes: true, when: () => !!activeConflict() && activeConflict().kind === 'changed', run: () => overwriteConflictedTab(activeTab()) }]
    ]);

    // The editor of the tab that carries its notice. Two panes with the same file show it once, in the focused one.
    function noticeHost(tab) {
        const hosts = (tab.hosts || []).filter(host => host.isConnected);
        return hosts.length > 1 && state.splitFocus === 'secondary' ? hosts[1] : hosts[0] || null;
    }

    function renderTabNotice(tab) {
        const host = noticeHost(tab);
        (tab.hosts || []).forEach(other => { if (other !== host) other.querySelectorAll(':scope > .cs-doc-notice').forEach(element => element.remove()); });
        if (!host) return;
        const notice = tab.problem ? null : tabNotice(tab);
        let element = host.querySelector(':scope > .cs-doc-notice');
        if (!notice) {
            if (!element) return;
            const focused = element.contains(document.activeElement);
            element.remove();
            if (focused) focusEditor();
            return;
        }
        const drawn = notice.key + '/' + (tab.restored ? tab.restored.at : '') + '/' + (tab.saved === null) + '/' + diskIsCompared(tab) + '/' + baseName(tab.path) + '/' + canWrite() + '/' + (tab.saveLimit || 0);
        if (element && element.dataset.drawn === drawn) return;
        if (!element) {
            element = document.createElement('div');
            element.className = 'cs-doc-notice';
            element.addEventListener('keydown', bind(event => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                focusEditor();
            }));
            host.append(element);
        }
        const { icon } = notice;
        const focused = element.contains(document.activeElement) && document.activeElement.dataset.notice;
        element.dataset.drawn = drawn;
        element.dataset.csTone = notice.tone || 'warning';
        element.setAttribute('role', notice.tone === 'quiet' ? 'status' : 'alert');
        element.innerHTML = `<span class="cs-doc-notice-icon">${csIcon(icon, 16)}</span>
            <div class="cs-doc-notice-text"><strong>${signHTML(notice.title)}</strong><span>${signHTML(notice.text)}</span></div>
            <div class="cs-doc-notice-actions">${notice.actions.map(action => `<button type="button" class="cs-btn is-small${action.primary ? ' is-primary' : action.danger ? ' is-danger' : ''}" data-notice="${action.id}"${action.disabled ? ` disabled title="${esc(action.reason)}"` : ''}>${signHTML(action.label)}</button>`).join('')}${notice.close ? `<button type="button" class="cs-iconbtn is-small" data-notice="hide" title="${esc(tr('codeStudio.closeNotice', 'Close message'))}" aria-label="${esc(tr('codeStudio.closeNotice', 'Close message'))}">${csIcon('close', 14)}</button>` : ''}</div>`;
        if (notice.close) element.querySelector('[data-notice="hide"]').addEventListener('click', bind(notice.close));
        notice.actions.forEach(action => element.querySelector(`[data-notice="${action.id}"]`).addEventListener('click', bind(async event => {
            const button = event.currentTarget;
            if (button.getAttribute('aria-busy') === 'true') return;
            button.setAttribute('aria-busy', 'true');
            try { await action.run(); } finally { button.removeAttribute('aria-busy'); }
        })));
        if (focused) (element.querySelector(`[data-notice="${focused}"]:not(:disabled)`) || element.querySelector('button:not(:disabled)') || element).focus();
    }

    // A second Ctrl+S does not save past the question; it shows where the question is.
    function pointAtNotice(tab) {
        const host = noticeHost(tab);
        const element = host && host.querySelector(':scope > .cs-doc-notice');
        if (!element) return;
        element.classList.remove('is-asking');
        void element.offsetWidth; // starts the movement again
        element.classList.add('is-asking');
    }

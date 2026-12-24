    // The lists of the start page: the files used last, what can be opened, what can be run, the workspaces and the tasks in
    // the code. A list without content is not there. Every render function may run again at any time and changes only what is
    // different, so a row keeps the focus.

    const START_RECENT = 6;
    const START_RUN = 4;
    const START_WORKSPACES = 5;
    const START_TASKS = 6;

    // item: { key, name, detail, code, end, title, reason, run(), beside(), menu() } and one of icon, badge or tag.
    // plain: a command between or below the things that can be opened.
    function drawStartList(host, title, items) {
        if (!host.firstChild) {
            host.innerHTML = '<h3 class="cs-start-heading"></h3><div class="cs-start-list" role="group"></div>';
            host.firstChild.id = `cs-start-${host.dataset.startSection}-${studioDomId()}`;
            host.lastChild.setAttribute('aria-labelledby', host.firstChild.id);
        }
        setText(host.firstChild, title);
        syncChildren(host.lastChild, items, createStartRow, updateStartRow);
        keepOneTabStop(host.lastChild, '.cs-start-row', '[tabindex="0"]');
        return items.length > 0;
    }

    function createStartRow() {
        const row = studioButton('cs-row cs-start-row', () => {
            const { reason, run } = row.startItem;
            if (reason) flashStatus(reason, 4000);
            else run();
        });
        row.innerHTML = '<span class="cs-start-sign" aria-hidden="true"></span><b></b><span class="cs-start-detail"></span><span class="cs-row-end"></span>';
        return row;
    }

    function updateStartRow(row, item) {
        row.startItem = item;
        const [sign, name, detail, end] = row.children;
        const drawn = [item.icon, item.badge, item.tag].join('|');
        if (sign.dataset.drawn !== drawn) {
            sign.dataset.drawn = drawn;
            sign.innerHTML = item.badge ? fileBadge(item.badge) : item.icon ? csIcon(item.icon, 15) : esc(item.tag);
        }
        setAttribute(sign, 'data-cs-tone', item.tone);
        row.classList.toggle('is-task', !!item.tag);
        row.classList.toggle('is-plain', !!item.plain);
        setText(name, item.name);
        setText(detail, item.detail || '');
        detail.classList.toggle('is-code', !!item.code);
        setText(end, item.end || '');
        end.classList.toggle('cs-kbd', !!item.keys);
        setAttribute(row, 'title', [item.title, item.reason].filter(Boolean).join('\n'));
        setAttribute(row, 'aria-label', [item.tag, item.name, item.detail, item.end].filter(Boolean).join(', '));
        setAttribute(row, 'aria-current', item.current ? 'true' : null);
        setAttribute(row, 'aria-disabled', item.reason ? 'true' : null);
    }

    /* ---- The files used last ---- */

    // "3 min. ago". Empty for a time that is not known.
    function shortTimeAgo(time) {
        const relative = WS_MODEL.relativeTime(time, Date.now());
        if (!relative) return '';
        if (!relative.value && relative.unit === 'minute') return tr('desktop.notes_time_now', 'just now');
        try {
            return new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto', style: 'short' }).format(relative.value, relative.unit);
        } catch (_) {
            return new Date(time).toLocaleDateString();
        }
    }

    registerStartSection({
        id: 'recent', order: 10, column: 'main',
        render: host => drawStartList(host, tr('codeStudio.startRecent', 'Recent files'), state.recentFiles.slice(0, START_RECENT).map(path => {
            const time = state.recentTimes.get(path);
            return {
                key: path, badge: path, name: baseName(path), detail: codeStudioDesktopPath(parentPath(path)), end: shortTimeAgo(time),
                title: codeStudioDesktopPath(path) + (time ? '\n' + new Date(time).toLocaleString() : ''),
                run: () => openFromStart(path), beside: () => openToSide(path),
                menu: () => [
                    { label: tr('desktop.context_open', 'Open'), icon: 'file', run: () => openFromStart(path) },
                    { label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', run: () => openToSide(path) },
                    { type: 'separator' },
                    { label: tr('codeStudio.workspaceForget', 'Remove from the list'), icon: 'close', run: () => changeRecentFiles(list => list.filter(entry => entry.path !== path)) }
                ]
            };
        }))
    });

    // The page has done its work with that: its tab goes, and the keyboard is in the file.
    async function openFromStart(path, onReady) {
        const target = state;
        try {
            await openFile(path, true, onReady);
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            return;
        }
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            const tab = activeTab();
            if (!tab || tab.path !== path) return; // something else was opened meanwhile
            const lost = document.activeElement === document.body || startPageIsShown();
            const start = state.openTabs.findIndex(other => other.kind === 'start');
            if (start >= 0) closeTab(start);
            if (lost) keyboardToEditor();
        });
    }

    /* ---- Opening something else ---- */

    registerStartSection({
        id: 'open', order: 30, column: 'main',
        render: host => drawStartList(host, tr('codeStudio.startOpen', 'Open and create'), ['new-file', 'open-file-dialog', 'go-to-file', 'command-palette'].filter(id => commandTable.has(id)).map(id => {
            const { icon, shortcut } = commandTable.get(id);
            return { key: id, plain: true, icon, name: commandLabel(id), end: shortcut ? shortcutText(shortcut) : '', keys: !!shortcut, title: commandTitle(id), reason: commandReason(id), run: () => runCommand(id) };
        }))
    });

    /* ---- What can be run ---- */

    registerStartSection({
        id: 'run', order: 10, column: 'side',
        render: host => {
            const entries = window.CodeStudioRunEntries.startersFirst(runEntries().filter(entry => entry !== CURRENT_FILE_ENTRY));
            const items = entries.slice(0, entries.length > START_RUN + 1 ? START_RUN : START_RUN + 1).map(entry => ({
                key: entry.id, icon: 'run', tone: 'success', name: runEntryLabel(entry), detail: entry.command, code: true, title: entry.command,
                reason: !runEntryAvailable(entry) ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : workspaceIsLost() ? startOfflineText() : '',
                run: () => {
                    selectRunEntry(entry);
                    runCommand('run-entry');
                }
            }));
            if (entries.length > items.length) items.push({ key: 'more', plain: true, icon: 'more', name: moreText(entries.length - items.length), run: () => openMenu(host.querySelector('[data-key="more"]'), runEntryMenu, { label: tr('codeStudio.runWhat', 'Run') }) });
            return drawStartList(host, tr('codeStudio.startRun', 'Run'), items);
        }
    });

    function moreText(count) {
        return tr('codeStudio.startMore', '{{count}} more', { count: formatNumber(count) });
    }

    /* ---- The workspaces ---- */

    registerStartSection({
        id: 'workspaces', order: 20, column: 'side',
        render: host => {
            const all = [WS_MODEL.localWorkspace(), ...state.workspaces.filter(ws => ws.kind === 'ssh')];
            const shown = all.slice(0, START_WORKSPACES);
            const current = all.find(ws => ws.id === state.workspaceId);
            if (current && !shown.includes(current)) shown[START_WORKSPACES - 1] = current;
            const items = shown.map(startWorkspaceItem);
            if (all.length > shown.length) items.push({ key: 'more', plain: true, icon: 'more', name: moreText(all.length - shown.length), run: () => openWorkspaceMenu(host.querySelector('[data-key="more"]')) });
            items.push({ key: 'connect', plain: true, icon: 'plus', name: tr('codeStudio.startConnect', 'Connect via SSH'), title: commandTitle('workspace-connect'), reason: commandReason('workspace-connect'), run: () => runCommand('workspace-connect') });
            return drawStartList(host, tr('codeStudio.workspaceMenu', 'Workspaces'), items);
        }
    });

    function startWorkspaceItem(ws) {
        const remote = ws.kind === 'ssh';
        const current = ws.id === state.workspaceId;
        const status = current && remote ? workspaceChipState() : '';
        const opening = state.workspaceSwitchTarget === ws.id;
        return {
            key: ws.id, icon: remote ? 'server' : 'folder', current,
            name: remote ? ws.label || ws.deviceName || ws.host : state.projectNames[ws.id] || tr('codeStudio.workspaceRoot', 'Workspace'),
            detail: remote ? `SSH, ${WS_MODEL.displayRoot(ws)}` : tr('codeStudio.startLocal', 'Local container'),
            end: opening ? workspaceStatusText('connecting') : status && status !== 'connected' ? workspaceStatusText(status) : current ? tr('codeStudio.startCurrent', 'open') : '',
            title: remote ? `${workspaceHostLabel(ws)}:${ws.root}` : '/workspace',
            run: () => (current ? showView('files', { focus: true }) : switchWorkspace(ws.id))
        };
    }

    /* ---- Tasks in the code ---- */

    registerStartSection({
        id: 'tasks', order: 30, column: 'side',
        render: host => {
            readStartTasks();
            const { list, more } = state.startTasks;
            const items = list.slice(0, list.length > START_TASKS + 1 ? START_TASKS : START_TASKS + 1).map(task => ({
                key: `${task.path}:${task.line}`, tag: task.tag, tone: task.tag === 'FIXME' ? 'danger' : 'warning', name: task.text,
                end: `${baseName(task.path)}:${task.line}`, title: `${codeStudioDesktopPath(task.path)}:${task.line}\n${task.text}`,
                run: () => openFromStart(task.path, () => jumpToLine(task.line, 1, false)), beside: () => openToSide(task.path)
            }));
            if (list.length > items.length) {
                items.push({ key: 'more', plain: true, icon: 'search', name: more ? tr('codeStudio.startAllTasks', 'Show all') : tr('codeStudio.startAllTasksCount', 'Show all {{count}}', { count: formatNumber(list.length) }), run: showAllTasks });
            }
            return drawStartList(host, tr('codeStudio.startTasks', 'Open tasks in the code'), items);
        }
    });

    // Asks once and then only after something in the files has changed. What is known stays on screen until the answer is here.
    function readStartTasks() {
        const target = state;
        const known = target.startTasks || (target.startTasks = { list: [], more: false, workspace: '', request: null, stale: true });
        if (known.workspace !== target.workspaceId) Object.assign(known, { list: [], more: false, workspace: target.workspaceId, request: null, stale: true });
        if (!target.booted || !known.stale || known.request) return;
        known.stale = false;
        const request = known.request = Symbol('tasks');
        const current = () => isLiveInstance(target) && known.request === request;
        requestsOf(target)(() => apiClient.search({ q: START_MODEL.TASK_QUERY, regex: 'true', case: 'true', whole: 'false', limit: String(START_MODEL.TASK_LIMIT) })).then(answer => {
            if (!current()) return;
            known.request = null;
            Object.assign(known, { list: START_MODEL.tasksOf(answer.results, target.recentFiles), more: answer.truncated === true });
            runWithInstance(target, () => refreshStartPage('tasks'));
        }, () => { if (current()) known.request = null; }); // Without an answer the list is not there. The next change asks again.
    }

    function startTasksChanged() {
        if (!state.startTasks) return;
        state.startTasks.stale = true;
        refreshStartPage('tasks');
    }

    function showAllTasks() {
        showView('search');
        const form = searchForm();
        Object.assign(form.elements.regex, { checked: true });
        Object.assign(form.elements.case, { checked: true });
        Object.assign(form.elements.whole, { checked: false });
        form.elements.include.value = form.elements.exclude.value = '';
        form.elements.q.value = START_MODEL.TASK_QUERY;
        runSearch();
        focusSearch();
    }

    on('file-save', startTasksChanged);
    on('agent-turn', event => {
        refreshStartPage('aura');
        if (event && event.phase === 'end') startTasksChanged();
    });
    on('workspace', () => {
        refreshStartPage();
        if (startPageIsShown() && document.activeElement === document.body && studioHasFocus()) focusStartPage();
    });

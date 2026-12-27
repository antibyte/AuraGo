    // File drafts never leave the browser for search or comparison. The server lists metadata for its own two sources.
    function recoveryTitle() { return commandLabel('recovery'); }

    function recoveryTime(item) {
        return gitDateFormat('recovery', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(item.created_at));
    }

    function recoveryStatus() {
        const tab = activeTab();
        if (!isSourceTab(tab) || tab.problem) return null;
        const status = (recovery, text, icon, tone) => ({
            text, icon, tone, short: '', dataset: { recovery }, title: recoveryTitle(), run: () => openRecovery()
        });
        if (!tab.modified) return status('saved', tr('codeStudio.saved', 'Saved'), 'check');
        if (!draftsWanted() || !mayHaveDraft(tab) || tab.draftExcluded || draftTrouble()) {
            return status('off', tr('codeStudio.recoveryOff', 'No recovery copy. Save manually.'), 'warning', 'warning');
        }
        const { draft } = tab;
        if (draft && !tab.draftSince && draft.revision === (tab.revision || 0) && !draftStore.unconfirmed.has(draft.key)) {
            return status('backed', tr('codeStudio.recoveryBacked', 'Backed up in this browser'), 'history');
        }
        return status('pending', tr('codeStudio.unsavedChanges', 'Unsaved changes'), 'edit');
    }

    registerStatusItem({ id: 'recovery', side: 'left', order: 65, render: recoveryStatus });
    on('drafts', () => drawEditorState());
    on('settings', () => drawEditorState());

    async function openRecovery(filter = '') {
        const target = state;
        const ask = requestsOf(target);
        let timer, controller, local;
        const readLocal = () => draftsOfWorkspace(target.workspaceId).then(async drafts => {
            const files = drafts.filter(draft => draft.kind === 'file');
            const shown = await shownDrafts(files.map(draft => draft.key));
            return files.map(draft => ({
                kind: 'draft', path: draft.path, draft, shown: shown.has(draft.key), created_at: new Date(draft.at).toISOString()
            }));
        });
        const choice = await openStudioDialog({
            className: 'cs-recovery', cancelValue: null,
            markup: `<header><strong data-dialog-title>${esc(recoveryTitle())}</strong>
                <button type="button" class="cs-iconbtn" data-cancel aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('close', 16)}</button></header>
                <input type="search" autocomplete="off" spellcheck="false" aria-label="${esc(tr('codeStudio.search', 'Search'))}" placeholder="${esc(tr('codeStudio.recoveryFind', 'Search by file or task'))}">
                <div role="status"></div><div class="cs-recovery-list cs-scroll"></div>`,
            wire(box, close) {
                const input = box.querySelector('input');
                const list = box.querySelector('.cs-recovery-list');
                const status = box.querySelector('[role=status]');
                const load = bind(async () => {
                    const query = input.value.trim();
                    const request = controller = new AbortController();
                    const [drafts, server] = await Promise.allSettled([local ||= readLocal(), ask(() => apiClient.recovery(query, request.signal))]);
                    if (!ask.here() || request.signal.aborted || !box.isConnected) return;
                    runWithInstance(target, () => {
                        const items = (drafts.value || []).filter(item => item.path.toLowerCase().includes(query.toLowerCase()));
                        items.push(...(server.value?.items || []));
                        items.sort((a, b) => Number(!!a.shown) - Number(!!b.shown) || Date.parse(b.created_at) - Date.parse(a.created_at));
                        list.replaceChildren(...items.map(item => recoveryRow(item, close)));
                        const failure = drafts.reason || server.reason;
                        setText(status, failure ? errorText(failure) : server.value?.truncated ? tr('codeStudio.recoveryLimit', 'More versions are available. Narrow the search.')
                            : items.length ? '' : tr('codeStudio.draftsNone', 'There are none.'));
                    });
                });
                const refresh = () => {
                    clearTimeout(timer);
                    controller?.abort();
                    list.replaceChildren();
                    setText(status, tr('codeStudio.loading', 'Loading…'));
                    timer = setTimeout(load, 150);
                };
                box.querySelector('[data-cancel]').addEventListener('click', () => close(null));
                input.value = filter;
                input.addEventListener('input', refresh);
                refresh();
                return input;
            }
        });
        clearTimeout(timer);
        controller?.abort();
        if (!choice || !ask.here()) return;
        const { action, item } = choice;
        const { draft, path, id } = item;
        if (item.kind === 'history') return runWithInstance(target, () => compareVersions(path, item));
        if (item.kind === 'checkpoint') return runWithInstance(target, () => openCheckpointDiff(id, item, { after: action === 'after' }));
        try {
            if (action === 'discard') {
                const agreed = await runAsyncStep(target, () => confirmValue(tr('codeStudio.draftDiscardAsk', 'Discard the unsaved text of {{name}}? This cannot be undone.', { name: path }), {
                    detail: recoveryTime(item), confirmLabel: tr('codeStudio.discard', 'Discard')
                }));
                if (!agreed || (await shownDrafts([draft.key])).has(draft.key) || !ask.here()) return;
                await removeDraft(draft);
                if (ask.here()) runWithInstance(target, () => openRecovery(filter));
                return;
            }
            const text = await readDraftText(draft);
            if (!ask.here()) return;
            if (text === null) return runWithInstance(target, () => flashStatus(tr('codeStudio.recoveryGone', 'This copy can no longer be read.'), 6000));
            if (action === 'copy') {
                if (!runWithInstance(target, mayChangeFiles)) return;
                const folder = parentPath(path);
                const taken = new Set((target.treeCache[folder] || []).map(entry => baseName(entry.path)));
                for (const tab of target.openTabs) if (tab.path && parentPath(tab.path) === folder) taken.add(baseName(tab.path));
                const copy = joinPath(folder, FILE_MOVES.copyName(baseName(path), taken, false));
                await SURELY.write(ask, copy, text, { createOnly: true });
                if (ask.here()) await runAsyncStep(target, () => {
                    filesChangedOnDisk([copy]);
                    return openFile(copy);
                });
                return;
            }
            runWithInstance(target, () => {
                const left = { type: 'text', path, text, label: draft.id, name: recoveryTime(item) };
                const current = openFileTab(path);
                openDiff(left, { type: current && current.draft?.id !== draft.id ? 'file' : 'disk', path });
            });
        } catch (err) {
            if (ask.here()) runWithInstance(target, () => showNotice({ text: errorText(err), tone: 'warning' }));
        }
    }

    function recoveryRow(item, close) {
        const row = document.createElement('div');
        row.dataset.recoveryKind = item.kind;
        const title = item.kind === 'draft' ? tr('codeStudio.recoveryDraft', 'Draft') : item.kind === 'history' ? tr('codeStudio.settingsHistory', 'Local history') : 'Aura';
        const label = [title, item.shown && tr('codeStudio.fileNow', 'File now'), recoveryTime(item), item.label].filter(Boolean).join(' · ');
        row.innerHTML = `<div><strong>${signHTML(codeStudioDesktopPath(item.path))}</strong><small>${signHTML(label)}</small></div>`;
        const action = (id, name) => {
            const button = studioButton('cs-btn', () => close({ action: id, item }));
            button.dataset.recover = id;
            button.textContent = name;
            row.append(button);
        };
        action('compare', tr('codeStudio.compare', 'Compare'));
        if (item.kind === 'checkpoint') action('after', tr('codeStudio.checkpointAfter', 'After the task'));
        if (item.kind === 'draft') {
            if (canWrite()) action('copy', tr('codeStudio.recoveryCopy', 'Save a copy'));
            if (!item.shown) action('discard', tr('codeStudio.discard', 'Discard'));
        }
        return row;
    }

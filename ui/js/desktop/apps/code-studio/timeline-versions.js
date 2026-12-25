    // The versions of the local history: read for the timeline, compared, brought back and deleted. The server keeps them (see
    // code_studio_history.go). In an open file an old version comes back as an edit that can be undone; a file that nobody has
    // open is written by the server, which keeps what was there before.

    const HISTORY_SETTING = 'code_studio.local_history'; // of the desktop: it counts for all workspaces and all windows

    function newVersionList() { return { path: '', list: null, enabled: true, skipped: '', error: '', loading: false, stale: true }; }

    async function readFileVersions(path) {
        const target = state;
        const { versions } = fileTimeline();
        const ask = requestsOf(target);
        const request = versions.request = Symbol();
        Object.assign(versions, { loading: true, stale: false, error: '' }, versions.path !== path && { path, list: null, skipped: '', enabled: true });
        let answer = null;
        let failure = null;
        try {
            answer = await ask(() => apiClient.fileHistory(path));
        } catch (err) {
            if (err.code === 'workspace_changed') return;
            failure = err;
        }
        if (versions.request !== request || !ask.here()) return;
        runWithInstance(target, () => {
            Object.assign(versions, { loading: false, error: failure ? errorText(failure) : '' });
            if (answer) Object.assign(versions, { list: Array.isArray(answer.versions) ? answer.versions : [], enabled: answer.enabled !== false, skipped: String(answer.skipped || '') });
            renderTimeline();
        });
    }

    // The versions of a file are others now: it was saved, brought back, or its history is gone.
    function versionsChanged(path) {
        const { versions } = fileTimeline();
        if (path && versions.path !== path) return;
        versions.stale = true;
        renderTimeline();
    }

    on('files-changed', ({ paths = [''] }) => paths.forEach(versionsChanged));

    /* ---- Comparing ---- */

    function versionTime(version) { return gitAbsoluteDate(version.created_at); }

    registerDocSource('history', async ({ id, name }, { signal }) => {
        const version = await apiClient.historyVersion(id, signal);
        return { text: version.content, label: name || runWithInstance(state, () => versionTime(version)) };
    });

    function versionSide(path, version) {
        return version ? { type: 'history', id: version.id, path, name: versionTime(version) } : { type: 'file', path, name: tr('codeStudio.fileNow', 'File now') };
    }

    // left and right: versions, null for the file as it is now. The tab gives way to the next version that is only looked at.
    function compareVersions(path, left, right = null) {
        const key = ['history', path, left.id, right ? right.id : ''].join('\n');
        const tabs = state.openTabs.filter(tab => tab.kind === 'diff');
        const open = tabs.find(tab => tab.key === key);
        const reuse = !open && tabs.find(tab => tab.preview && !tab.pinned);
        if (reuse) reuse.key = key;
        closeDockOverlays();
        return openEditorKind('diff', {
            key, title: `${baseName(path)} (${versionTime(left)})`, path, language: languageForPath(path),
            left: open ? open.left : versionSide(path, left), right: open ? open.right : versionSide(path, right),
            commitHash: '', gitPath: '', stashHash: '', preview: !open || !!open.preview
        });
    }

    // Asked by the kind "diff" as long as it has no editor of its own for two versions.
    function tabComparesHistory(tab) { return [tab.left, tab.right].some(source => !!source && source.type === 'history'); }

    function openTimelineVersion(path, row) {
        const tab = textTabOf(path);
        const { left } = TIMELINE_MODEL.rowSides(row, !!tab && tab.modified);
        compareVersions(path, left.id === row.version.id ? row.version : row.before);
    }

    // The version in the tab in front, for the commands.
    function versionInFront() {
        const tab = activeTab();
        const side = tab && tab.kind === 'diff' && [tab.left, tab.right].find(source => source && source.type === 'history');
        return side ? { version: { id: side.id }, path: side.path || tab.path, time: side.name || '' } : null;
    }

    /* ---- Bringing back ---- */

    async function restoreFileVersion(path, version, time = versionTime(version)) {
        const target = state;
        if (!canWrite()) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 5000);
            return;
        }
        const ask = requestsOf(target);
        const text = tr('codeStudio.historyRestored', '{{name}} is back as of {{time}}', { name: baseName(path), time });
        try {
            const old = await ask(() => apiClient.historyVersion(version.id));
            const tab = textTabOf(path, target);
            if (tab && !tab.problem && !tabIsUnread(tab)) runWithInstance(target, () => restoreIntoTab(tab, old.content, text));
            else await restoreOnDisk(target, ask, path, version, text);
        } catch (err) {
            if (err.code === 'workspace_changed' || !isLiveInstance(target)) return;
            runWithInstance(target, () => {
                showOperationError(err);
                versionsChanged(path);
            });
        }
    }

    // The text of the editor becomes the old one, in one step.
    function restoreIntoTab(tab, content, text) {
        const next = tab.mixed ? DOC.splitDiskText(content) : DOC.plainText(content);
        const changed = applyTabChanges(tab, textChanges(tab, next.text), 'input.restore');
        if (!tabIsShown(tab)) openFile(tab.path);
        if (!changed) {
            showNotice({ text: tr('codeStudio.historySame', '{{name}} already has this text', { name: baseName(tab.path) }) });
            return;
        }
        const after = tabDocument(tab);
        showNotice({
            text, tone: 'success', detail: tab.modified && editorSettings().autoSave === 'off' ? tr('codeStudio.historyNotSaved', 'It is not saved yet.') : '',
            actions: [{ id: 'undo', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: () => {
                if (DOC.sameText(tabDocument(tab), after)) undoTab(tab);
                else showNotice({ text: tr('codeStudio.historyMoved', 'The text was changed since then. Undo it step by step in the editor.') });
            } }]
        });
    }

    async function restoreOnDisk(target, ask, path, version, text) {
        let before = '';
        try {
            before = (await ask(() => apiClient.file(path))).sha;
        } catch (err) {
            if (!['gone', 'missing'].includes(DOC.readErrorKind(err))) throw err;
        }
        // The server writes only while the file is still this one, or still not there.
        const done = await ask(() => apiClient.restoreVersion({ id: version.id, sha: before }));
        const answer = before ? await ask(() => apiClient.fileHistory(path)).catch(() => null) : null;
        const old = answer && (answer.versions || []).find(item => item.sha === before);
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const show = filesAreBack(path);
            if (old && before !== done.sha) offerUndo({ text, answers: [{ kept: [{ path, id: old.id, sha: done.sha }] }], restored: show });
            else showNotice({ text, tone: 'success' });
            lookAgainEverywhere(target.workspaceId, [path]);
            show([path]);
            lspNotifyFilesChanged([{ path, type: before ? 2 : 1 }]);
            scheduleGitRefresh();
            versionsChanged(path);
        });
    }

    /* ---- Deleting ---- */

    // path: '' for all files of the workspace.
    async function deleteHistory(path = '') {
        const target = state;
        const { versions } = fileTimeline();
        const count = path && versions.path === path && versions.list ? versions.list.length : 0;
        const name = baseName(path);
        const for1 = [count === 1 ? tr('codeStudio.historyDeleteOne', 'One version is deleted.') : count ? tr('codeStudio.historyDeleteCount', '{{count}} versions are deleted.', { count: formatNumber(count) }) : '',
            tr('codeStudio.historyDeleteKeeps', 'The file itself and its commits stay. This cannot be undone.')].filter(Boolean).join(' ');
        const answer = await askChoice({
            title: path ? tr('codeStudio.historyDeleteTitle', 'Delete the local history of {{name}}?', { name }) : tr('codeStudio.historyDeleteAllTitle', 'Delete the local history of all files?'),
            message: path ? for1 : tr('codeStudio.historyDeleteAllText', 'All versions of this workspace are deleted, and with them the way back for files you have deleted. The files themselves and the commits stay. This cannot be undone.'),
            choices: [{ id: 'delete', label: tr('codeStudio.historyDelete', 'Delete history'), kind: 'danger', icon: 'trash' }]
        });
        if (answer !== 'delete' || !isLiveInstance(target)) return;
        const ask = requestsOf(target);
        try {
            const { deleted = 0 } = await ask(() => apiClient.deleteHistory(path)) || {};
            runWithInstance(target, () => {
                const { saves } = fileTimeline();
                if (path) saves.delete(path);
                else {
                    saves.clear();
                    // Their contents are gone with the history.
                    target.removals = (target.removals || []).filter(entry => entry.workspaceId !== target.workspaceId || !entry.count);
                }
                showNotice({ text: deleted === 1 ? tr('codeStudio.historyDeletedOne', 'One version deleted') : tr('codeStudio.historyDeleted', '{{count}} versions deleted', { count: formatNumber(deleted) }), tone: 'success' });
                versionsChanged(path);
            });
        } catch (err) {
            if (err.code !== 'workspace_changed' && isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    /* ---- Menu and commands ---- */

    function versionMenuItems(path, row) {
        const { version, before, now } = row;
        const readOnly = canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return [
            { id: 'compare', label: tr('codeStudio.historyCompare', 'Compare with the file now'), icon: 'compare', run: () => compareVersions(path, version) },
            { id: 'changed', label: tr('codeStudio.historyChanged', 'Show what this version changed'), icon: 'diff', disabled: !before, reason: tr('codeStudio.historyFirst', 'It is the oldest version.'), run: () => compareVersions(path, before, now ? null : version) },
            { separator: true },
            { id: 'restore', label: tr('codeStudio.historyRestore', 'Restore this version'), icon: 'file-restore', disabled: !!readOnly || now, reason: readOnly || tr('codeStudio.historyIsNow', 'The file is this version.'), run: () => restoreFileVersion(path, version) },
            { separator: true },
            { id: 'delete', label: tr('codeStudio.historyDeleteFile', 'Delete the history of this file\u2026'), icon: 'trash', tone: 'danger', disabled: !!readOnly, reason: readOnly, run: () => deleteHistory(path) }
        ];
    }

    function versionsInTimeline() {
        const { versions } = fileTimeline();
        return !!timelinePath() && versions.path === timelinePath() && !!(versions.list && versions.list.length);
    }

    registerStudioCommands('file', [
        ['timeline', () => tr('codeStudio.timelineShow', 'Show the timeline'), { icon: 'history', needsFile: false, why: () => tr('codeStudio.noFileOpen', 'No file open'), when: () => !!timelinePath(), run: () => showTimeline() }],
        ['history-restore', () => tr('codeStudio.historyRestore', 'Restore this version'), {
            icon: 'file-restore', writes: true, why: () => tr('codeStudio.historyNoVersion', 'Open a version from the timeline first.'), when: () => !!versionInFront(),
            run: () => { const { path, version, time } = versionInFront(); restoreFileVersion(path, version, time); }
        }],
        ['history-delete', () => tr('codeStudio.historyDeleteFile', 'Delete the history of this file\u2026'), {
            icon: 'trash', writes: true, why: () => tr('codeStudio.historyNothing', 'The timeline shows no versions of this file.'), when: () => versionsInTimeline(), run: () => deleteHistory(timelinePath())
        }],
        ['history-delete-all', () => tr('codeStudio.historyDeleteAll', 'Delete the history of all files\u2026'), { icon: 'trash', writes: true, run: () => deleteHistory() }]
    ]);

    /* ---- Settings ---- */

    // Opens the settings at one of their rows.
    function showSetting(id) {
        openEditorSettings();
        const view = state.settingsPage;
        const row = view && view.sections.flatMap(section => section.rows).find(item => item.id === id);
        if (!row) return;
        if (view.input.value) clearSettingsSearch(view);
        view.list.scrollTop += row.element.getBoundingClientRect().top - view.list.getBoundingClientRect().top - 24;
        const field = row.element.querySelector('.cs-settings-control :is(button, select, input):not(:disabled)');
        if (field) field.focus({ preventScroll: true });
    }

    // Two rows for settingsSections(): the switch, which belongs to the whole desktop, and the way to get rid of what is there.
    function historySettingRows() {
        const label = tr('codeStudio.settingsHistory', 'Local history');
        const model = state.historySetting || (state.historySetting = { on: null, trouble: '', saving: false });
        const target = state;
        const draw = () => { if (isLiveInstance(target)) runWithInstance(target, refreshSettingsPage); };
        let button;
        const save = async on => {
            const before = model.on;
            Object.assign(model, { on, saving: true });
            draw();
            try {
                await api('/api/desktop/settings', { method: 'PUT', body: JSON.stringify({ settings: { [HISTORY_SETTING]: String(on) } }) });
            } catch (err) {
                model.on = before;
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            }
            model.saving = false;
            draw();
            if (isLiveInstance(target)) runWithInstance(target, () => versionsChanged());
        };
        const read = async () => {
            try {
                const { settings } = await api('/api/desktop/settings');
                Object.assign(model, { on: !settings || settings[HISTORY_SETTING] !== 'false', trouble: '' });
            } catch (err) {
                model.trouble = err.status === 401 || err.status === 403 ? tr('codeStudio.settingsAuraForbidden', 'Only an administrator can change this') : errorText(err);
            }
            draw();
        };
        return [{
            id: 'localHistory', label, shared: true, words: ['timeline', 'versions', 'backup', 'verlauf', 'versionen', 'zeitachse', 'sicherung'],
            hint: tr('codeStudio.settingsHistoryHint', 'AuraGo keeps a version of a text for every save: up to 100 per file, for 30 days, in all workspaces. Files whose names point to passwords or keys are left out. A password in an ordinary file is kept with it.'),
            control() {
                button = studioButton('cs-settings-switch', () => { if (model.on !== null && !model.saving) save(!model.on); });
                button.dataset.setting = 'localHistory';
                setAttribute(button, 'role', 'switch');
                setAttribute(button, 'aria-label', label);
                read();
                return button;
            },
            update() {
                const reason = model.trouble || (canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
                setAttribute(button, 'aria-checked', String(model.on !== false));
                button.disabled = model.on === null || !!reason;
                setAttribute(button, 'title', reason || null);
            }
        }, {
            id: 'historyDelete', label: tr('codeStudio.settingsHistoryDelete', 'Clear the local history'), words: ['timeline', 'versions', 'delete', 'privacy', 'verlauf', 'löschen', 'datenschutz'],
            hint: tr('codeStudio.settingsHistoryDeleteHint', 'Deletes the versions of all files in this workspace. For a single file, use its timeline.'),
            control() {
                const clear = studioButton('cs-btn', () => deleteHistory());
                clear.dataset.setting = 'historyDelete';
                clear.innerHTML = `${csIcon('trash', 14)}<span>${esc(tr('codeStudio.historyDelete', 'Delete history'))}</span>`;
                clear.disabled = !canWrite();
                return clear;
            },
            update() {}
        }];
    }

    // What is said after a replace, and the way back. The replace itself is in replace.js.

    // Takes a replace back: a closed file while nobody has written it since, an open one while its text is the same.
    function undoProjectReplace(ask, records) {
        const changed = () => Object.assign(new Error(tr('codeStudio.fileChangedSince', 'The file has changed since.')), { code: 'file_changed' });
        return window.CodeStudioUndoModel.bringBack(records, record => ask(() => {
            if (!record.tab) return apiClient.writeFile(record.path, record.content, false, record.sha);
            if (!state.openTabs.includes(record.tab) || projectReplaceTabText(record.tab) !== record.after) throw changed();
            return applyProjectReplaceToTab(record.tab, { changes: record.changes, content: record.before }, projectReplaceSnapshot(record.tab));
        }));
    }

    // The window shows another workspace now. Counts what was written there; tabs of that workspace are closed.
    function stopProjectReplace(report, count, workspaceId) {
        const records = report.undo.filter(record => !record.tab);
        updateProjectReplaceControls();
        keepUndo(workspaceId, {
            text: report.left ? tr('codeStudio.replaceStopped', 'Replacing stopped after {{done}} of {{count}} files because the workspace was changed.', { done: records.length, count }) : replaceSummary(report),
            count: records.length, bringBack: (ask, items = records) => undoProjectReplace(ask, items)
        });
    }

    function replaceSummary(report) {
        return report.files === 1
            ? tr('codeStudio.replaceDoneFile', 'Replaced {{count}} in {{name}}', { count: report.count, name: baseName(report.names[0]) })
            : tr('codeStudio.replaceSummary', 'Replaced {{count}} occurrences in {{files}} files.', { count: report.count, files: report.files });
    }

    function finishProjectReplace(report) {
        state.projectReplaceReport = report;
        const summary = replaceSummary(report);
        const unsaved = report.buffers ? countedText('codeStudio.replaceUnsavedNote', ['1 open file was changed in the editor and is not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.', '{{count}} open files were changed in the editor and are not saved yet.'], report.buffers, 0) : '';
        const skipped = report.skipped.length ? tr('codeStudio.replaceSkipped', 'Files left out: {{count}}.', { count: report.skipped.length }) : '';
        if (report.mode !== 'one' || report.skipped.length) {
            appendOutput([summary, unsaved, ...report.skipped].filter(Boolean).join('\n'), tr('codeStudio.replaceOne', 'Replace'));
        }
        if (report.files > report.buffers) scheduleGitRefresh();
        renderTabs();
        renderWindowMenus();
        renderStatus();
        updateProjectReplaceControls();
        if (!report.files && report.stale) {
            showNotice({ text: tr('codeStudio.replaceStale', 'The file changed since the search. Searching again.'), tone: 'warning' });
            return;
        }
        const records = report.undo;
        offerUndo({
            text: report.files ? summary : tr('codeStudio.undoNothingReplaced', 'Nothing was replaced'),
            detail: [report.mode === 'one' ? '' : unsaved, skipped].filter(Boolean).join(' '), tone: report.skipped.length ? 'warning' : '',
            count: records.length, bringBack: (ask, items = records) => undoProjectReplace(ask, items), restored: () => rerunProjectSearch(),
            actions: report.skipped.length ? [{ id: 'output', label: tr('codeStudio.showDetails', 'Details'), run: () => showView('output') }] : []
        });
    }

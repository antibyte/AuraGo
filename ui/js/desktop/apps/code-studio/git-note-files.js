    // The messages of the Git view that are about files, all in one form: the names stand below the message as buttons that lead
    // to the file.
    //
    //   showGitBlockedFiles(err, again)   Git refuses because it would replace them. again: the same action once more
    //   showGitDirtyNote(again)           an action needs a clean folder
    //   showGitUnstagedNote()             a rebase goes on only when everything is staged
    //   showGitMarkers(err, again, asIs)  files that would be committed with the marks of a conflict
    //   showGitUnsafeFiles(err, again)    giving up would lose what the local history cannot keep
    //   showGitKeptFiles(answers, since)  what an action has thrown away and the local history has
    //
    // note.files: { list: [{ path, title, isFolder, run }], count }   path is the full one of the workspace, count may be larger

    const GIT_NOTE_FILES = 6;

    function gitNoteFilesHTML({ list, count }) {
        const shown = list.slice(0, count > GIT_NOTE_FILES ? GIT_NOTE_FILES - 1 : GIT_NOTE_FILES);
        const rows = shown.map(({ path, title, isFolder }, index) => {
            const { name, folder } = GIT_MODEL.splitPath(path.slice(WORKSPACE_ROOT.length + 1));
            return `<li><button type="button" class="cs-git-note-file" data-git-note-file="${index}" title="${esc(signName(`${path.slice(WORKSPACE_ROOT.length + 1)}\n${title}`))}">${isFolder ? csIcon('folder', 14) : fileBadge(path)}<span class="cs-row-label">${fileNameHTML(name)}</span>${folder ? `<small>${signHTML(folder)}</small>` : ''}</button></li>`;
        });
        const more = count - shown.length;
        if (more > 0) rows.push(`<li class="cs-git-note-more">${esc(countedText('codeStudio.gitFilesMore', ['and 1 more file', '', 'and {{count}} more files'], more))}</li>`);
        return `<ul class="cs-git-note-files">${rows.join('')}</ul>`;
    }

    // The files that a refusal names: { count, paths }. The server names at most 20 of them.
    function gitErrorFiles({ body }) {
        const { count, paths } = body && body.files || {};
        const names = Array.isArray(paths) ? paths : [];
        return { count: Math.max(Number(count) || 0, names.length), paths: names };
    }

    // Paths of the repository; a slash at the end is a folder that Git does not look into. open(path, name) instead of the tree.
    function gitNoteFileList({ count, paths }, open, title = tr('codeStudio.showFolder', 'Show in the file tree')) {
        return {
            count: Math.max(Number(count) || 0, paths.length),
            list: paths.map(name => {
                const path = GIT_MODEL.workspacePath(state.gitRepository, name.replace(/\/$/, ''));
                return { path, title, isFolder: name.endsWith('/'), run: () => (open ? open(name) : revealFileInTree(path)) };
            })
        };
    }

    function gitStashAgain(again) {
        const target = state;
        const review = target.gitReview;
        return {
            id: 'stash', icon: 'stash', write: true, label: again ? tr('codeStudio.gitStashAgain', 'Stash and try again') : tr('codeStudio.gitStashPut', 'Stash changes'),
            run: async () => { if (await saveGitStash() && again && gitOwnerLive(target, review)) runWithInstance(target, again); }
        };
    }

    // The files are of two kinds. Open changes can be committed or put aside. A file that Git does not track, because it is new
    // or because of the .gitignore, would be replaced without a trace, so the user has to move it away himself; a stash takes the
    // new ones along, but none that Git ignores.
    function showGitBlockedFiles(err, again, stashes) {
        const { count, paths: named } = gitErrorFiles(err);
        // Where a file was deleted, something else stands now.
        const known = new Map(state.gitChanges.filter(change => change.worktree !== 'D').map(change => [change.path, change]));
        const ignored = named.filter(path => !known.has(path));
        const fresh = named.filter(path => known.has(path) && GIT_MODEL.isUntracked(GIT_MODEL.normalizeChange(known.get(path))));
        const changed = named.length - ignored.length - fresh.length;
        showGitNote({
            tone: 'warning',
            text: count ? countedText('codeStudio.gitInTheWay', ['1 file is in the way', '', '{{count}} files are in the way'], count) : tr('codeStudio.gitChangesInTheWay', 'Your open changes are in the way'),
            detail: [
                (changed > 0 || !named.length) && tr('codeStudio.gitWayChanged', 'Git would replace changes that are not committed. Commit or stash them first.'),
                changed > 0 && changed < named.length && tr('codeStudio.gitWayOthers', 'The others are new here, or Git ignores them. Nothing would bring them back: rename them or move them away first.'),
                !changed && named.length > 0 && tr('codeStudio.gitWayIgnoredOrNew', 'Git would replace these files, and nothing would bring them back. Rename them or move them away, then try again.'),
                tr('codeStudio.gitNothingChanged', 'Nothing was changed.')
            ].filter(Boolean).join(' '),
            files: named.length ? gitNoteFileList({ count, paths: named }) : null,
            actions: [
                !stashes && !ignored.length && gitCanStash() && gitStashAgain(again),
                named.length > 0 && again && { id: 'again', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), write: true, run: again }
            ].filter(Boolean)
        });
    }

    // Files that were in conflict and still have its marks. Such lines can belong into a file, so the user has the last word.
    function showGitMarkers(err, again, asIs) {
        const target = state;
        const review = target.gitReview;
        const { count, paths } = gitErrorFiles(err);
        const live = run => { if (gitOwnerLive(target, review)) runWithInstance(target, run); };
        // What was corrected and saved meanwhile is not staged yet.
        const retry = async () => {
            if (gitNeedsSave(paths, retry)) return;
            const fixed = state.gitChanges.filter(change => paths.includes(change.path) && change.worktree.trim()).map(change => change.path);
            if (!fixed.length || await stageGitPaths(fixed)) live(() => gitWhenFree(again));
        };
        showGitNote({
            tone: 'warning',
            text: countedText('codeStudio.gitMarkersIn', ['1 file still has conflict marks', '', '{{count}} files still have conflict marks'], count),
            detail: tr('codeStudio.gitMarkersHint', 'Nothing was committed. Resolve what is left in the editor, then go on here.'),
            files: gitNoteFileList({ count, paths }, openGitMarkers, tr('codeStudio.gitMarkersOpen', 'Open at the first mark')),
            actions: [
                again && { id: 'again', icon: 'check', label: tr('codeStudio.gitMarkersAgain', 'Stage and go on'), write: true, run: retry },
                asIs && { id: 'as-is', label: tr('codeStudio.gitMarkersAsIs', 'Commit them as they are'), write: true, run: asIs }
            ].filter(Boolean)
        });
    }

    function openGitMarkers(name) {
        revealGitEditor();
        return openFile(GIT_MODEL.workspacePath(state.gitRepository, name), true, tab => {
            const lines = String(editorValue(tab)).split('\n');
            const [block] = CONFLICTS.conflictBlocks(lines);
            const line = block ? block.start : lines.findIndex(text => /^(<{7,}|>{7,}|[|]{7,})(\s|$)/.test(text));
            if (line >= 0) jumpToLine(line + 1, 1, false);
        });
    }

    // Whoever gives up an operation gets his changes since its start back from the local history, except those that it cannot
    // take. The server then leaves everything as it is.
    function showGitUnsafeFiles(err, again) {
        const files = gitErrorFiles(err);
        showGitNote({
            tone: 'warning',
            text: countedText('codeStudio.gitUnsafe', ['1 file would be lost', '', '{{count}} files would be lost'], files.count || 1),
            detail: `${tr('codeStudio.gitGiveUpUnsafe', 'You have changed these files since the operation began, and the local history cannot keep them. Copy what you still need. Then discard the changes or move the files away, and try again.')} ${tr('codeStudio.gitNothingChanged', 'Nothing was changed.')}`,
            files: files.paths.length ? gitNoteFileList(files) : null,
            actions: again ? [{ id: 'again', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), write: true, run: again }] : []
        });
    }

    function showGitDirtyNote(again) {
        showGitNote({ tone: 'warning', text: errorText({ code: 'git_dirty', status: 409 }), actions: gitCanStash() ? [gitStashAgain(again)] : [] });
    }

    // A rebase goes on with what is staged and with nothing else, so it waits until every change of a known file is staged.
    function showGitUnstagedNote() {
        const target = state;
        const review = target.gitReview;
        const paths = gitChangeGroups().changes.filter(change => !GIT_MODEL.isUntracked(change)).map(change => change.path);
        showGitNote({
            tone: 'warning',
            text: countedText('codeStudio.gitNotStaged', ['1 file has changes that are not staged', '', '{{count}} files have changes that are not staged'], paths.length || 1),
            detail: tr('codeStudio.gitNotStagedHint', 'The rebase takes over what is staged. Stage the changes that belong to it and discard the others.'),
            files: paths.length ? gitNoteFileList({ count: paths.length, paths }) : null,
            actions: paths.length ? [{
                id: 'stage', icon: 'plus', write: true, label: tr('codeStudio.gitStageGoOn', 'Stage all and continue'),
                run: async () => { if (await stageGitPaths(paths) !== false && gitOwnerLive(target, review)) runWithInstance(target, () => gitWhenFree(continueGitOperation)); }
            }] : []
        });
    }

    // Resolved conflicts and other changes that went with a commit that was left out, or with an operation that was given up.
    // Returns whether there was something to say.
    function showGitKeptFiles(answers, text) {
        const { kept, lost } = window.CodeStudioUndoModel.readKept(...answers);
        if (!kept.length && !lost.count) return false;
        const title = tr('codeStudio.historyCompare', 'Compare with the file now');
        showView('git');
        showGitNote({
            tone: lost.count ? 'warning' : 'info', text,
            detail: [kept.length && countedText('codeStudio.gitKeptThere', ['What you had changed in this file is in its local history.', '', 'What you had changed in these files is in their local history.'], kept.length), keptText(lost)].filter(Boolean).join(' '),
            files: kept.length ? { count: kept.length, list: kept.map(({ path, id }) => ({ path, title, run: () => compareVersions(path, { id, created_at: new Date().toISOString() }) })) } : null
        });
        return true;
    }

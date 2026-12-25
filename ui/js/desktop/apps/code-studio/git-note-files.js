    // The messages of the Git view that are about files, all in one form: the names stand below the message as buttons that lead
    // to the file.
    //
    //   showGitBlockedFiles(err, again)   Git refuses because it would replace them. again: the same action once more
    //   showGitDirtyNote(again)           an action needs a clean folder
    //   showGitUnstagedNote()             a rebase goes on only when everything is staged
    //   showGitKeptFiles(answers, since)  what an action has thrown away and the local history has
    //
    // note.files: { list: [{ path, title, run }], count }   path is the full one of the workspace, count may be larger

    const GIT_NOTE_FILES = 6;

    function gitNoteFilesHTML({ list, count }) {
        const shown = list.slice(0, count > GIT_NOTE_FILES ? GIT_NOTE_FILES - 1 : GIT_NOTE_FILES);
        const rows = shown.map(({ path, title }, index) => {
            const { name, folder } = GIT_MODEL.splitPath(path.slice(WORKSPACE_ROOT.length + 1));
            return `<li><button type="button" class="cs-git-note-file" data-git-note-file="${index}" title="${esc(`${path.slice(WORKSPACE_ROOT.length + 1)}\n${title}`)}">${fileBadge(path)}<span class="cs-row-label">${fileNameHTML(name)}</span>${folder ? `<small dir="auto">${esc(folder)}</small>` : ''}</button></li>`;
        });
        const more = count - shown.length;
        if (more > 0) rows.push(`<li class="cs-git-note-more">${esc(countedText('codeStudio.gitFilesMore', ['and 1 more file', '', 'and {{count}} more files'], more))}</li>`);
        return `<ul class="cs-git-note-files">${rows.join('')}</ul>`;
    }

    // { count, paths } of an answer, with paths of the repository.
    function gitNoteFileList({ count, paths }) {
        const title = tr('codeStudio.showFolder', 'Show in the file tree');
        return {
            count: Math.max(Number(count) || 0, paths.length),
            list: paths.map(name => GIT_MODEL.workspacePath(state.gitRepository, name)).map(path => ({ path, title, run: () => revealFileInTree(path) }))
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
    function showGitBlockedFiles(err, again) {
        const { files } = err.body || {};
        const named = files && Array.isArray(files.paths) ? files.paths : [];
        const known = new Map(state.gitChanges.map(change => [change.path, change]));
        const ignored = named.filter(path => !known.has(path));
        const fresh = named.filter(path => known.has(path) && GIT_MODEL.isUntracked(GIT_MODEL.normalizeChange(known.get(path))));
        const changed = named.length - ignored.length - fresh.length;
        const count = files ? Math.max(Number(files.count) || 0, named.length) : 0;
        showGitNote({
            tone: 'warning',
            text: count ? countedText('codeStudio.gitInTheWay', ['1 file is in the way', '', '{{count}} files are in the way'], count) : tr('codeStudio.gitChangesInTheWay', 'Your open changes are in the way'),
            detail: [
                (changed > 0 || !named.length) && tr('codeStudio.gitWayChanged', 'Git would replace changes that are not committed. Commit or stash them first.'),
                fresh.length > 0 && tr('codeStudio.gitWayNew', 'Git would replace files that are new here. Commit them, stash them or move them away.'),
                ignored.length > 0 && tr('codeStudio.gitWayIgnored', 'Git would replace files that it ignores here, and nothing would bring them back. Rename or move them first.'),
                tr('codeStudio.gitNothingChanged', 'Nothing was changed.')
            ].filter(Boolean).join(' '),
            files: named.length ? gitNoteFileList({ count, paths: named }) : null,
            actions: [
                !ignored.length && gitCanStash() && gitStashAgain(again),
                named.length > 0 && again && { id: 'again', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), write: true, run: again }
            ].filter(Boolean)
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

    // What went wrong, in the language of the user: errorText(err) is the one place that turns an error into a sentence.
    // The server names a code. Its own words are English and meant for the console, so they never stand in the window. What
    // Git or another tool printed is no such text: it is shown as it is, because it is all there is to know.

    const ERROR_TEXTS = {
        // What the settings or the login do not allow
        unauthorized: () => lspCauseText('signed-out'),
        access_revoked: () => tr('codeStudio.errorAccessRevoked', 'Your access has ended. Sign in again.'),
        desktop_readonly: () => lspCauseText('read-only'),
        desktop_disabled: () => lspCauseText('desktop-off'),
        code_studio_disabled: () => lspCauseText('studio-off'),
        docker_disabled: () => lspCauseText('docker-off'),
        docker_readonly: () => lspCauseText('docker-read-only'),
        not_available: () => tr('codeStudio.errorNotHere', 'This is not possible in this workspace.'),
        // The workspace
        container_not_running: () => tr('codeStudio.terminalNoContainer', 'The container is not running'),
        container_stopped: () => tr('codeStudio.errorContainerStopped', 'The container was stopped.'),
        container_replace_needed: () => tr('codeStudio.containerReplaceNeeded', 'The container has to be replaced'),
        container_busy: () => tr('codeStudio.containerBusy', 'The container is being changed'),
        image_pull_failed: () => tr('codeStudio.errorImagePull', 'The image of the workspace could not be loaded. Check the connection to the Internet and the image in the settings.'),
        container_inspect_failed: () => tr('codeStudio.errorDockerSilent', 'Docker does not answer. Check that it runs.'),
        container_start_failed: () => tr('codeStudio.errorContainerStart', 'Docker could not start the container. The log of AuraGo names the reason.'),
        container_stop_failed: () => tr('codeStudio.errorContainerStop', 'The old container could not be ended.'),
        container_remove_failed: () => tr('codeStudio.errorContainerRemove', 'The old container could not be removed.'),
        workspace_missing: () => tr('codeStudio.errorWorkspaceFolder', 'The folder of the workspace is missing on the computer that runs AuraGo.'),
        start_canceled: () => tr('codeStudio.errorStartCanceled', 'The start was canceled because the settings were changed or AuraGo ends.'),
        update_canceled: () => tr('codeStudio.errorStartCanceled', 'The start was canceled because the settings were changed or AuraGo ends.'),
        docker_host_changed: () => tr('codeStudio.errorDockerHost', 'AuraGo uses another Docker since a moment ago. Try again.'),
        local_only: () => tr('codeStudio.errorNotHere', 'This is not possible in this workspace.'),
        desktop_scope_required: () => lspCauseText('refused'),
        container_changed: () => tr('codeStudio.errorContainerChanged', 'The container was replaced in the meantime. Try again.'),
        command_not_found: () => tr('codeStudio.errorCommandMissing', 'This program is not installed in the workspace.'),
        cwd_not_found: () => tr('codeStudio.errorFolderGone', 'The folder does not exist any more.'),
        ssh_sessions_busy: () => tr('codeStudio.errorTooManySessions', 'The computer allows no more connections. Close a terminal and try again.'),
        shutting_down: () => tr('codeStudio.errorShuttingDown', 'AuraGo is shutting down.'),
        interrupted: () => tr('codeStudio.errorInterrupted', 'AuraGo has interrupted this. Try again.'),
        workspace_failed: () => tr('codeStudio.errorWorkspaceFailed', 'The workspace could not do this. The log of AuraGo names the reason.'),
        vault_unavailable: () => tr('codeStudio.errorVault', 'AuraGo could not put the password into its vault. The log of AuraGo names the reason.'),
        // Files
        file_not_found: () => tr('codeStudio.errorGone', 'It does not exist any more.'),
        not_a_file: () => tr('codeStudio.errorNotAFile', 'This is no file, but a folder, a link or something special.'),
        file_exists: () => tr('codeStudio.errorFileExists', 'There is already something with this name.'),
        file_changed: () => tr('codeStudio.errorFileChanged', 'The file was changed in the meantime.'),
        file_unreadable: () => tr('codeStudio.saveUnreadable', 'It could not be compared with the version on disk, so nothing was written.'),
        file_too_large: () => tr('codeStudio.saveTooLargePlain', 'It is too large.'),
        request_too_large: () => tr('codeStudio.saveTooLargePlain', 'It is too large.'),
        invalid_path: () => tr('codeStudio.errorPath', 'This path cannot be used. It must lie inside the workspace.'),
        download_failed: () => tr('codeStudio.errorDownload', 'The download broke off.'),
        disk_full: () => tr('codeStudio.saveDiskFull', 'There is no space left on the disk.'),
        permission_denied: () => tr('codeStudio.fileDenied', 'There is no permission for this.'),
        file_system_readonly: () => tr('codeStudio.errorReadonlyDisk', 'This disk can only be read.'),
        folder_not_empty: () => tr('codeStudio.errorFolderNotEmpty', 'The folder is not empty.'),
        search_pattern_invalid: () => tr('codeStudio.searchPatternInvalid', 'This expression is not valid'),
        // The local history
        history_not_found: () => tr('codeStudio.errorHistoryGone', 'This version is no longer in the local history.'),
        history_content_lost: () => tr('codeStudio.errorHistoryGone', 'This version is no longer in the local history.'),
        history_file_changed: () => tr('codeStudio.errorFileChanged', 'The file was changed in the meantime.'),
        history_file_failed: () => tr('codeStudio.errorHistoryFile', 'The file could not be read or written.'),
        history_failed: () => tr('codeStudio.errorHistory', 'The local history does not answer.'),
        history_unavailable: () => tr('codeStudio.errorHistory', 'The local history does not answer.'),
        // Git
        git_target_changed: () => tr('codeStudio.gitTargetChanged', 'The branch or stash changed. Check the refreshed list.'),
        git_head_changed: () => tr('codeStudio.errorGitHead', 'There are new commits in the meantime. Check the refreshed list.'),
        git_would_overwrite: () => tr('codeStudio.errorGitOverwrite', 'Your changes would be overwritten. Commit or stash them first.'),
        git_branch_name_invalid: () => tr('codeStudio.errorGitName', 'Git does not allow this name.'),
        git_branch_exists: () => tr('codeStudio.errorGitBranchExists', 'There is already a branch with this name.'),
        git_branch_not_found: () => tr('codeStudio.errorGitBranchGone', 'This branch does not exist any more.'),
        git_branch_current: () => tr('codeStudio.errorGitBranchCurrent', 'This branch is checked out. Switch to another one first.'),
        git_branch_not_merged: () => tr('codeStudio.errorGitBranchUnmerged', 'This branch has commits that are on no other branch.'),
        git_branch_in_use: () => tr('codeStudio.errorGitBranchInUse', 'This branch is checked out in another folder.'),
        git_no_commit: () => tr('codeStudio.errorGitNoCommit', 'The repository has no commit yet.'),
        git_stash_conflict: () => tr('codeStudio.errorGitStashConflict', 'The stash does not fit the files as they are now. Look for conflicts in the changes.'),
        git_diff_changed: () => tr('codeStudio.gitDiffChanged', 'The diff changed. Review it again.'),
        git_dirty: () => tr('codeStudio.gitDirty', 'Commit or stash your changes first.'),
        git_operation_running: () => tr('codeStudio.errorGitBusy', 'Finish or cancel the merge or rebase first.'),
        git_auth_failed: () => tr('codeStudio.gitAuthFailed', 'Check the Git credentials in this workspace.'),
        git_diverged: () => tr('codeStudio.gitDiverged', 'Fast-forward unavailable. Fetch and check both branches.'),
        git_sync_failed: () => tr('codeStudio.gitSyncFailed', 'Check the remote and network in this workspace.'),
        git_locked: () => tr('codeStudio.gitLocked', 'Another Git command is still running. Try again in a moment.'),
        git_timeout: () => tr('codeStudio.gitTimeout', 'Git took too long to answer. Try again.'),
        git_permission_denied: () => tr('codeStudio.gitNoPermission', 'Git may not write here. Check who owns the files.'),
        git_unsafe_repository: () => tr('codeStudio.errorGitOwner', 'Git refuses this repository because its files belong to another user.'),
        git_disk_full: () => tr('codeStudio.gitDiskFull', 'The disk is full.'),
        git_sign_failed: () => tr('codeStudio.gitSignFailed', 'The commit could not be signed. Check the signing key.'),
        git_identity_required: () => tr('codeStudio.errorGitIdentity', 'Git needs your name and your e-mail address first.'),
        git_identity_invalid: () => tr('codeStudio.errorGitIdentityForm', 'Name and e-mail address must not be empty, and each is one line.'),
        git_nothing_to_commit: () => tr('codeStudio.gitNothing', 'Nothing to commit'),
        git_commit_empty: () => tr('codeStudio.errorGitCommitEmpty', 'Nothing would be left of the commit.'),
        git_conflicts_unresolved: () => tr('codeStudio.errorGitUnresolved', 'Resolve the conflicts first.'),
        git_failed: () => tr('codeStudio.errorGitFailed', 'Git could not finish this. "git status" in the terminal shows more.'),
        git_message_required: () => tr('codeStudio.errorGitMessage', 'A commit needs a message.'),
        git_add_failed: () => tr('codeStudio.errorGitAdd', 'The files could not be staged.'),
        git_conflict_markers: () => tr('codeStudio.gitMarkersLeft', 'The file still contains conflict marks.'),
        git_file_conflicted: () => tr('codeStudio.errorGitConflicted', 'Resolve the conflict in this file first.'),
        git_stage_missing: () => tr('codeStudio.gitSideMissing', 'This side does not have the file. Keep the other one or delete the file.'),
        git_not_conflicted: () => tr('codeStudio.gitNotConflicted', 'This conflict is already resolved.'),
        git_file_missing: () => tr('codeStudio.errorGitFileMissing', 'The file does not exist in this version.'),
        git_path_not_found: () => tr('codeStudio.errorGitPath', 'Git does not know this file.'),
        git_path_ignored: () => tr('codeStudio.errorGitIgnored', 'Git ignores this file. The .gitignore says so.'),
        git_object_missing: () => tr('codeStudio.errorGitNotLoaded', 'This version is only on the server, because the repository is cloned in part. Git loads it when you open it in the terminal.'),
        git_special_file: () => tr('codeStudio.errorGitSpecial', 'This is a link or a submodule. Only the whole of it can be staged.'),
        git_filtered_file: () => tr('codeStudio.errorGitFiltered', 'Git converts this file (for example with LFS). Only the whole of it can be staged.'),
        git_blob_unreadable: () => tr('codeStudio.errorGitBroken', 'Git cannot read this version. The repository may be damaged.'),
        git_output_too_large: () => tr('codeStudio.errorGitTooMuch', 'The answer of Git is too large to show.'),
        git_ref_not_found: () => tr('codeStudio.errorGitRef', 'This branch, tag or commit does not exist any more.'),
        git_invalid_ref: () => tr('codeStudio.errorGitName', 'Git does not allow this name.'),
        git_detached_head: () => tr('codeStudio.errorGitDetached', 'No branch is checked out. Switch to a branch first.'),
        git_merge_commit: () => tr('codeStudio.errorGitMergeCommit', 'This does not work with a merge commit.'),
        git_commit_published: () => tr('codeStudio.errorGitPublished', 'This commit is already on the server.'),
        git_remote_exists: () => tr('codeStudio.errorGitRemoteExists', 'There is already a server with this name.'),
        git_remote_not_found: () => tr('codeStudio.errorGitRemoteGone', 'This server is no longer saved in the repository.'),
        git_remote_name_invalid: () => tr('codeStudio.errorGitName', 'Git does not allow this name.'),
        git_remote_url_invalid: () => tr('codeStudio.errorGitUrl', 'Use an https or ssh address, or user@host:path.'),
        git_remote_url_password: () => tr('codeStudio.errorGitUrlPassword', 'The address must not contain a password or token.'),
        git_tag_exists: () => tr('codeStudio.errorGitTagExists', 'There is already a tag with this name.'),
        git_remote_tag_exists: () => tr('codeStudio.errorGitTagRemote', 'The server already has another tag with this name.'),
        git_tag_not_found: () => tr('codeStudio.errorGitTagGone', 'This tag does not exist any more.'),
        git_tag_name_invalid: () => tr('codeStudio.errorGitName', 'Git does not allow this name.'),
        git_not_installed: () => tr('codeStudio.errorGitMissing', 'Git is not installed in this workspace.'),
        git_not_repository: () => tr('codeStudio.gitNone', 'This folder has no repository yet'),
        git_repository_exists: () => tr('codeStudio.errorGitExists', 'This folder already is a repository.'),
        git_workspace_subfolder: () => tr('codeStudio.errorGitSubfolder', 'The repository begins above this folder. Open the folder of the repository.')
    };

    // After an await no window is at hand (state), and with two windows a guess could name the wrong computer.
    function silentWorkspaceText() {
        return state ? hostOrContainerText() : tr('codeStudio.errorNoConnection', 'The workspace does not answer');
    }

    // Without a code the status of the answer says at least who is asked: the user, the settings or AuraGo.
    function statusText(status) {
        if (status === 401) return lspCauseText('signed-out');
        if (status === 403) return lspCauseText('refused');
        if (status === 404) return tr('codeStudio.errorGone', 'It does not exist any more.');
        if (status === 413) return tr('codeStudio.saveTooLargePlain', 'It is too large.');
        if (status === 408 || status === 504) return tr('codeStudio.errorTooSlow', 'It took too long. Try again.');
        if (status === 429) return tr('codeStudio.errorTooMany', 'Too much at once. Try again in a moment.');
        if (status === 502 || status === 503) return silentWorkspaceText();
        return tr('codeStudio.errorOther', 'AuraGo could not do this. The log of AuraGo names the reason.');
    }

    // The kinds that document-model.js reads from an answer without a code.
    const ERROR_KINDS = ['offline', 'signed-out', 'locked', 'access', 'denied', 'disk-full'];

    function errorText(err) {
        const code = GIT_MODEL.errorCode(err);
        const kind = DOC.saveErrorKind(err);
        const status = Number(err && err.status) || 0;
        const sentence = text => (/[\p{L}\p{N})]$/u.test(text) ? text + '.' : text);
        if (Object.hasOwn(ERROR_TEXTS, code)) return sentence(ERROR_TEXTS[code]());
        // On an SSH computer that replaces in two steps, the second one failed. The reason is the new name of the old file.
        if (code === 'replace_incomplete') return tr('codeStudio.errorReplaceHalf', 'The file could not be replaced. The old one is still there, its name is {{name}} now.', { name: err.body && err.body.reason || '?' });
        if (kind === 'denied') return tr('codeStudio.fileDenied', 'There is no permission for this.');
        if (kind === 'connection') return sentence(silentWorkspaceText());
        if (ERROR_KINDS.includes(kind)) return sentence(saveFailureReason({ saveError: kind }));
        // Codes of runs, projects, clones and ports that came through a general way.
        const known = RUN_CODES.codeLabel(code);
        if (known) return runText(known);
        if (!status || err.printed) return String(err && err.message || err || '').trim();
        console.warn('[code-studio]', status, code, String(err.message || '').slice(0, 300));
        return sentence(statusText(status));
    }

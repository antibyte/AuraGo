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
        // The debugger, for a file outside of the workspace
        debug_session_unknown: () => tr('codeStudio.errorDebugSessionUnknown', 'This program is no longer being debugged.'),
        debug_source_in_workspace: () => tr('codeStudio.errorDebugSourceHere', 'This file belongs to the workspace. Open it in the file tree.'),
        debug_source_unknown: () => tr('codeStudio.errorDebugSourceUnknown', 'The program has not been in this file during this debug session, so it is not shown.'),
        debug_source_secret: () => tr('codeStudio.errorDebugSourceSecret', 'This file can contain credentials, so it is not shown.'),
        debug_source_binary: () => tr('codeStudio.errorDebugSourceBinary', 'This file is not text.'),
        debug_source_changed: () => tr('codeStudio.errorDebugSourceChanged', 'The file changed while it was being read. Open it again.'),
        // The local history
        history_not_found: () => tr('codeStudio.errorHistoryGone', 'This version is no longer in the local history.'),
        history_content_lost: () => tr('codeStudio.errorHistoryGone', 'This version is no longer in the local history.'),
        history_file_changed: () => tr('codeStudio.errorFileChanged', 'The file was changed in the meantime.'),
        history_file_failed: () => tr('codeStudio.errorHistoryFile', 'The file could not be read or written.'),
        history_failed: () => tr('codeStudio.errorHistory', 'The local history does not answer.'),
        history_unavailable: () => tr('codeStudio.errorHistory', 'The local history does not answer.'),
        // Git
        git_target_changed: () => tr('codeStudio.gitTargetChanged', 'The branch or stash changed. Check the refreshed list.'),
        git_branch_changed: () => tr('codeStudio.errorGitBranchMoved', 'Another branch is checked out now. Nothing was changed.'),
        git_head_changed: () => tr('codeStudio.errorGitHead', 'There are new commits in the meantime. Check the refreshed list.'),
        git_would_overwrite: () => tr('codeStudio.errorGitOverwrite', 'Your changes would be overwritten. Commit or stash them first.'),
        git_branch_name_invalid: () => tr('codeStudio.errorGitName', 'Git does not allow this name.'),
        git_branch_exists: () => tr('codeStudio.errorGitBranchExists', 'There is already a branch with this name.'),
        git_branch_not_found: () => tr('codeStudio.errorGitBranchGone', 'This branch does not exist any more.'),
        git_branch_current: () => tr('codeStudio.errorGitBranchCurrent', 'This branch is checked out. Switch to another one first.'),
        git_branch_not_merged: () => tr('codeStudio.errorGitBranchUnmerged', 'This branch has commits that are on no other branch.'),
        git_branch_in_use: () => tr('codeStudio.errorGitBranchInUse', 'This branch is checked out in another folder.'),
        git_no_commit: () => tr('codeStudio.errorGitNoCommit', 'The repository has no commit yet.'),
        git_stash_conflict: () => tr('codeStudio.errorGitStashConflict', 'The stash does not fit the files as they are now. Look for conflicts in the changes. The stash is still there.'),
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
        git_parent_required: () => tr('codeStudio.errorGitParent', 'This commit has joined two lines. Choose which of them is meant.'),
        git_unrelated_histories: () => tr('codeStudio.errorGitUnrelated', 'The two have no commit in common, so Git does not join them.'),
        git_hook_refused: () => tr('codeStudio.errorGitHook', 'A hook of this repository has refused it.'),
        git_operation_missing: () => tr('codeStudio.errorGitNoOperation', 'Nothing is waiting any more. Check the refreshed list.'),
        git_remote_missing: () => tr('codeStudio.errorGitWhichRemote', 'It is not clear which server is meant. Set one for this branch first.'),
        git_graph_end: () => tr('codeStudio.errorGitGraphEnd', 'The list of commits ends here.'),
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
        git_history_incomplete: () => tr('codeStudio.gitHistoryCutOff', 'The older commits of this repository were not downloaded, and this needs them. Get all commits first.'),
        git_bare_repository: () => tr('codeStudio.gitBareRepository', 'This folder is a repository without files of its own. Code Studio does not open it.'),
        git_files_elsewhere: () => tr('codeStudio.gitFilesElsewhere', 'The settings of this repository say that its files are in another folder. Code Studio does not open it.'),
        git_operation_damaged: () => tr('codeStudio.gitOperationDamaged', "Git's notes about this operation are damaged. End it in the terminal."),
        git_programs_changed: () => tr('codeStudio.gitProgramsChanged', 'The programs of this repository have changed in the meantime. Look at them again.'),
        git_programs_hidden: () => tr('codeStudio.gitProgramsHidden', 'These programs cannot be shown completely, so you cannot allow them here. Put the settings that you trust into your own Git settings.'),
        git_programs_blocked: () => tr('codeStudio.gitProgramsBlocked', 'Git cannot show this without a program that the repository names. Allow its programs first, or remove the setting.'),
        copy_failed: err => (err.body && err.body.left && err.body.left.length ? tr('codeStudio.nothingCopied', 'Nothing was copied') : tr('codeStudio.errorCopy', 'The copy could not be made. Nothing is left of it.')),
        git_not_installed: () => tr('codeStudio.errorGitMissing', 'Git is not installed in this workspace.'),
        git_not_repository: () => tr('codeStudio.gitNone', 'This folder has no repository yet'),
        git_repository_exists: () => tr('codeStudio.errorGitExists', 'This folder already is a repository.'),
        git_workspace_subfolder: () => tr('codeStudio.errorGitSubfolder', 'The repository begins above this folder. Open the folder of the repository.'),
        // The AI routes and the chat. ai_nothing_staged, turn_cut and network are names of the page, see errorInfo() in ai-model.js.
        ai_provider_unavailable: () => tr('codeStudio.auraNoModel', 'AuraGo has no language model yet. Add one to the providers in its settings.'),
        ai_budget: () => tr('codeStudio.auraBudget', 'The budget for language models is used up.'),
        ai_busy: () => tr('codeStudio.aiError_ai_busy', 'Aura has her hands full at the moment.'),
        ai_rate_limited: err => (err.retryAfter > 0 ? tr('codeStudio.aiError_ai_rate_limited', 'Too many requests. It goes on in {{count}} s.', { count: err.retryAfter }) : tr('codeStudio.errorTooMany', 'Too much at once. Try again in a moment.')),
        ai_failed: err => aiFailedText(err.body && err.body.reason),
        ai_timeout: () => tr('codeStudio.aiError_ai_timeout', 'The language model took too long.'),
        ai_unreadable: () => tr('codeStudio.aiError_ai_unreadable', 'The answer could not be used.'),
        ai_truncated: () => tr('codeStudio.aiError_ai_truncated', 'The answer was too long and was cut off. Choose less.'),
        ai_secret_file: () => tr('codeStudio.aiError_ai_secret_file', 'This looks like login data, so Aura does not get it.'),
        ai_secret_copied: () => tr('codeStudio.aiError_ai_secret_copied', 'The answer would have written login data to another place, so it was not taken over.'),
        ai_ignored_file: () => tr('codeStudio.aiError_ai_ignored_file', 'Git ignores this file, so there are no suggestions here.'),
        ai_file_unchecked: err => (err.body && err.body.reason === 'no_answer' ? tr('codeStudio.aiError_ai_file_unchecked_no_answer', 'Git does not answer whether it ignores this file, so nothing of it is sent.')
            : tr('codeStudio.aiError_ai_file_unchecked', 'Git has not said yet whether it ignores this file. Until then nothing of it is sent.')),
        ai_too_large: () => tr('codeStudio.aiError_ai_too_large', 'That is too much at once. Choose less.'),
        ai_many_staged: () => tr('codeStudio.aiError_ai_many_staged', 'These are too many changes at once. Stage fewer of them.'),
        ai_many_changes: () => tr('codeStudio.aiError_ai_many_changes', 'These are too many changes at once. Stage some of them, then Aura reviews only those.'),
        ai_long_branch: () => tr('codeStudio.aiError_ai_long_branch', 'This branch changes too much at once. Compare it with a branch that is closer to it.'),
        ai_nothing_to_do: () => tr('codeStudio.aiError_ai_nothing_to_do', 'There are no changes to look at.'),
        ai_nothing_staged: () => tr('codeStudio.aiError_ai_nothing_staged', 'Nothing is staged.'),
        ai_no_base: () => tr('codeStudio.aiError_ai_no_base', 'There is no branch to compare with.'),
        ai_no_branch: () => tr('codeStudio.aiError_ai_no_branch', 'You are on no branch.'),
        invalid_attachment: () => tr('codeStudio.aiError_invalid_attachment', 'Something of this cannot be sent along. Take it out and try again.'),
        attachments_too_large: () => tr('codeStudio.aiError_attachments_too_large', 'That is too much to send along. Take something out.'),
        invalid_mode: () => tr('codeStudio.aiError_resend', 'The task did not fit any more. Send it again.'),
        invalid_conversation: () => tr('codeStudio.aiError_resend', 'The task did not fit any more. Send it again.'),
        turn_failed: () => tr('codeStudio.aiError_turn_failed', 'The task broke off. What happened until then is above.'),
        turn_timeout: () => tr('codeStudio.aiError_turn_timeout', 'The task took too long and was ended. What happened until then is above.'),
        restore_running: () => tr('codeStudio.aiError_restore_running', 'Files of this workspace are being reset. Send the task again after that.'),
        turn_cut: () => tr('codeStudio.auraCutOff', 'The connection broke, and with it this task. What happened until then is above.'),
        network: () => tr('codeStudio.auraOffline', 'No connection to AuraGo.'),
        answer_unreadable: () => tr('codeStudio.errorAnswerUnreadable', 'The answer of AuraGo arrived damaged or was replaced on its way, for example by a proxy.'),
        conversation_not_found: () => tr('codeStudio.conversationError_conversation_not_found', 'This conversation does not exist any more.'),
        conversation_running: () => tr('codeStudio.conversationError_conversation_running', 'Aura is still answering here. Stop her first.'),
        conversations_unavailable: () => tr('codeStudio.conversationError_conversations_unavailable', 'The conversations are not available at the moment.'),
        conversations_failed: () => tr('codeStudio.conversationError_conversations_failed', 'The conversations could not be read.'),
        deletion_incomplete: () => tr('codeStudio.conversationError_deletion_incomplete', 'The conversation is gone from the list. AuraGo removes the rest of it shortly.'),
        // The state before a task, and the files that are reset to it
        checkpoint_unavailable: () => tr('codeStudio.checkpointError_checkpoint_unavailable', 'The state before the task could not be kept.'),
        checkpoint_failed: () => tr('codeStudio.checkpointError_checkpoint_failed', 'AuraGo could not read or write the kept states. Its log names the reason.'),
        checkpoint_not_found: () => tr('codeStudio.checkpointError_checkpoint_not_found', 'This state has expired.'),
        checkpoint_used: () => tr('codeStudio.aiError_resend', 'The task did not fit any more. Send it again.'),
        checkpoint_running: () => tr('codeStudio.checkpointError_checkpoint_running', 'Aura is still working on this.'),
        agent_working: () => tr('codeStudio.checkpointError_agent_working', 'Aura is working in this workspace. You can reset when the task is done.'),
        checkpoint_stale: () => tr('codeStudio.checkpointError_checkpoint_stale', 'Files were changed since then, so nothing was reset.'),
        checkpoint_file_not_found: () => tr('codeStudio.checkpointError_checkpoint_file_not_found', 'This file does not belong to the task.'),
        checkpoint_file_sensitive: () => tr('codeStudio.checkpointError_checkpoint_file_sensitive', 'The file can hold login data, so its content is not shown.'),
        checkpoint_file_binary: () => tr('codeStudio.checkpointError_checkpoint_file_binary', 'This is not a text file, so there is nothing to compare.'),
        checkpoint_file_too_large: () => tr('codeStudio.checkpointError_checkpoint_file_too_large', 'The file is too large to compare.'),
        checkpoint_content_missing: () => tr('codeStudio.checkpointError_checkpoint_content_missing', 'The old content of this file was never kept.'),
        checkpoint_content_lost: () => tr('codeStudio.checkpointError_checkpoint_content_lost', 'The old content of this file is no longer there.'),
        write_failed: () => tr('codeStudio.checkpointError_write_failed', 'The file could not be written.'),
        timeout: () => tr('codeStudio.errorTooSlow', 'It took too long. Try again.'),
        skipped: () => tr('codeStudio.checkpointError_skipped', 'It was left alone, because another file could not be reset.')
    };

    // What the provider of the language model has said.
    function aiFailedText(reason) {
        switch (reason) {
            case 'auth': return tr('codeStudio.aiError_ai_failed_auth', 'The provider does not accept the key.');
            case 'quota': return tr('codeStudio.aiError_ai_failed_quota', 'The credit at the provider is used up.');
            case 'rate_limit': return tr('codeStudio.aiError_ai_failed_rate_limit', 'The provider slows down at the moment. Try again in a moment.');
            case 'refused': return tr('codeStudio.aiError_ai_failed_refused', 'The provider has refused this request.');
            default: return tr('codeStudio.aiError_ai_failed', 'The language model did not answer.');
        }
    }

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

    // may_have_changed: the work was ended in the middle, for example because a setting was changed.
    function errorText(err) {
        const text = errorReason(err);
        return err && err.body && err.body.may_have_changed ? `${text} ${tr('codeStudio.mayHaveChanged', 'Some of it can have happened already. Look at the files before you try again.')}` : text;
    }

    function errorReason(err) {
        const code = GIT_MODEL.errorCode(err);
        const kind = DOC.saveErrorKind(err);
        const status = Number(err && err.status) || 0;
        const sentence = text => (/[\p{L}\p{N})]$/u.test(text) ? text + '.' : text);
        if (Object.hasOwn(ERROR_TEXTS, code)) return sentence(ERROR_TEXTS[code](err));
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

    // After an answer that was lost. The request was sent, and Git may have done all of it: a merge even goes on to its end
    // without anybody who waits. So the repository is read again before anything is said.
    //
    //   gitMutation(…, { landed })   landed(before) => what the lost answer would have said, as far as the repository shows it
    //                                now, or null when nothing of it has happened. before: the place at the start. An action
    //                                of several requests may look by itself; its error then has the result in "looked".
    //   keptSince(ask, files, at)    what a lost answer would have named in "kept", from the local history. files: from
    //                                knownFile() before the request

    const GIT_LOST_PAUSES = [0, 700, 1500, 3000]; // Git can still be at work
    const KEPT_LOOKS = 4; // so many at a time

    // Resolves with { answer } when it was done after all, else with { known, checked }: whether the repository has said
    // anything, and whether somebody could look for the very thing, which is not there.
    async function lookAfterLostAnswer(target, review, landed) {
        let known = false;
        for (const pause of GIT_LOST_PAUSES) {
            if (pause) await new Promise(resolve => setTimeout(resolve, pause));
            if (!gitOwnerLive(target, review)) return { known: false };
            await runAsyncStep(target, () => refreshGitStatus(review));
            if (!gitOwnerLive(target, review)) return { known: false };
            known = !review.error;
            if (!known) continue;
            if (!landed) return { known, checked: false };
            const answer = await runWithInstance(target, landed);
            if (answer) return { known, answer };
        }
        return { known, checked: true };
    }

    // What is known then.
    function showGitLost(label, err, { known, checked, again }) {
        const text = tr('codeStudio.gitLost', '{{action}}: the answer was lost', { action: label });
        appendOutput(`${text}. ${errorReason(err)}`, 'git');
        showGitNote({
            tone: 'warning', text,
            detail: !known ? tr('codeStudio.gitLostUnknown', 'Git does not answer, so nobody knows yet whether it was done.')
                : checked ? tr('codeStudio.gitLostNothing', 'The list was read again: nothing has changed.')
                : tr('codeStudio.gitLostLook', 'The list was read again and shows what is there now. Look at it before you try again.'),
            actions: known && checked && again ? [{ id: 'retry', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), write: true, run: again }] : []
        });
    }

    // A file as this window knows it.
    function knownFile(path) {
        const tab = state.openTabs.find(item => item.path === path && !isVirtualTab(item));
        const entry = (state.treeCache[parentPath(path)] || []).find(item => item.path === path);
        return { path, sha: tab && tab.sha || '', size: entry && entry.type !== 'directory' ? entry.size : undefined };
    }

    // at: when it began, in the time of the server. A version counts when it was made since, or when it is the known content.
    // Everything else could be older than what was lost.
    async function keptSince(ask, files, at) {
        const kept = [];
        const lost = [];
        const waiting = files.slice(0, window.CodeStudioUndoModel.MAX_FILES);
        const look = async () => {
            for (let file = waiting.shift(); file; file = waiting.shift()) {
                const { path, sha, size } = file;
                try {
                    const { versions = [], enabled } = await ask(() => apiClient.fileHistory(path));
                    const [version] = versions;
                    const isIt = enabled !== false && version && (Date.parse(version.created_at) >= at - 2000 || (sha ? version.sha === sha : size !== undefined && version.size === size));
                    if (!isIt) throw new Error('not kept');
                    const now = await ask(() => apiClient.file(path)).then(answer => answer.sha || '', err => { if (err.status === 404) return ''; throw err; });
                    kept.push({ path, id: version.id, sha: now });
                } catch (err) {
                    if (err.code === 'workspace_changed') throw err;
                    lost.push(path);
                }
            }
        };
        await Promise.all(Array.from({ length: KEPT_LOOKS }, look));
        lost.push(...files.slice(window.CodeStudioUndoModel.MAX_FILES).map(file => file.path));
        return { kept, not_kept: { count: lost.length, paths: lost, reasons: {} } };
    }

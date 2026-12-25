    // Correcting the last commit: amend it, or take it back. Only a commit nobody else can have is changed, so both first ask
    // whether a remote branch already contains it. The server checks the same again and has the last word.
    //
    //   review.headFacts  { key, hash, parents, message, remote }   remote: the branch that has it, '' for none, null unknown
    //   review.amend      { head, message, draft }   the commit box corrects this commit; draft is what was typed before

    const GIT_FACTS_PAGE = 200; // so many commits are looked at; a remote branch further up is found by the server

    registerStudioCommands('git', [
        ['git-amend', () => tr('codeStudio.gitAmendCommand', 'Git: Amend last commit'), { icon: 'amend', writes: true, why: gitWhy(gitAmendReason), when: () => state.gitIsRepo === true && !gitAmendReason(), run: () => startGitAmend() }],
        ['git-undo-commit', () => tr('codeStudio.gitUndoCommand', 'Git: Undo last commit'), { icon: 'undo-commit', writes: true, why: gitWhy(gitUndoReason), when: () => state.gitIsRepo === true && !gitUndoReason(), run: () => undoGitCommit() }]
    ]);

    /* ---- What is known about the last commit ---- */

    function gitHeadKey() {
        const { tracking } = state.gitReview;
        return JSON.stringify([state.gitLog[0] ? state.gitLog[0].hash : '', state.gitBranch, tracking && [tracking.upstream, tracking.ahead]]);
    }

    // The facts for the commit that is the last one now, or null while nobody has looked.
    function gitHeadFacts() {
        const { headFacts } = state.gitReview;
        return headFacts && headFacts.key === gitHeadKey() ? headFacts : null;
    }

    // A page from the top of the whole list tells it. The history reads such a page anyway.
    function noteGitHead(answer, filter) {
        if (filter && (gitHistoryIsPlain(filter) || filter.branch)) return;
        const head = answer.commits.find(commit => commit.hash === answer.head);
        const remote = answer.refs_truncated ? null : GIT_GRAPH.remoteWith(answer.commits, answer.head);
        if (!state.gitLog[0] || state.gitLog[0].hash !== answer.head) return;
        state.gitReview.headFacts = { key: gitHeadKey(), hash: answer.head, parents: head ? head.parents : null, remote };
        renderGitCommit();
    }

    // Asked for when source control is in sight, so the reason stands there before anybody clicks.
    async function lookAtGitHead() {
        const target = state;
        const review = target.gitReview;
        if (!isLiveInstance(target) || target.gitIsRepo !== true || !target.gitLog.length || review.error || gitHeadFacts() || !gitViewIsVisible()) return;
        const key = gitHeadKey();
        if (review.headAsked === key) return;
        review.headAsked = key;
        const answer = await requestsOf(target)(() => apiClient.gitGraph({ limit: GIT_FACTS_PAGE })).catch(() => null);
        if (!gitOwnerLive(target, review)) return;
        if (review.headAsked === key) review.headAsked = '';
        if (answer) runWithInstance(target, () => noteGitHead(answer));
    }

    on('git-status', () => {
        endOldGitAmend();
        lookAtGitHead();
    });

    // Why the last commit cannot be changed; '' when it can.
    function gitRewriteReason() {
        if (!state.gitLog.length) return tr('codeStudio.gitNoCommits', 'No commits yet');
        if (state.gitReview.operation) return gitOperationTexts(state.gitReview.operation).waits;
        const facts = gitHeadFacts();
        if (facts && facts.remote) return tr('codeStudio.gitAmendPublished', 'Already on the server ({{name}})', { name: facts.remote });
        return '';
    }

    function gitAmendReason() {
        return gitRewriteReason() || (gitChangeGroups().conflicts.length ? tr('codeStudio.gitConflictsFirst', 'Resolve the conflicts first') : '');
    }

    function gitUndoReason() {
        const facts = gitHeadFacts();
        return gitRewriteReason() || (!state.gitBranch ? tr('codeStudio.gitUndoDetached', 'Switch to a branch first') : '')
            || (facts && facts.parents && facts.parents.length > 1 ? tr('codeStudio.gitUndoMerge', 'A merge cannot be undone here') : '');
    }

    /* ---- Amend ---- */

    function gitAmending() { return state.gitReview.amend || null; }

    // Puts the message of the last commit into the box. The button there says what will be changed.
    async function startGitAmend() {
        const target = state;
        const review = target.gitReview;
        if (gitAmendReason() || gitBlockedReason()) return false;
        showView('git');
        if (!review.amend) {
            const head = target.gitLog[0].hash;
            let commit;
            try {
                commit = await requestsOf(target)(() => apiClient.gitShow(head));
            } catch (err) {
                if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err));
                return false;
            }
            if (!gitOwnerLive(target, review) || review.amend || !target.gitLog[0] || target.gitLog[0].hash !== head) return false;
            const message = commit.body ? `${commit.subject}\n\n${commit.body}` : commit.subject || '';
            review.amend = { head, message, draft: target.gitCommitMessage || '' };
            target.gitCommitMessage = message;
        }
        return runWithInstance(target, () => {
            renderGitCommit();
            const box = shellPart('[data-git-commit-msg]');
            if (box) {
                box.focus();
                box.setSelectionRange(box.value.length, box.value.length);
            }
            return true;
        });
    }

    // Ends the correction. What was typed before it stands in the box again, behind text of the box that nobody has given up.
    function leaveGitAmend(kept = '') {
        const { amend } = state.gitReview;
        state.gitReview.amend = null;
        state.gitCommitMessage = [kept, amend ? amend.draft : ''].filter(text => text.trim()).join('\n\n');
        followCommitDraft();
    }

    // Back to an ordinary commit, with what was typed before.
    function cancelGitAmend() {
        if (!state.gitReview.amend) return;
        leaveGitAmend();
        renderGitCommit();
        const box = shellPart('[data-git-commit-msg]');
        if (box) box.focus();
    }

    // The last commit is another one now, made in the terminal or by Aura: that one is not meant. A text that was changed stays.
    function endOldGitAmend() {
        const { amend, error } = state.gitReview;
        if (!amend || error || state.gitReview.busy || (state.gitLog[0] && state.gitLog[0].hash === amend.head)) return;
        const box = state.gitCommitMessage || '';
        leaveGitAmend(box === amend.message ? '' : box);
        renderGitCommit();
        showGitNote({ tone: 'warning', text: tr('codeStudio.gitAmendEnded', 'The last commit is another one now'), detail: tr('codeStudio.gitAmendEndedHint', 'Nothing was changed. Look at it, then amend again.') });
    }

    // For the commit box: what the button does while a commit is corrected. Without staged files only its message changes.
    function gitAmendButton() {
        const { staged } = gitChangeGroups();
        const count = { count: staged.length };
        if (!staged.length) return { label: tr('codeStudio.gitAmendMessage', 'Change the message') };
        return { label: staged.length === 1 ? tr('codeStudio.gitAmendOne', 'Amend with 1 file') : tr('codeStudio.gitAmendMany', 'Amend with {{count}} files', count) };
    }

    // addAll: also everything that is not staged.
    async function commitGitAmend({ addAll = false } = {}) {
        const target = state;
        const review = target.gitReview;
        const { amend } = review;
        if (!amend || gitBlockedReason()) return false;
        const draft = target.gitCommitMessage || '';
        if (!draft.trim()) {
            askGitMessage();
            return false;
        }
        const staged = gitChangeGroups().staged.length;
        if (!staged && !addAll && draft.trim() === amend.message.trim()) {
            flashStatus(tr('codeStudio.gitAmendNothing', 'Nothing has changed yet: edit the message or stage a file.'), 5000);
            return false;
        }
        if (addAll && gitNeedsSave(null, () => commitGitAmend({ addAll }))) return false;
        const under = target.gitLog[1] ? target.gitLog[1].hash : '';
        return gitMutation(tr('codeStudio.gitAmending', 'Amending the commit'), () => apiClient.gitCommit(draft.trim(), { addAll, amend: true, head: amend.head, branch: target.gitBranch }), result => {
            leaveGitAmend(state.gitCommitMessage === draft ? '' : state.gitCommitMessage);
            state.gitIdentityPrompt = false;
            flashStatus(tr('codeStudio.gitAmended', 'Commit amended') + ' · ' + String(result.hash || '').slice(0, 7), 4000);
        }, {
            place: { ...gitPlace(['branch']), commit: amend.head },
            // Another commit in the place of the old one.
            landed: ({ branch }) => {
                const [last, below] = state.gitLog;
                return last && last.hash !== amend.head && state.gitBranch === branch && (below ? below.hash : '') === under ? { hash: last.hash } : null;
            }
        });
    }

    /* ---- Undo ---- */

    // The branch goes back by one commit. Its files stay as they are, staged, and its message comes back into the box, before
    // what was already typed there.
    async function undoGitCommit() {
        const reason = gitUndoReason();
        if (reason || gitBlockedReason() || !state.gitLog[0]) return false;
        const [{ hash }, below] = state.gitLog;
        const place = gitPlace();
        const target = state;
        return gitMutation(tr('codeStudio.gitUndoing', 'Undoing the commit'), () => apiClient.gitUndoCommit(hash, place.branch), result => {
            const { amend } = state.gitReview;
            const box = (state.gitCommitMessage || '').trim();
            const message = String(result.message || '').trim();
            // Somebody who had begun to correct the message gets it back as he left it.
            leaveGitAmend(amend ? (box === amend.message.trim() ? message : box) : [message, box].filter(Boolean).join('\n\n'));
            showGitNote({
                tone: 'info', text: tr('codeStudio.gitUndone', 'Commit undone'),
                detail: tr('codeStudio.gitUndoneHint', 'Its files are staged and its message is back in the box.')
            });
        }, {
            place,
            // The commit is no longer on the branch, but Git still knows it, and with it the message.
            async landed() {
                const last = state.gitLog[0] ? state.gitLog[0].hash : '';
                if (last !== (below ? below.hash : '') || state.gitBranch !== place.branch) return null;
                const { subject = '', body = '' } = await requestsOf(target)(() => apiClient.gitShow(hash)).catch(() => ({}));
                return { message: [subject, body].filter(Boolean).join('\n\n') };
            }
        });
    }

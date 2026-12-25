    // After an answer that was lost. The request was sent, and Git may have done all of it: a merge even goes on to its end
    // without anybody who waits. So the repository is read again before anything is said.
    //
    //   gitMutation(…, { landed })   landed(before) => what the lost answer would have said, as far as the repository shows it
    //                                now, or null when nothing of it has happened. before: the place at the start. An action
    //                                of several requests may look by itself; its error then has the result in "looked".
    // What was kept of the files then says keptSince() in file-lost.js.

    // Resolves with { answer } when it was done after all, else with { known, checked }: whether the repository has said
    // anything, and whether somebody could look for the very thing, which is not there.
    async function lookAfterLostAnswer(target, review, landed) {
        let known = false;
        for (const pause of LOST_PAUSES) {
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

    // The message box while a merge, a cherry-pick or a revert waits. Git has prepared a message for the commit that ends it, and
    // that one stands in the box. What was typed there before belongs to the next commit: it is laid aside and comes back when
    // the operation is over, like the text behind an amended commit.
    //
    //   review.prepared      the message of Git while it is on offer, '' otherwise
    //   review.typedFor      the operation that waited when the text in the box was typed, '' for an ordinary commit
    //   review.laidMessage   the text that waits. The copy of the draft has it too, see drafts.js

    function takeGitMessage(running) {
        const review = state.gitReview;
        const kind = running ? running.kind : '';
        const prepared = running && kind !== 'rebase' ? running.message : '';
        const box = (state.gitCommitMessage || '').trim();
        if (prepared) {
            const own = !!box && box !== review.prepared;
            const older = own && review.typedFor !== kind;
            if (older) layGitMessageAside();
            if (older || !own) state.gitCommitMessage = prepared;
        } else if (review.prepared && box === review.prepared) {
            state.gitCommitMessage = '';
            followCommitDraft();
        }
        review.prepared = prepared;
        if (!kind) bringGitMessageBack();
    }

    function layGitMessageAside() {
        const review = state.gitReview;
        const { amend } = review;
        // A correction of the last commit ends with it: its text stands in the box again and waits like any other.
        if (amend) leaveGitAmend(state.gitCommitMessage === amend.message ? '' : state.gitCommitMessage);
        review.laidMessage = [state.gitCommitMessage || '', review.laidMessage].filter(text => text.trim()).join('\n\n');
        state.gitCommitMessage = '';
        followCommitDraft();
    }

    function bringGitMessageBack() {
        const review = state.gitReview;
        review.typedFor = '';
        if (!review.laidMessage) return;
        state.gitCommitMessage = [state.gitCommitMessage || '', review.laidMessage].filter(text => text.trim()).join('\n\n');
        review.laidMessage = '';
        followCommitDraft();
    }

    // For the banner above the lists.
    function gitMessageWaits() {
        return state.gitReview.laidMessage ? tr('codeStudio.gitMessageWaits', 'The message you had typed before comes back after it.') : '';
    }

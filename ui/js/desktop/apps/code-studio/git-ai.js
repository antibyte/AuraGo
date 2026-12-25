    // Aura and Git: a message for the commit, and a look at the changes before it.

    // Below the button that commits: button gets what asks for a message, proposal what came when the field has a text already.
    // Called each time renderGitCommit() draws. Both are hidden until they get something.
    function drawCommitProposal(_button, _proposal) {}

    // Entries for the menu in the head of the Git view: [{ label, icon, disabled, reason, run }].
    function gitReviewItems() {
        return [];
    }

    // In the head of a comparison (diff-head.js), at every drawing. place is hidden until it gets something. diff.tab.repository
    // names the repository and diff.kind the two versions, see pairKind() in diff-model.js.
    function drawDiffReview(_place, _diff) {}

    // The same for the menu of a comparison: [{ label, icon, disabled, reason, run }].
    function diffReviewItems(_diff) {
        return [];
    }

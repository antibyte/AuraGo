    // Aura and Git: a message for the commit, and a look at the changes before it.

    // Below the button that commits: button gets what asks for a message, proposal what came when the field has a text already.
    // Called each time renderGitCommit() draws. Both are hidden until they get something.
    function drawCommitProposal(_button, _proposal) {}

    // Entries for the menu in the head of the Git view: [{ label, icon, disabled, reason, run }].
    function gitReviewItems() {
        return [];
    }

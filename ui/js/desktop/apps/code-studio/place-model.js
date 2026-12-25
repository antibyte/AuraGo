/* The place that something began at, without DOM access and without texts. A question and an undo belong to the place they were
   asked about: the window, the workspace, the repository, the branch, the commit and the list of files. Also what an answer
   that was lost can mean. Runs in the code-studio bundle (window.CodeStudioPlaceModel) and under node (place-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPlaceModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // From the outside in: in another workspace every repository is another one as well.
    const PARTS = ['window', 'workspace', 'repository', 'branch', 'commit'];

    // The first part that is another one now, '' while all is as it was. asked holds only the parts that count.
    function movedOn(asked, now) {
        return PARTS.find(part => Object.hasOwn(asked, part) && asked[part] !== now[part]) || '';
    }

    // What became of a list of names that somebody has agreed to: those that are still there, those that are gone, and those
    // that have come since.
    function listSince(asked, now) {
        const [before, today] = [new Set(asked), new Set(now)];
        return { still: [...before].filter(name => today.has(name)), gone: [...before].filter(name => !today.has(name)), fresh: [...today].filter(name => !before.has(name)) };
    }

    // The request was sent, but nobody knows what became of it: no answer, one that is no answer, or one that says so itself.
    // With another code the server has refused before it did anything, or it knows that it did not work.
    const LOST = ['timeout', 'git_timeout', 'interrupted', 'ssh_connection_lost', 'connection_lost', 'workspace_unavailable', 'answer_unreadable', 'bad_gateway', 'gateway_timeout'];

    function answerIsLost(err) {
        const { status, code, name, body } = err || {};
        if (body && body.may_have_changed) return true;
        if (code) return LOST.includes(code);
        if (name === 'AbortError') return false; // Given up here.
        return name === 'TypeError' && !status || [408, 502, 503, 504].includes(Number(status));
    }

    return { PARTS, movedOn, listSince, answerIsLost };
});

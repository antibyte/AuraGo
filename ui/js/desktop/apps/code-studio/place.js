    // Whoever waits asks afterwards whether this is still the place it began at. A window can show another workspace by then,
    // where the same path lies on another computer, or another repository. There is one core, stillAt(), and one name for each
    // use of it:
    //
    //   sameWorkspace(target)          => here(). For files: one window and the workspace it shows now.
    //   requestsOf(target)             => ask(request), ask.here(), ask.window. The same for whoever sends requests. Nothing is
    //                                  sent from another workspace, and an answer that comes too late is dropped with
    //                                  workspace_changed.
    //   gitOwnerLive(target, review)   For the panel of a repository: review is the target.gitReview it began with.
    //   gitSteps()                     => ask(request), ask.here(). For an action of several Git requests: each goes only to
    //                                  the repository it began in. What was done there is reported all the same.
    //   gitPlace(), askForGit()        Around a question about a repository, see git-question.js: branch and commit count too.
    //
    // Always taken before the question is asked, never after it: what is taken afterwards belongs to the wrong place already.

    const PLACE = window.CodeStudioPlaceModel;
    const LOST = window.CodeStudioLostAnswer;

    function placeNow(target) {
        const [last] = target.gitLog || [];
        return {
            window: isLiveInstance(target) ? target : null, workspace: target.workspaceId, repository: target.gitReview, branch: target.gitBranch || '', commit: last ? last.hash : ''
        };
    }

    // parts: what counts besides the window and its workspace.
    function placeOf(target, parts = []) {
        const now = placeNow(target);
        return { window: target, ...Object.fromEntries(['workspace', ...parts].map(part => [part, now[part]])) };
    }

    function stillAt(target, place) { return !PLACE.movedOn(place, placeNow(target)); }

    function sameWorkspace(target = state) {
        const place = placeOf(target);
        return () => stillAt(target, place);
    }

    function gitOwnerLive(target, review) { return stillAt(target, { window: target, repository: review }); }

    // Every request after an await goes through one of these two. It belongs to one window and to the place it has now:
    //     const ask = requestsOf(target);          at the start of the function
    //     await ask(() => apiClient.deletePath(path));
    // ask.here() says whether the window is still where it was; a loop over many files stops when it is not.
    function requestsOf(target = state) { return askingFrom(target, sameWorkspace(target), false); }

    function gitSteps() {
        const target = state;
        const place = placeOf(target, ['repository']);
        return askingFrom(target, () => stillAt(target, place), true);
    }

    // reports: an answer counts although the window has gone elsewhere meanwhile.
    function askingFrom(target, here, reports) {
        const ask = async request => {
            if (!here()) throw workspaceChangedError(false);
            const [answer] = await Promise.allSettled([runWithInstance(target, async () => request())]);
            const done = answer.status === 'fulfilled';
            if (!here() && !(done && reports)) throw workspaceChangedError(done, answer.value);
            if (!done) throw answer.reason;
            return answer.value;
        };
        return Object.assign(ask, { here, window: target });
    }

    // sent: the server has done it, only this window no longer needs the answer.
    function workspaceChangedError(sent, answer) {
        const error = new Error(tr('codeStudio.workspaceChanged', 'The workspace was changed in the meantime, so this was not carried out.'));
        error.code = 'workspace_changed';
        error.sent = sent;
        error.answer = answer;
        return error;
    }

/* A merge, a rebase, a cherry-pick or a revert, without DOM access and without texts: what the server says about the one that
   waits, which commits it is about, and the course of one that was begun here. Runs in the code-studio bundle
   (window.CodeStudioOperationModel) and under node (git-operation-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioOperationModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const KINDS = ['merge', 'rebase', 'cherry-pick', 'revert'];
    const MOST = 100; // so many commits are taken over or back in one go

    // An answer of /git/operation in a form that is always complete. kind: '' when nothing waits; 'am' and 'bisect' can only be
    // ended in the terminal. head is the commit that the next request has to name.
    function operationState(answer) {
        const { operation, message, head, branch, step, steps, conflicts } = answer || {};
        const { count, paths } = conflicts || {};
        return {
            kind: String(operation || ''), message: String(message || '').trim(), head: String(head || ''), branch: String(branch || ''),
            step: Number(step) || 0, steps: Number(steps) || 0, conflicts: { count: Number(count) || 0, paths: Array.isArray(paths) ? paths : [] }
        };
    }

    const endsHere = kind => KINDS.includes(kind);
    // A merge is one commit, it has nothing to leave out.
    const canSkip = kind => endsHere(kind) && kind !== 'merge';

    // The commits that lead to `to` and not to `from`, newest first, from a page of the list of all commits. A merge brings
    // them, a rebase makes them anew. count is how many there are: null when the page does not hold every one of them.
    function commitsBetween(commits, from, to, count) {
        const parents = new Map(commits.map(commit => [commit.hash, commit.parents || []]));
        const leadingTo = start => {
            const found = new Set();
            const waiting = [start];
            while (waiting.length) {
                const hash = waiting.pop();
                if (found.has(hash) || !parents.has(hash)) continue;
                found.add(hash);
                waiting.push(...parents.get(hash));
            }
            return found;
        };
        const known = leadingTo(from);
        const wanted = leadingTo(to);
        const list = commits.filter(({ hash }) => wanted.has(hash) && !known.has(hash));
        return list.length === count ? list : null;
    }

    // Commits as the history lists them, newest first, in the order in which they are done.
    function chainOrder(kind, commits) { return kind === 'cherry-pick' ? commits.slice().reverse() : commits.slice(); }

    /* ---- The course of one operation ---- */

    // What was begun in this window, until it has ended. A cherry-pick or a revert of several commits is one request for each.
    //   name    what is merged, or what the branch is moved to
    //   branch  the one it was begun on. The commits still to come are for this one, whatever is checked out later
    //   start   the commit before all of it, '' when it was begun elsewhere
    //   head    the commit after the last step
    //   rest    the commits that are still to come: { hash, subject, parent }; the first one is the next
    //   made, empty, left   how many became a commit, had nothing to add and were left out
    //   alone   nobody else has made a commit in between, so everything after start belongs to it
    //   waits   one of its steps has stopped and waits
    function newCourse({ kind, name = '', branch = '', head, rest = [], started = true }) {
        return { kind, name, branch, start: started ? head : '', head, rest, total: rest.length, made: 0, empty: 0, left: 0, alone: true, waits: false };
    }

    // Does what waits belong to this course? Somebody can have ended its step in the terminal and begun another one of the same
    // kind. While a merge, a cherry-pick or a revert waits, the last commit is still the one from before it.
    function isOf(course, running, branch) {
        if (!course || !course.waits || !running || course.kind !== running.kind) return false;
        return course.kind === 'rebase' || (running.head === course.head && branch === course.branch);
    }

    // Is what waits now still what somebody was asked about? Two merges can begin at the same commit.
    function sameOperation(a, b) { return !!a && !!b && ['kind', 'message', 'head', 'branch', 'step', 'steps'].every(part => a[part] === b[part]); }

    // The answer to a request got lost, and this is what the repository shows since: { running, branch, log }, before: the last
    // commit and what waited at the time of the request. Resolves to an answer for noteStep(), or null when nothing has happened.
    function answerAfterLoss(course, { action }, before, { running, branch, log }) {
        const head = log[0] ? log[0].hash : '';
        const moved = head !== before.head;
        if (running && running.kind === course.kind) {
            const goesOn = action === 'start' || (action !== 'abort' && !sameOperation(running, before.running));
            return goesOn ? { result: 'conflicts', operation: running.kind, head: running.head || head, conflicts: running.conflicts } : null;
        }
        if (running || (course.kind !== 'rebase' && branch !== course.branch)) return null;
        if (action === 'abort') return { result: 'done', operation: '', head };
        // A commit that was made has the one from before right below it.
        const isChain = course.kind === 'cherry-pick' || course.kind === 'revert';
        if (moved) return isChain && !(log[1] && log[1].hash === before.head) ? null : { result: 'done', operation: '', head };
        return action === 'start' ? null : { result: action === 'skip' ? 'done' : 'nothing', operation: '', head };
    }

    function nextStep({ rest }) {
        const [commit] = rest;
        return commit ? { action: 'start', ref: commit.hash, hash: commit.hash, ...(commit.parent && { parent: commit.parent }) } : null;
    }

    // Before a request. head is the commit the window shows as the last one.
    function atHead(course, head) {
        if (head === course.head) return;
        course.head = head;
        course.alone = false;
    }

    // After a request that was not refused. A commit that has stopped with a conflict is made by the step that ends it.
    function noteStep(course, { action }, answer) {
        const { result, head, operation } = answer;
        const moved = head !== course.head;
        course.head = head;
        if (action === 'start') course.rest = course.rest.slice(1);
        if (action === 'abort') course.rest = [];
        course.waits = !!operation;
        if (operation) return;
        if (result === 'nothing') course.empty += 1;
        else if (action === 'skip' && !moved) course.left += 1;
        else if (action !== 'abort') course.made += 1;
    }

    // Where a reset would lead that takes back exactly this operation; '' when there is nothing, or when it would take more.
    function wayBack({ start, head, alone }) { return start && alone && start !== head ? start : ''; }

    // Has the user written a message of his own? Then the commit is made with it, else Git takes the one it has prepared.
    function ownMessage(typed, prepared) {
        const text = String(typed || '').trim();
        return !!text && text !== String(prepared || '').trim();
    }

    return { KINDS, MOST, operationState, endsHere, canSkip, commitsBetween, chainOrder, newCourse, isOf, sameOperation, answerAfterLoss, nextStep, atHead, noteStep, wayBack, ownMessage };
});

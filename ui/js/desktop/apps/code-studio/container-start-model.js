(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.CodeStudioContainerStartModel = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    // What the answers of the server say about the container of the local workspace. A need is one word: 'missing', 'stopped',
    // 'busy', or for a container that does not match the settings 'workspace_folder', 'network' and 'settings'. '' means it
    // can be used. Nothing here knows a window or sends a request, see container-start.js.

    const REPLACE_NEEDS = ['workspace_folder', 'network', 'settings'];
    const DENIED = ['docker_disabled', 'docker_readonly', 'code_studio_disabled', 'desktop_disabled', 'desktop_scope_required', 'desktop_readonly', 'unauthorized', 'access_revoked'];

    function codeOf(err) {
        return String(err && (err.body && err.body.code || err.code) || '');
    }

    function needOf(code, reason) {
        if (code === 'container_not_running') return ['stopped', 'busy'].includes(reason) ? reason : 'missing';
        return code === 'container_replace_needed' ? (REPLACE_NEEDS.includes(reason) ? reason : 'settings') : '';
    }

    // What a refused request needs before it can be sent again. '' when the refusal is about something else.
    function needOfError(err) {
        return needOf(codeOf(err), err && err.body && err.body.reason);
    }

    function isReplaceNeed(need) { return REPLACE_NEEDS.includes(need); }

    // The answer of GET /status. An older server says only whether the container runs.
    function readStatus(answer) {
        const studio = answer && answer.code_studio || {};
        const told = typeof studio.start_needed === 'string';
        const need = told ? studio.start_needed : studio.running === false ? 'stopped' : '';
        return { enabled: !!studio.enabled, need, start: answer && answer.start || null, update: answer && answer.update || null };
    }

    function jobRuns(job) {
        return !!job && !job.ended_at && job.state !== 'done' && job.state !== 'failed';
    }

    // Somebody waits for the job that began at startedAt. What to do after this status:
    //   { act: 'wait', phase }   it still runs, or another page has the container in its hands
    //   { act: 'ready' }         the container can be used
    //   { act: 'failed', job }   the job has ended without it
    //   { act: 'start' }         nobody is at work any more, and the container is still not there
    function nextStep(status, startedAt) {
        const job = [status.start, status.update].find(jobRuns);
        if (job) return { act: 'wait', phase: phaseOf(job.state), job };
        if (status.start && startedAt && status.start.started_at === startedAt && status.start.state === 'failed') return { act: 'failed', job: status.start };
        if (!status.need) return { act: 'ready' };
        return status.need === 'busy' ? { act: 'wait', phase: 'busy', job: null } : { act: 'start' };
    }

    function phaseOf(state) { return ['loading', 'ending'].includes(state) ? state : 'starting'; }

    // Why there is no container after an attempt: kind 'replace' (the user has to decide), 'denied' (somebody else has to) or
    // 'failed'. left says what there is now, as the server names it.
    function troubleOf(err) {
        const need = needOfError(err);
        const code = codeOf(err);
        const body = err && err.body || {};
        const kind = isReplaceNeed(need) ? 'replace' : DENIED.includes(code) || Number(err && err.status) === 401 ? 'denied' : 'failed';
        return { kind, code, need, left: String(body.message_code || ''), error: err };
    }

    // Reading alone may start a container that only stands still, so whoever may not send a start goes on in that case.
    function readingStarts(err, need) {
        return codeOf(err) === 'desktop_scope_required' && (need === 'stopped' || need === '');
    }

    return { needOf, needOfError, isReplaceNeed, readStatus, jobRuns, nextStep, phaseOf, troubleOf, readingStarts };
});

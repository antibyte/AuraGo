/* Renewing the container of the local workspace: what each answer of the server means. Texts are labels { key, text, vars }.
     renewalStep(before, now)   before: the job that is followed, now: "update" of GET /status
                                => 'runs', 'ended' or 'gone' (AuraGo has started anew and knows nothing about it any more)
     renewalWords(job)          { text, detail, tone } for a job that runs or has ended
     renewalRefused(err)        the same for a start the server has refused, or that nobody has answered (renew_unknown)
     endedSomething(job)        whether programs and terminals were ended by it
   A code nobody knows gets the general sentence. Pure functions without DOM access. Runs in the code-studio bundle
   (window.CodeStudioContainerUpdate, behind container-start-model.js) and under node (container-update-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioContainerStartModel);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioContainerUpdate = api;
})(typeof window !== 'undefined' ? window : null, CONTAINER => {
    'use strict';

    // The phases and "failed", the codes of a job or a refusal, and what is left afterwards. The names are those of the server.
    const STATES = {
        loading: 'Loading the new image. You can go on working.',
        ending: 'Ending programs and terminals.',
        starting: 'Starting the new workspace.',
        failed: 'The workspace could not be renewed.'
    };
    const ERRORS = {
        local_only: 'Only the local workspace can be renewed. AuraGo does not manage the other ones.',
        container_busy: 'The workspace is already being renewed.',
        image_pull_failed: 'The new image could not be loaded.',
        container_inspect_failed: 'Docker did not give a clear answer about the current workspace.',
        workspace_missing: 'The folder of the workspace is not there.',
        container_stop_failed: 'The current workspace could not be stopped.',
        container_remove_failed: 'The container of the current workspace could not be removed.',
        container_start_failed: 'The new workspace did not start.',
        update_canceled: 'The renewal was canceled because settings changed or AuraGo is shutting down.',
        docker_disabled: 'Docker is switched off. The local workspace needs it.',
        docker_readonly: 'Docker is read-only. The workspace cannot be renewed.',
        docker_host_changed: 'The Docker host has just changed. Try again.',
        desktop_readonly: 'The desktop is read-only. The workspace cannot be renewed.'
    };
    const LEFT = {
        workspace_renewed: 'The workspace runs with the new image. Your files are unchanged. Programs that you installed in the container have to be installed again.',
        image_current: 'The workspace already has the latest image.',
        workspace_unchanged: 'Nothing was changed. You can go on working.',
        workspace_restored: 'The workspace runs with the previous image again. Programs and terminals were ended, and programs installed in the container have to be installed again.',
        workspace_stopped: 'The workspace is stopped. It starts again as soon as you open a file, a terminal or a program. Your files are unchanged.'
    };

    function label(name, text) { return { key: 'codeStudio.' + name, text, vars: {} }; }
    function said(texts, prefix, code) { return Object.hasOwn(texts, code) ? label(`${prefix}_${code}`, texts[code]) : null; }
    const failed = () => said(STATES, 'updateState', 'failed');

    function renewalStep(before, now) {
        if (!now || !before || now.started_at !== before.started_at) return 'gone';
        return CONTAINER.jobRuns(now) ? 'runs' : 'ended';
    }

    function renewalWords(job) {
        if (CONTAINER.jobRuns(job)) return { text: said(STATES, 'updateState', job.state === 'failed' ? '' : job.state) || label('renewRuns', 'The workspace is being renewed.'), detail: [], tone: '' };
        const left = said(LEFT, 'updateMessage', String(job.message_code || ''));
        if (job.state === 'done') return { text: job.message_code === 'image_current' ? left : label('renewDone', 'The workspace has been renewed.'), detail: job.message_code === 'image_current' ? [] : [left].filter(Boolean), tone: 'success' };
        return { text: failed(), detail: [said(ERRORS, 'updateError', String(job.code || '')), left].filter(Boolean), tone: 'danger' };
    }

    // Without a code the server has said only that this user may not.
    function renewalRefused(err) {
        const code = String(err && (err.code || err.body && err.body.code) || '');
        if (code === 'renew_unknown') return { text: label('renewBegunUnknown', 'Whether the workspace is being renewed is not known.'), detail: [label('renewUnknownWhy', 'AuraGo does not answer. As soon as it does, you see it here.')], tone: 'warning' };
        const detail = Number(err && err.status) === 403 && (!code || code === 'desktop_scope_required') ? label('containerAskAdmin', 'Only an administrator of AuraGo may do that.') : said(ERRORS, 'updateError', code);
        return { text: failed(), detail: detail ? [detail] : [], tone: 'danger' };
    }

    function endedSomething(job) { return ['workspace_renewed', 'workspace_restored', 'workspace_stopped'].includes(job.message_code); }

    return { STATES, ERRORS, LEFT, renewalStep, renewalWords, renewalRefused, endedSomething };
});

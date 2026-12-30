(function () {
    'use strict';

    // Background jobs, project refresh, the dialog frame, the queue of the export workspace, AI generation and voiceover dialogs.
    const P = window.VideoStudioParts;
    const { API, TERMINAL } = P;
    const T = (...args) => P.T(...args);
    const assetAtProjectRate = (...args) => P.assetAtProjectRate(...args);
    const canonicalProject = (...args) => P.canonicalProject(...args);
    const clamp = (...args) => P.clamp(...args);
    const closePopovers = (...args) => P.closePopovers(...args);
    const esc = (...args) => P.esc(...args);
    const hydrateProject = (...args) => P.hydrateProject(...args);
    const icon = (...args) => P.icon(...args);
    const idempotencyKey = (...args) => P.idempotencyKey(...args);
    const keepOwnedAssetFields = (...args) => P.keepOwnedAssetFields(...args);
    const renderAssets = (...args) => P.renderAssets(...args);
    const renderUI = (...args) => P.renderUI(...args);
    const request = (...args) => P.request(...args);
    const saveProject = (...args) => P.saveProject(...args);
    const showConflict = (...args) => P.showConflict(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const trCount = (...args) => P.trCount(...args);

    // Preview proxies (2a): finished imports of these kinds queue one; proxy and range-render jobs never change the
    // project document and stay out of the jobs list.
    const PROXY_SOURCES = ['probe', 'generate', 'reverse'];
    const QUIET_KINDS = ['preview', 'range_render'];
    const PROXY_POLL_MS = 1500;

    async function loadJobs(s) {
        if (!s.projectId || s.disposed) return;
        const projectId = s.projectId, epoch = s.projectEpoch, listGeneration = s.jobsListGeneration = (s.jobsListGeneration || 0) + 1;
        const requestVersions = new Map(s.jobStatusRequestSeqs || []);
        const response = await request(API + '/jobs?project_id=' + encodeURIComponent(projectId), { signal: s.abort.signal });
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId || listGeneration !== s.jobsListGeneration) return;
        const previous = new Map(s.jobs.map(job => [job.id, job.status]));
        const existing = new Map(s.jobs.map(job => [job.id, job]));
        if (!s.jobStatusCheckedAt) s.jobStatusCheckedAt = new Map();
        const jobs = Array.isArray(response.body.jobs) ? response.body.jobs : [];
        const checkedAt = Date.now();
        s.jobs = jobs.map(job => {
            const startedAt = requestVersions.get(job.id) || 0;
            const latest = s.jobStatusRequestSeqs?.get(job.id) || 0;
            if (latest > startedAt && existing.has(job.id)) return existing.get(job.id);
            if (job.id) s.jobStatusCheckedAt.set(job.id, checkedAt);
            return job;
        });
        s.jobs.forEach(job => {
            if (TERMINAL.includes(job.status) && !s.finishedJobs?.has(job.id)) {
                if (!s.finishedJobs) s.finishedJobs = new Set();
                s.finishedJobs.add(job.id);
                // Proxies and range renders leave the project document as it is.
                if (job.status === 'succeeded' && !QUIET_KINDS.includes(job.kind)) refreshProject(s).catch(() => {});
                const was = previous.get(job.id);
                // Only a job this tab saw unfinished counts: media imported before the session gets no proxy on open.
                if (was && !TERMINAL.includes(was)) { announceJob(s, job); noteFinishedJob(s, job); }
            }
        });
        adoptProxyJobs(s);
        renderJobs(s);
        pumpProxies(s);
    }
    function fill(text, vars) { return Object.keys(vars || {}).reduce((out, key) => out.split('{{' + key + '}}').join(vars[key]), text); }
    function jobStatusCheckedText(s, id) {
        const checkedAt = s.jobStatusCheckedAt?.get(id);
        if (!checkedAt) return '';
        const time = new Date(checkedAt).toLocaleTimeString(P.uiLocale(), { hour: '2-digit', minute: '2-digit' });
        return fill(tr(s, 'generationStatusChecked', 'AuraGo status checked at {{time}}'), { time });
    }
    function hasUnknownProviderStatus(job) { return !!job.external_status_unknown && ['failed', 'cancelled', 'interrupted'].includes(job.status); }
    function uncertainGenerationJobs(s) { return s.jobs.filter(job => job.kind === 'generate' && hasUnknownProviderStatus(job)); }
    function generationStatusWarning(s, scope) {
        const text = (key, fallback) => esc(s, tr(s, key, fallback)), title = `vs-ai-status-title-${scope}-${esc(s, s.id)}`;
        return `<section class="vs-ai-status-warning" data-ai-status-warning hidden role="note" aria-live="polite" aria-labelledby="${title}"><h3 id="${title}">${text('generationStatusUnknownLabel', 'Provider status unknown')}</h3><p data-ai-status-copy>${text('generationUnknownCostWarning', 'The provider may still be processing another clip for this project. Starting another generation may incur a separate charge. Check the saved AuraGo task status below before continuing.')}</p><div class="vs-ai-status-jobs" data-ai-status-jobs></div></section>`;
    }
    function syncGenerationStatusWarning(s) {
        const jobs = uncertainGenerationJobs(s);
        s.app.querySelectorAll('[data-ai-status-warning]').forEach(warning => syncGenerationStatusRows(s, warning, jobs));
    }
    function syncGenerationStatusRows(s, warning, jobs) {
        const rows = warning.querySelector('[data-ai-status-jobs]');
        if (!rows) return;
        const current = new Map([...rows.querySelectorAll('[data-ai-status-job]')].map(row => [row.dataset.aiStatusJob, row]));
        const keep = new Set(), removedFocusedRow = [...current.values()].some(row => !jobs.some(job => job.id === row.dataset.aiStatusJob) && row.contains(document.activeElement));
        warning.hidden = !jobs.length;
        jobs.forEach(job => {
            let row = current.get(job.id);
            if (!row) {
                row = document.createElement('div'); row.className = 'vs-ai-status-job'; row.dataset.aiStatusJob = job.id;
                const id = document.createElement('span'); id.className = 'vs-ai-status-id'; id.textContent = job.id;
                const detail = document.createElement('div'); detail.className = 'vs-ai-status-detail';
                const checked = document.createElement('small'); checked.dataset.jobStatusChecked = '';
                const button = document.createElement('button'); button.type = 'button'; button.className = 'vs-text-button'; button.dataset.jobStatusRefresh = job.id;
                detail.append(checked, button); row.append(id, detail);
            }
            keep.add(job.id);
            const checked = row.querySelector('[data-job-status-checked]'), button = row.querySelector('[data-job-status-refresh]');
            if (checked) { checked.textContent = jobStatusCheckedText(s, job.id); checked.dataset.checkedAt = String(s.jobStatusCheckedAt?.get(job.id) || ''); }
            if (button) {
                const label = tr(s, 'generationStatusCheck', 'Check AuraGo status');
                button.textContent = label; button.setAttribute('aria-label', label + ' ' + job.id);
                const busy = !!s.jobStatusRefreshes?.has(job.id);
                button.setAttribute('aria-disabled', busy ? 'true' : 'false');
                if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
            }
            if (!row.isConnected) rows.append(row);
        });
        for (const [id, row] of current) if (!keep.has(id)) row.remove();
        if (removedFocusedRow) (rows.querySelector('[data-job-status-refresh]') || warning.parentElement.querySelector('[data-ai-prompt], [data-ai-words]:enabled') || s.q('[data-tab="ai"]'))?.focus();
    }
    async function refreshJobStatus(s, id) {
        if (!id || !s.projectId || s.disposed) return;
        const current = s.jobs.find(job => job.id === id && job.external_status_unknown);
        if (!current) return;
        if (!s.jobStatusRefreshes) s.jobStatusRefreshes = new Set();
        if (s.jobStatusRefreshes.has(id)) return;
        s.jobStatusRefreshes.add(id);
        if (!s.jobStatusRequestSeqs) s.jobStatusRequestSeqs = new Map();
        const listGeneration = s.jobsListGeneration || 0;
        const requestSeq = (s.jobStatusRequestSeqs.get(id) || 0) + 1;
        s.jobStatusRequestSeqs.set(id, requestSeq);
        const refreshButtons = () => [...s.app.querySelectorAll('[data-job-status-refresh]')].filter(item => item.dataset.jobStatusRefresh === id);
        refreshButtons().forEach(button => { button.setAttribute('aria-disabled', 'true'); button.setAttribute('aria-busy', 'true'); });
        const projectId = s.projectId, epoch = s.projectEpoch;
        try {
            const response = await request(API + '/jobs/' + encodeURIComponent(id), { signal: s.abort.signal });
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId || listGeneration !== s.jobsListGeneration || requestSeq !== s.jobStatusRequestSeqs.get(id)) return;
            const index = s.jobs.findIndex(job => job.id === id);
            const updated = response.body;
            if (index < 0 || !updated || updated.id !== id || updated.project_id !== projectId) return;
            s.jobs[index] = updated;
            if (!s.jobStatusCheckedAt) s.jobStatusCheckedAt = new Map();
            s.jobStatusCheckedAt.set(id, Date.now());
            renderJobs(s);
        } finally {
            s.jobStatusRefreshes.delete(id);
            refreshButtons().forEach(button => { button.setAttribute('aria-disabled', 'false'); button.removeAttribute('aria-busy'); });
        }
    }
    const clockSeconds = value => window.VideoStudioTime.clockSeconds(value);
    function jobFailure(job) {
        if (job.external_status_unknown && ['failed', 'cancelled', 'interrupted'].includes(job.status)) return ['generationStatusUnknown', 'The provider may still be processing. Checking AuraGo status only reloads the saved task; it does not contact the provider or start another paid request. Confirm the provider status before trying again.'];
        if (job.error === 'generation_provider_failed') {
            const status = Number(job.result?.provider_http_status);
            if (Number.isInteger(status) && status >= 400 && status < 500) return ['generationProviderRejected', 'The provider rejected the request (HTTP {{status}}).', { status }];
            return ['generationProviderFailed', 'The provider reported that video generation failed.'];
        }
        if (job.error === 'render_segment_failed') {
            const result = job.result || {};
            return ['renderSegmentFailed', 'Rendering failed between {{from}} and {{to}}. Check the clips there and try again.', { from: clockSeconds(result.failed_from_seconds), to: clockSeconds(result.failed_to_seconds) }];
        }
        return ({ reverse_range_too_long: ['reverseTooLong', 'Reverse works on up to 5 minutes at a time.'], reverse_failed: ['reverseFailed', 'The clip could not be reversed.'], still_failed: ['stillFailed', 'The frame could not be captured.'], frame_export_failed: ['frameExportFailed', 'The frame could not be exported.'], no_audio: ['noAudioToRender', 'There is no audible audio to export.'], project_size_limit: ['projectStorageFull', 'This project has reached its storage limit. Remove media or use another project.'], asset_size_limit: ['fileTooLarge', 'The file is larger than the server limit.'], request_too_large: ['requestTooLarge', 'The request exceeds the server size limit.'], budget_blocked: ['budgetBlocked', 'Generation or voice synthesis is blocked by the current budget policy.'], generation_import_failed: ['generatedImportFailed', 'The generated clip could not be added to this project.'], insufficient_disk_space: ['diskSpaceLow', 'The server does not have enough free disk space for this export.'], render_too_many_inputs: ['tooManyClipsAtOnce', 'Too many clips play at the same time in one part of the timeline. Remove or shorten some of the overlapping clips.'], render_too_many_luts: ['tooManyLUTsAtOnce', 'Too many LUT effects play at the same time in one part of the timeline. Remove some of them there.'], export_size_limit: ['exportTooLarge', 'The video is larger than the export size limit set in the Video Studio settings.'], duplicate_quota: ['duplicateTooLarge', 'The copy would exceed this project\'s storage limit.'], duplicate_failed: ['duplicateFailed', 'The project could not be copied.'], invalid_range: ['invalidRange', 'The in/out range is not valid.'], media_in_use: ['mediaInUse', 'This media is still in use. Save the project and try again.'], range_render_failed: ['rangeFailed', 'The range could not be rendered. Try again.'], range_too_long: ['rangeTooLong', 'Render range exactly works on up to 60 seconds. Move the in and out points closer together.'], feature_unavailable: ['featureUnavailable', 'The server\'s FFmpeg lacks a filter this project needs. Update FFmpeg or remove that effect or transition.'], source_aspect_extreme: ['sourceAspectExtreme', 'This video is too wide or too tall. Its longer side may be at most 16 times its shorter side.'], voiceover_failed: ['voiceover.failed', 'The voiceover could not be created.'], voiceover_provider_failed: ['voiceover.providerFailed', 'The voice provider could not read the text. Try again later or choose another voice.'], voiceover_unavailable: ['voiceover.unavailable', 'Voiceover needs a ready text-to-speech voice.'], voice_unknown: ['voiceover.voiceUnknown', 'The chosen voice is not available. Choose another voice.'], voiceover_too_long: ['voiceover.tooLong', 'The text has too many parts for one voiceover. Shorten it or join short lines.'], invalid_text: ['voiceover.invalidText', 'Enter a text of 1 to 5000 characters.'], asset_count_limit: ['voiceover.assetLimit', 'This project has reached its media limit. Remove media first.'] })[job.error] || ['jobFailed', 'This task could not be completed.'];
    }
    // The server keeps no file name and tells the size and the quality only at the end. What an export was started with stays
    // in this browser, for the latest ones: id -> { name, width, height, quality, audio_only, options }.
    const PREF_EXPORTS = 'aurago.videoStudio.exports', EXPORTS_KEPT = 60;
    function keptExports() {
        try { const list = JSON.parse(P.readPref(PREF_EXPORTS) || '[]'); return Array.isArray(list) ? list.filter(entry => Array.isArray(entry) && entry[0] && entry[1] && typeof entry[1] === 'object') : []; } catch (_) { return []; }
    }
    function exportInfo(s, id) {
        if (!id || !s.id) return null;
        if (!s.exportInfos) s.exportInfos = new Map(keptExports());
        return s.exportInfos.get(id) || null;
    }
    function keepExport(s, job, info) {
        exportInfo(s, job.id);
        s.exportInfos.set(job.id, info);
        P.writePref(PREF_EXPORTS, JSON.stringify(keptExports().filter(entry => entry[0] !== job.id).concat([[job.id, info]]).slice(-EXPORTS_KEPT)));
    }
    // The download name: the chosen name, or the project name with " (in-out)" for a range export; then ".mp4" (or ".m4a" for
    // audio-only).
    function exportName(s, job) {
        const kept = job && exportInfo(s, job.id);
        if (kept && kept.name) return kept.name + (kept.audio_only ? '.m4a' : '.mp4');
        const base = String(s.project && s.project.name || tr(s, 'untitled', 'Untitled project')).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80);
        const ext = job && job.result && job.result.audio_only ? '.m4a' : '.mp4';
        return base + (job && job.result && job.result.range ? ' (in-out)' : '') + ext;
    }
    function exportFrameName(s, job) {
        const base = String(s.project && s.project.name || tr(s, 'untitled', 'Untitled project')).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80);
        if (job && job.result && typeof job.result.frame === 'number') return base + '-frame-' + job.result.frame + '.png';
        return (job && job.artifact && job.artifact.name) || 'frame.png';
    }
    // Finished render and generation jobs get one toast; probes are quiet unless they fail.
    function announceJob(s, job) {
        if (s.notifiedJobs.has(job.id) || s.jobLocalStops.has(job.id) || s.disposed) return;
        s.notifiedJobs.add(job.id);
        const artifact = job.artifact && safeSameOrigin(job.artifact.download_url);
        if (job.kind === 'render' && job.status === 'succeeded' && artifact) showNotice(s, ...(job.result && job.result.audio_only ? ['exportSoundReady', 'The sound file is ready.'] : ['exportReady', 'Your video is ready.']), false, { href: artifact, download: exportName(s, job), label: tr(s, 'download', 'Download') });
        else if (job.kind === 'generate' && job.status === 'succeeded') showNotice(s, 'generationReady', 'The generated clip is in your media library.', false);
        else if ((job.kind === 'still' || job.kind === 'frame_export') && job.status === 'succeeded' && artifact) showNotice(s, 'frameExported', 'Your frame is ready.', false, { href: artifact, download: exportFrameName(s, job), label: tr(s, 'download', 'Download') });
        else if (job.kind === 'reverse' && job.status === 'succeeded') showNotice(s, 'reverseReady', 'The reversed clip is in your media library.', false);
        else if (job.kind === 'voiceover' && job.status === 'succeeded') {
            const scene = job.result && job.result.scene_id;
            if (scene && job.result.scene_updated) showNotice(s, 'voiceover.sceneReady', 'The scene narration is ready.', false);
            else if (scene) showNotice(s, 'voiceover.sceneChanged', 'The narration changed in the meantime. The voiceover is in your media library.', false);
            else showNotice(s, 'voiceover.ready', 'The voiceover is in your media library.', false);
        }
    }
    // Proxy and range-render jobs belong to the library badge and the compare overlay, not to the jobs list.
    function visibleJobs(s) {
        return s.jobs.filter(job => !s.jobLocalStops.has(job.id) && !QUIET_KINDS.includes(job.kind) && !(job.kind === 'probe' && job.status === 'succeeded'));
    }
    function installEmailExports(s) {
        window.AuraDesktopEmail?.attach(s.id, () => s.q && s.q('.vs-tb-actions'), () => {
            const jobs=visibleJobs(s).filter(job=>job.status==='succeeded'&&job.artifact?.download_url&&safeSameOrigin(job.artifact.download_url));
            return {key:s.projectEpoch,signal:s.abort.signal,disabled:s.disposed||!jobs.length,subject:s.project?.name,
                formats:jobs.map(job=>({id:job.id,label:job.kind==='render'?exportName(s,job):String(job.artifact.download_url).split('/').pop()})),
                createFiles:(id,signal)=>{const job=jobs.find(item=>item.id===id);return window.AuraDesktopEmail.files([{url:job.artifact.download_url,name:job.kind==='render'?exportName(s,job):String(job.artifact.download_url).split('/').pop().split('?')[0]}],signal);}};
        });
    }
    function renderJobsButton(s) {
        const button = s.q('[data-action="jobs"]');
        if (!button) return;
        // The e-mail button joins the end of the row; it stands before the export button, which keeps the right edge.
        const mail = s.q('[data-email-export]'), exportButton = s.q('.vs-export-button');
        if (mail && exportButton && mail.nextElementSibling !== exportButton) mail.parentNode.insertBefore(mail, exportButton);
        const jobs = visibleJobs(s);
        const active = jobs.filter(job => !TERMINAL.includes(job.status));
        const failed = jobs.filter(job => job.status === 'failed' && !hasUnknownProviderStatus(job));
        const uncertain = jobs.some(hasUnknownProviderStatus);
        button.hidden = !jobs.length && s.q('[data-jobs-popover]').hidden;
        button.classList.toggle('is-busy', !!active.length);
        button.classList.toggle('has-failure', !active.length && !!failed.length);
        const render = active.find(job => job.kind === 'render');
        // The ring shows how far the running tasks are, the number how many run (or, when none does, how many are listed).
        const share = active.length ? active.reduce((sum, job) => sum + clamp(Number(job.progress || 0), 0, 1), 0) / active.length : 1, length = 2 * Math.PI * 10;
        s.q('[data-jobs-icon]').innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke-width="2" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" class="vs-ring-track"/>${share > 0 ? `<circle cx="12" cy="12" r="10" class="vs-ring-value" stroke-linecap="round" stroke-dasharray="${(length * share).toFixed(2)} ${length.toFixed(2)}" transform="rotate(-90 12 12)"/>` : ''}</svg><b aria-hidden="true">${active.length || jobs.length}</b>`;
        const label = s.q('[data-jobs-label]');
        label.textContent = render ? tr(s, 'exportingPercent', 'Exporting {{percent}} %').replace('{{percent}}', String(Math.round(clamp(Number(render.progress || 0), 0, 1) * 100))) : active.length ? trCount(s, 'jobsRunning', active.length, '1 running', '{{count}} running') : uncertain ? tr(s, 'generationStatusUnknownLabel', 'Provider status unknown') : failed.length ? tr(s, 'job_failed', 'Failed') : tr(s, 'job_succeeded', 'Completed');
        button.title = tr(s, 'backgroundJobs', 'Background jobs') + ': ' + label.textContent;
        button.setAttribute('aria-label', button.title);
    }
    function renderJobs(s) {
        const host = s.q('[data-jobs]');
        if (!host) return;
        // A task cannot disappear under a pressed pointer.
        if (P.whenFree) P.whenFree(s, 'header:jobs', () => drawJobs(s, host)); else drawJobs(s, host);
        renderJobsButton(s);
        syncGenerationStatusWarning(s);
        if (window.VideoStudioPlan && window.VideoStudioPlan.jobsChanged) window.VideoStudioPlan.jobsChanged(s);
        if (P.notify) P.notify(P.onJobs, s);
    }
    function drawJobs(s, host) {
        const visible = visibleJobs(s), percentOf = job => Math.round(clamp(Number(job.progress || 0), 0, 1) * 100);
        const statusUnknown = hasUnknownProviderStatus;
        const stateOf = job => (statusUnknown(job) ? tr(s, 'generationStatusUnknownLabel', 'Provider status unknown') : tr(s, 'job_' + job.status, job.status)) + (TERMINAL.includes(job.status) ? '' : ', ' + percentOf(job) + ' %');
        // The poll changes only the progress most of the time: then the buttons stay the same elements (focus, tooltip).
        const key = JSON.stringify(visible.map(job => [job.id, job.kind, job.status, job.error, job.external_status_unknown, job.artifact && job.artifact.download_url]));
        if (host._vsJobs === key && host.childElementCount) {
            syncQueueLink(s);
            visible.forEach(job => {
                const item = host.querySelector(`[data-job="${window.CSS && CSS.escape ? CSS.escape(job.id) : job.id}"]`), bar = item && item.querySelector('.vs-job-bar');
                if (!item) return;
                item.querySelector('.vs-job-state').textContent = stateOf(job);
                if (bar) { bar.setAttribute('aria-valuenow', String(percentOf(job))); bar.firstElementChild.style.width = percentOf(job) + '%'; }
                const checked = item.querySelector('[data-job-status-checked]');
                if (checked) {
                    checked.textContent = jobStatusCheckedText(s, job.id);
                    checked.dataset.checkedAt = String(s.jobStatusCheckedAt?.get(job.id) || '');
                }
            });
            return;
        }
        host._vsJobs = key;
        const link = `<button type="button" class="vs-text-button vs-jobs-open" data-queue-open><span>${esc(s, tr(s, 'exportOpen', 'Open exports'))}</span>${icon('chevronRight', 14)}</button>`;
        const active = document.activeElement, inside = active && host.contains(active) ? active.closest('[data-job]') : null, focused = inside ? inside.dataset.job : '';
        const tool = (data, name, text) => `<button type="button" class="vs-icon-button is-dense is-quiet" ${data} aria-label="${text}" title="${text}">${icon(name, 16)}</button>`;
        host.innerHTML = visible.length ? visible.map(job => {
            const percent = percentOf(job);
            const terminal = TERMINAL.includes(job.status);
            const failure = job.status === 'failed' || (job.external_status_unknown && ['cancelled', 'interrupted'].includes(job.status)) ? jobFailure(job) : null;
            const artifact = job.artifact && safeSameOrigin(job.artifact.download_url);
            const dlName = job.kind === 'render' ? exportName(s, job) : (job.kind === 'still' || job.kind === 'frame_export') ? exportFrameName(s, job) : '';
            const id = esc(s, job.id), name = esc(s, job.kind === 'render' ? dlName : tr(s, 'job_' + job.kind, job.kind)), download = esc(s, tr(s, 'download', 'Download'));
            const tools = (artifact ? `<a class="vs-icon-button is-dense is-quiet" href="${esc(s, artifact)}" download="${esc(s, dlName)}" aria-label="${download}" title="${download}">${icon('download', 16)}</a>` : '')
                + (terminal ? tool(`data-stop-watch="${id}"`, 'close', esc(s, tr(s, 'jobRemove', 'Remove from the list'))) : job.kind === 'generate' ? tool(`data-stop-watch="${id}"`, 'close', esc(s, tr(s, 'stopTracking', 'Stop tracking'))) : tool(`data-cancel-job="${id}"`, 'close', esc(s, tr(s, 'cancelJob', 'Cancel'))));
            const checkedAt = s.jobStatusCheckedAt?.get(job.id) || '';
            const statusCheck = failure && job.external_status_unknown ? `<div class="vs-job-status-check"><small data-job-status-checked data-checked-at="${checkedAt}">${esc(s, jobStatusCheckedText(s, job.id))}</small><button type="button" class="vs-text-button" data-job-status-refresh="${id}">${esc(s, tr(s, 'generationStatusCheck', 'Check AuraGo status'))}</button></div>` : '';
            const statusClass = statusUnknown(job) ? 'vs-job-uncertain' : 'vs-job-' + job.status;
            const failureClass = statusUnknown(job) ? 'vs-job-uncertain-note' : 'vs-job-error';
            return `<article class="vs-job ${statusClass}" data-job="${id}"><strong>${name}</strong><span class="vs-job-tools">${tools}</span><small class="vs-job-state">${esc(s, stateOf(job))}</small>${terminal ? '' : `<div class="vs-job-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="${name}"><i style="width:${percent}%"></i></div>`}${failure ? '<small class="' + failureClass + '">' + esc(s, fill(tr(s, failure[0], failure[1]), failure[2])) + '</small>' : ''}${statusCheck}</article>`;
        }).join('') : `<p class="vs-pop-none">${esc(s, tr(s, 'noJobs', 'No tasks right now.'))}</p>`;
        host.insertAdjacentHTML('beforeend', link);
        syncQueueLink(s);
        if (focused && !active.isConnected && (document.activeElement === document.body || document.activeElement === document.documentElement)) {
            const item = Array.from(host.querySelectorAll('[data-job]')).find(node => node.dataset.job === focused);
            const usable = element => element && !element.disabled && !element.hidden && element.getClientRects().length;
            const next = Array.from((item || host).querySelectorAll('a,button')).find(usable);
            const popover = s.q('[data-jobs-popover]'), opener = s.q('[data-action="jobs"]');
            if (next) next.focus({ preventScroll: true });
            else if (!popover.hidden && usable(opener)) opener.focus({ preventScroll: true });
            else s.app.focus({ preventScroll: true });
        }
    }
    // The way from the tasks to the exports: hidden where it leads nowhere.
    function syncQueueLink(s) {
        const link = s.q('[data-queue-open]'), gate = s.q('.vs-export-button');
        if (link) link.hidden = s.workspace === 'export' || !gate || gate.disabled;
    }

    // ---- The queue of the export workspace --------------------------------------------------------------------------------
    const QUEUE = [['running', 'queueRunning', 'Running'], ['open', 'queueOpen', 'Not finished'], ['done', 'queueDone', 'Finished']];
    const queueGroup = job => (!TERMINAL.includes(job.status) ? 'running' : job.status === 'succeeded' ? 'done' : 'open');
    const shareOf = job => clamp(Number(job.progress || 0), 0, 1);
    function queueMarkup(s, label) {
        return `<div class="vs-panel-head"><h2>${label('exportQueue', 'Exports')}</h2></div>
<div class="vs-queue-list" data-queue-list>${QUEUE.map(([id, key, fallback]) => `<section data-queue-group="${id}" aria-label="${label(key, fallback)}" hidden><h3 class="vs-group-title">${label(key, fallback)}</h3><div></div></section>`).join('')}<p class="vs-queue-none" data-queue-none>${label('queueNone', 'Finished videos appear here.')}</p></div>`;
    }
    // "today 11:20", "yesterday 18:05", before that the day.
    function finishedAt(value) {
        const date = new Date(value), locale = P.uiLocale(), midnight = new Date();
        if (!value || Number.isNaN(date.getTime())) return '';
        const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - midnight.setHours(0, 0, 0, 0)) / 86400000);
        try {
            if (days > -2) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(Math.min(0, days), 'day') + '\xa0' + date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\xa0');
            return date.toLocaleDateString(locale, Object.assign({ day: 'numeric', month: 'short' }, days < -300 ? { year: 'numeric' } : {}));
        } catch (_) { return date.toLocaleDateString(); }
    }
    // What is known about an export: the server says it at the end, before that this browser remembers what it was started with.
    function queueFacts(s, job) {
        const result = job.result || {}, info = exportInfo(s, job.id) || {}, sound = !!(result.audio_only || info.audio_only), width = result.width || info.width, height = result.height || info.height;
        const quality = { draft: ['exportQualityDraft', 'Draft (fast)'], standard: ['exportQualityStandard', 'Standard (balanced)'], high: ['exportQualityHigh', 'High'], master: ['exportQualityMaster', 'Master (visually lossless)'] }[result.quality || info.quality];
        return {
            sound, file: exportName(s, job), tall: !sound && height > width,
            size: sound ? tr(s, 'exportSound', 'Sound only') : width && height ? width + ' × ' + height : '',
            // The names of the qualities explain themselves in brackets; here is no room for that.
            quality: quality && !sound ? tr(s, quality[0], quality[1]).replace(/\s*[(（].*$/, '') : '',
            length: result.duration_frames ? clockSeconds(Math.round(window.VideoStudioTime.framesToSeconds(result.duration_frames, s.project))) : '',
            url: job.status === 'succeeded' && job.artifact ? safeSameOrigin(job.artifact.download_url) : ''
        };
    }
    function queueRow(s, job, group) {
        const facts = queueFacts(s, job), id = esc(s, job.id), file = esc(s, facts.file), name = esc(s, facts.file.replace(/\.(mp4|m4a)$/, '')), list = (...parts) => parts.filter(Boolean).map(part => esc(s, part)).join(', ');
        const tool = (attrs, glyph, size, text) => `<button type="button" class="vs-icon-button is-dense is-quiet" ${attrs} aria-label="${file}: ${esc(s, text)}" data-tip="${esc(s, text)}">${icon(glyph, size)}</button>`;
        const lines = [], tools = [];
        if (group === 'running') {
            lines.push(`<small>${list(facts.size, facts.quality) || esc(s, tr(s, 'job_' + job.status, job.status))}</small>`, `<div class="vs-queue-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${file}"><i></i></div>`, '<small data-queue-progress>&nbsp;</small>');
            tools.push(tool(`data-cancel-job="${id}"`, 'close', 16, tr(s, 'exportCancel', 'Cancel the export')));
        } else if (group === 'done') {
            lines.push(`<small>${list(facts.size, facts.length)}</small>`, `<small>${list(facts.url ? P.formatBytes(job.artifact.size, P.uiLocale()) : tr(s, 'job_succeeded', 'Completed'), finishedAt(job.finished_at))}</small>`);
            if (facts.url) tools.push(`<a class="vs-icon-button is-dense is-quiet" href="${esc(s, facts.url)}" download="${file}" data-queue-get aria-label="${file}: ${esc(s, tr(s, 'download', 'Download'))}" data-tip="${esc(s, tr(s, 'download', 'Download'))}">${icon('download', 18)}</a>`);
            if (facts.url && window.AuraDesktopEmail && window.AuraDesktopEmail.open) tools.push(tool(`data-queue-mail="${id}"`, 'mail', 18, mailText(s)));
        } else {
            const failure = job.status === 'failed' ? jobFailure(job) : null, info = exportInfo(s, job.id);
            if (facts.size) lines.push(`<small>${list(facts.size, facts.quality)}</small>`);
            if (job.external_status_unknown) lines.push(`<small>${esc(s, tr(s, 'generationStatusUnknownLabel', 'Provider status unknown'))}</small>`);
            lines.push(failure ? `<small class="vs-queue-reason">${esc(s, fill(tr(s, failure[0], failure[1]), failure[2]))}</small>` : job.external_status_unknown ? '' : `<small>${esc(s, tr(s, 'job_' + job.status, job.status))}</small>`);
            if (info && info.options) tools.push(tool(`data-queue-again="${id}"`, 'reset', 18, tr(s, 'exportAgain', 'Start again')));
            tools.push(tool(`data-stop-watch="${id}"`, 'close', 16, tr(s, 'jobRemove', 'Remove from the list')));
        }
        const play = facts.url ? `<button type="button" data-queue-play="${id}" aria-label="${file}: ${esc(s, tr(s, 'play', 'Play'))}" data-tip="${esc(s, tr(s, 'play', 'Play'))}">${icon('play', 18)}</button>` : '';
        return `<article class="vs-queue-item is-${group}" data-queue-job="${id}"><span class="vs-queue-pic${facts.sound ? ' is-sound' : ''}" data-queue-face="${id}">${icon(facts.sound ? 'wave' : 'video', 18)}${facts.sound ? '<canvas class="vs-export-wave"></canvas>' : ''}${play}</span><div class="vs-queue-words"><strong>${name}</strong>${lines.join('')}</div><span class="vs-queue-tools">${tools.join('')}</span></article>`;
    }
    const mailText = s => { const text = s.ctx.t ? s.ctx.t('desktop.email_export') : ''; return text && text !== 'desktop.email_export' ? text : 'Email …'; };
    // "64 %, about 40 s left": from the speed since this window first saw the export, once that says something.
    function progressText(s, job) {
        const share = shareOf(job), percent = Math.floor(share * 100), now = performance.now(), speeds = s.exportSpeeds || (s.exportSpeeds = new Map());
        if (job.status === 'queued') return tr(s, 'job_queued', 'Queued');
        const first = speeds.get(job.id);
        if (!first || share < first.share) { speeds.set(job.id, { at: now, share }); return percent + ' %'; }
        const gone = (now - first.at) / 1000, done = share - first.share;
        if (gone < 3 || done < .02 || share >= 1) return percent + ' %';
        const left = (1 - share) * gone / done, step = left > 20 ? 5 : 1;
        return fill(tr(s, 'exportRemaining', '{{percent}} %, about {{time}} left'), { percent, time: left >= 90 ? Math.round(left / 60) + ' min' : Math.max(1, Math.round(left / step) * step) + ' s' });
    }
    // Rows are kept as they are until their words change, so a poll never takes the focus from a button or closes a tooltip.
    function renderQueue(s) {
        const host = s.q('[data-queue-list]');
        if (!host || !s.project) return;
        const jobs = visibleJobs(s).filter(job => job.kind === 'render' && (job.status !== 'cancelled' || s.exportsSeen && s.exportsSeen.has(job.id))), rows = new Map(Array.from(host.querySelectorAll('[data-queue-job]'), row => [row.dataset.queueJob, row]));
        const active = document.activeElement, focused = host.contains(active) ? active.closest('[data-queue-job]') : null, focusedAt = focused ? Array.from(rows.values()).indexOf(focused) : -1;
        rows.forEach((row, id) => { if (!jobs.some(job => job.id === id)) { row.remove(); rows.delete(id); } });
        QUEUE.forEach(([group]) => {
            const section = host.querySelector(`[data-queue-group="${group}"]`), body = section.lastElementChild, listed = jobs.filter(job => queueGroup(job) === group);
            // The one that is being made stands first, then those that wait, in their order.
            if (group === 'running') listed.sort((a, b) => (a.status === 'queued') - (b.status === 'queued') || String(a.created_at || '').localeCompare(String(b.created_at || '')));
            if (group === 'done') listed.sort((a, b) => String(b.finished_at || '').localeCompare(String(a.finished_at || '')));
            listed.forEach((job, index) => {
                const html = queueRow(s, job, group);
                let row = rows.get(job.id);
                if (!row || row._vsHtml !== html) {
                    const box = document.createElement('div');
                    box.innerHTML = html;
                    const next = box.firstElementChild;
                    next._vsHtml = html;
                    if (row) row.remove();
                    row = next;
                    rows.set(job.id, row);
                }
                if (body.children[index] !== row) body.insertBefore(row, body.children[index] || null);
                if (group !== 'running') return;
                const share = shareOf(job) * 100, bar = row.querySelector('.vs-queue-bar'), text = progressText(s, job), words = row.querySelector('[data-queue-progress]');
                bar.setAttribute('aria-valuenow', String(Math.floor(share)));
                bar.firstElementChild.style.width = share.toFixed(1) + '%';
                if (words.textContent !== text) words.textContent = text;
            });
            section.hidden = !listed.length;
        });
        host.querySelector('[data-queue-none]').hidden = !!jobs.length;
        // The row the focus was in is gone or was drawn anew: its first button, else the next row, else the app.
        if (focused && !focused.isConnected) {
            const row = rows.get(focused.dataset.queueJob) || Array.from(host.querySelectorAll('[data-queue-job]'))[Math.min(focusedAt, rows.size - 1)], next = row && row.querySelector('.vs-queue-tools :is(a, button), button');
            (next || s.app).focus({ preventScroll: true });
        }
        if (P.drawQueueFaces) P.drawQueueFaces(s);
    }
    const jobById = (s, id) => s.jobs.find(job => job.id === id);
    // A finished export plays in the studio itself.
    function playExport(s, id) {
        const job = jobById(s, id), facts = job && queueFacts(s, job);
        if (!facts || !facts.url) return;
        if (s.preview && s.preview.isPlaying()) s.preview.pause();
        const kind = facts.sound ? 'audio' : 'video', title = `vs-player-title-${esc(s, s.id)}`;
        const host = openModal(s, `<section class="vs-modal vs-player-modal${facts.tall ? ' is-tall' : ''}" role="dialog" aria-modal="true" aria-labelledby="${title}"><header><h2 id="${title}">${esc(s, facts.file)}</h2>${closeMarkup(s)}</header><div class="vs-modal-body"><${kind} src="${esc(s, facts.url)}" controls autoplay playsinline></${kind}></div></section>`);
        host.querySelector(kind).focus({ preventScroll: true });
    }
    function mailExport(s, id) {
        const job = jobById(s, id), facts = job && queueFacts(s, job), helper = window.AuraDesktopEmail, epoch = s.projectEpoch;
        if (!facts || !facts.url || !helper || !helper.open) return;
        return helper.open(s.id, { formats: [{ id, label: facts.file }], subject: s.project.name, signal: s.abort.signal, isCurrent: () => !s.disposed && epoch === s.projectEpoch, createFiles: (_, signal) => helper.files([{ url: facts.url, name: facts.file }], signal) });
    }
    // The same settings once more; the row it replaces leaves the list when the new export is there.
    async function repeatExport(s, id) {
        const info = exportInfo(s, id);
        if (!info || !info.options || P.refuse(s) || !P.startExport || s.exportRepeats) return;
        s.exportRepeats = true;
        try { if (await P.startExport(s, info.options)) { s.jobLocalStops.add(id); renderJobs(s); } } finally { s.exportRepeats = false; }
    }
    function openQueueMenu(s, event) {
        const row = event.target.closest('[data-queue-job]'), job = row && jobById(s, row.dataset.queueJob);
        if (!job || !P.openMenu) return;
        const facts = queueFacts(s, job), id = job.id, items = [], press = selector => { const button = row.querySelector(selector); return button ? () => button.click() : null; };
        const add = (label, glyph, run) => { if (run) items.push({ label, icon: glyph, run }); };
        if (facts.url) add(tr(s, 'play', 'Play'), 'play', () => playExport(s, id));
        if (facts.url) add(tr(s, 'download', 'Download'), 'download', press('[data-queue-get]'));
        add(mailText(s), 'mail', press('[data-queue-mail]'));
        add(tr(s, 'exportAgain', 'Start again'), 'reset', press('[data-queue-again]'));
        if (TERMINAL.includes(job.status)) add(tr(s, 'jobRemove', 'Remove from the list'), 'close', () => { s.jobLocalStops.add(id); renderJobs(s); });
        else add(tr(s, 'exportCancel', 'Cancel the export'), 'close', () => cancelJob(s, id));
        event.preventDefault();
        P.openMenu(s, event.clientX, event.clientY, items, facts.file, () => (row.isConnected ? row.querySelector('.vs-queue-tools :is(a, button)') : null));
    }
    function mountQueue(s) { const host = s.q('[data-queue]'); if (host) host.addEventListener('contextmenu', event => openQueueMenu(s, event), { signal: s.abort.signal }); }
    function onQueueClick(s, event) {
        const button = event.target.closest('[data-queue-open], [data-queue-play], [data-queue-mail], [data-queue-again]');
        if (!button || button.disabled) return false;
        const { queuePlay, queueMail, queueAgain } = button.dataset;
        if (queuePlay) playExport(s, queuePlay);
        else if (queueMail) mailExport(s, queueMail);
        else if (queueAgain) repeatExport(s, queueAgain);
        else P.openExport(s);
        return true;
    }
    // A cancelled export stays in the queue of the window that saw it run, for "Start again". Older ones are only in the list of
    // tasks: what was given up on purpose does not stand above the finished files for ever.
    function drawQueue(s) {
        const seen = s.exportsSeen || (s.exportsSeen = new Set());
        s.jobs.forEach(job => { if (job.kind === 'render' && !TERMINAL.includes(job.status)) seen.add(job.id); });
        if (s.workspace === 'export') P.whenFree(s, 'queue', () => renderQueue(s));
    }
    P.regions = P.regions || {};
    P.regions.queue = { ws: 'export', markup: queueMarkup, mount: mountQueue, render: renderQueue };
    (P.onJobs = P.onJobs || []).push(drawQueue);
    (P.onClick = P.onClick || []).push(onQueueClick);
    (P.onWorkspace = P.onWorkspace || []).push(syncQueueLink);

    function safeSameOrigin(raw) {
        try { const url = new URL(raw, location.origin); return url.origin === location.origin ? url.href : ''; } catch (_) { return ''; }
    }
    // onFailed(error) runs when the job can no longer be followed (its poll failed, or the server no longer knows it); a job
    // that ends failed or cancelled is reported by the job list instead.
    async function createJob(s, payload, expectedProjectId, expectedEpoch, onSucceeded, onFailed, onCreated) {
        const projectId = expectedProjectId || s.projectId, epoch = expectedEpoch == null ? s.projectEpoch : expectedEpoch;
        if (!projectId || projectId !== s.projectId || epoch !== s.projectEpoch) throw new Error('project_changed');
        const key = idempotencyKey();
        let response;
        try {
            response = await request(API + '/projects/' + encodeURIComponent(projectId) + '/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'If-Match': s.etag }, body: JSON.stringify(payload), signal: s.abort.signal });
        } catch (error) {
            if ((error.status === 412 || error.status === 428) && epoch === s.projectEpoch && projectId === s.projectId) { s.conflict = true; await showConflict(s); }
            throw error;
        }
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return null;
        const job = response.body.job || response.body;
        if (!s.jobs.some(item => item.id === job.id)) s.jobs.unshift(job);
        if (onCreated) onCreated(job);
        renderJobs(s);
        pollJob(s, job.id, projectId, epoch, onSucceeded).catch(error => { if (onFailed && !s.disposed && epoch === s.projectEpoch && projectId === s.projectId) onFailed(error, job); });
        return job;
    }
    async function pollJob(s, jobId, projectId, epoch, onSucceeded) {
        projectId = projectId || s.projectId;
        epoch = epoch == null ? s.projectEpoch : epoch;
        while (!s.disposed) {
            if (s.jobLocalStops.has(jobId)) return null;
            const response = await request(API + '/jobs/' + encodeURIComponent(jobId), { signal: s.abort.signal });
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId || s.jobLocalStops.has(jobId)) return null;
            const job = response.body.job || response.body;
            const idx = s.jobs.findIndex(item => item.id === jobId);
            if (idx >= 0) s.jobs[idx] = job; else s.jobs.unshift(job);
            renderJobs(s);
            if (TERMINAL.includes(job.status)) {
                if (!s.finishedJobs) s.finishedJobs = new Set();
                s.finishedJobs.add(job.id);
                noteFinishedJob(s, job);
                if (job.status === 'succeeded') {
                    // Derived media applies its edit only after a refresh has loaded the project with the new asset; the
                    // hook waits in the queue until one does (see runJobHooks), and runJobHooks announces the job.
                    if (onSucceeded) queueJobHook(s, job, projectId, epoch, onSucceeded);
                    const applied = await refreshProject(s);
                    // Saves kept racing the refresh: read once more. A drag refreshes at its end, and after a conflict the
                    // next refresh that applies runs the hook.
                    if (onSucceeded && !applied && !s.pendingRefresh && !s.conflict && s.jobHooks.has(job.id)) await refreshProject(s);
                    if (onSucceeded) return job;
                }
                if (job.status === 'failed' || job.external_status_unknown && ['cancelled', 'interrupted'].includes(job.status)) { const failure = jobFailure(job); if (failure[2]) showNotice(s, '', fill(tr(s, failure[0], failure[1]), failure[2]), true); else showNotice(s, failure[0], failure[1], true); }
                else announceJob(s, job);
                return job;
            }
            await new Promise(resolve => window.setTimeout(resolve, 1200));
        }
        return null;
    }
    async function cancelJob(s, id) {
        const projectId = s.projectId, epoch = s.projectEpoch;
        try { await request(API + '/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST' }); if (epoch === s.projectEpoch && projectId === s.projectId) await loadJobs(s); }
        catch (error) {
            if (epoch !== s.projectEpoch || projectId !== s.projectId) return;
            // 409 job_finished: it ended or is already saving its result; polling announces the outcome.
            if (error.status === 409 && error.body && error.body.code === 'job_finished') { await loadJobs(s).catch(() => {}); return; }
            showNotice(s, 'cancelFailed', 'Could not cancel the task.', true);
        }
    }
    // Derived-media hooks (reverse, freeze frame) by job id. A hook runs after a refresh that applied the server project,
    // and only while the project it was started in is still open; a refresh that did not apply (deferred by a timeline
    // drag, a conflict, saves racing it) leaves it queued.
    function queueJobHook(s, job, projectId, epoch, hook) {
        if (!s.jobHooks) s.jobHooks = new Map();
        s.jobHooks.set(job.id, { job, projectId, epoch, hook, waited: false });
    }
    function libraryNotice(s, job) {
        if (job.kind === 'voiceover') showNotice(s, 'voiceover.ready', 'The voiceover is in your media library.', false);
        else if (job.kind === 'reverse') showNotice(s, 'reverseReady', 'The reversed clip is in your media library.', false);
        else showNotice(s, 'frameInLibrary', 'The captured frame is in your media library.', false);
    }
    function runJobHooks(s) {
        if (!s.jobHooks || !s.jobHooks.size) return;
        let again = false;
        for (const [id, entry] of Array.from(s.jobHooks)) {
            if (s.disposed || entry.epoch !== s.projectEpoch || entry.projectId !== s.projectId) { s.jobHooks.delete(id); continue; }
            const assetId = entry.job.result && entry.job.result.asset && entry.job.result.asset.id;
            if (assetId && !(s.project.assets || []).some(asset => asset.id === assetId)) {
                // The loaded project does not list the new asset yet: read once more, then only say where the media is.
                if (!entry.waited) { entry.waited = true; again = true; continue; }
                s.jobHooks.delete(id);
                s.notifiedJobs.add(id);
                libraryNotice(s, entry.job);
                continue;
            }
            s.jobHooks.delete(id);
            // A hook that returns false refused the edit and already explained why; the generic "ready" toast would hide that.
            if (entry.hook(entry.job) === false) s.notifiedJobs.add(id);
            else announceJob(s, entry.job);
        }
        if (again) window.setTimeout(() => { refreshProject(s).catch(() => {}); }, 0);
    }
    // A refresh never overtakes a save: it waits for a running PUT and reads again if one started meanwhile. It returns
    // true when it applied the server project and then runs the queued derived-media hooks; false when it did not (a
    // timeline drag defers it to the drag's end through pendingRefresh; a conflict; saves that kept racing it).
    async function refreshProject(s) {
        if (!s.projectId || s.disposed) return false;
        const projectId = s.projectId, epoch = s.projectEpoch;
        let response = null;
        for (let attempt = 0; attempt < 4 && !response; attempt++) {
            if (s.savePromise) await s.savePromise.catch(() => {});
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            const generation = s.saveGeneration || 0;
            const candidate = await request(API + '/projects/' + encodeURIComponent(projectId), { signal: s.abort.signal });
            if (!s.savePromise && (s.saveGeneration || 0) === generation) response = candidate;
        }
        if (!response || s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
        if (s.timelineDragging) { s.pendingRefresh = true; return false; }
        const next = hydrateProject(s, response.body.project || response.body);
        if (s.dirty) {
            const comparable = project => { const canonical = canonicalProject(project); canonical.assets = []; return JSON.stringify(canonical); };
            if (!s.savedProject || comparable(next) !== comparable(s.savedProject)) {
                s.conflict = true; await showConflict(s); return false;
            }
            const known = new Map((s.project.assets || []).map(asset => [asset.id, asset]));
            // Assets that finished probing replace their pending entry; new ones are appended.
            // The server counts frames at its saved rate; the local project may already be at a new, unsaved one.
            next.assets.forEach(asset => { const local = known.get(asset.id); if (local && !local.kind && asset.kind) Object.assign(local, keepOwnedAssetFields(local, assetAtProjectRate(asset, s.project))); });
            const additions = next.assets.filter(asset => !known.has(asset.id)).map(asset => assetAtProjectRate(asset, s.project));
            s.project.assets = (s.project.assets || []).concat(additions);
            s.savedProject.assets = next.assets.map(({ media_url, ...asset }) => asset);
        } else {
            s.project = next;
            s.savedProject = canonicalProject(next);
            if (s.selectedClipId && !T().clipFor(s.project, s.selectedClipId)) s.selectedClipId = '';
        }
        s.etag = response.etag || s.etag;
        s.desktopPath = response.body.desktop_path || s.desktopPath;
        s.revision++;
        renderUI(s);
        runJobHooks(s);
        return true;
    }
    // A dialog has a head with its name and the way out, a body that scrolls, and a foot with its buttons.
    function closeMarkup(s) { const text = esc(s, tr(s, 'close', 'Close')); return `<button type="button" class="vs-modal-close" data-modal-close aria-label="${text}" data-tip="${text}" data-keys="Esc">${icon('close', 18)}</button>`; }
    function openModal(s, markup) {
        const host = s.q('[data-modal-host]');
        closePopovers(s);
        // Closing gives the focus back to the control that opened the dialog.
        const from = document.activeElement, opener = from !== s.app && P.inside(s, from) && !host.contains(from) ? from : null;
        host.innerHTML = `<div class="vs-modal-backdrop">${markup}</div>`;
        host.querySelectorAll('[data-modal-close]').forEach(button => button.addEventListener('click', () => {
            host.replaceChildren();
            // Everything behind the dialog is inert until the shell notices that it is gone.
            if (P.syncInert) P.syncInert(s);
            if (opener && opener.isConnected) opener.focus({ preventScroll: true });
            if (!opener || document.activeElement !== opener) s.app.focus({ preventScroll: true });
        }, { once: true }));
        host.querySelector('.vs-modal textarea,.vs-modal select,.vs-modal input,.vs-modal [type="submit"]')?.focus({ preventScroll: true });
        return host;
    }
    // The renderer's length (EnabledDuration in Go): the end of the last enabled clip. Disabled clips do not count. The
    // export form and the range check (video-studio-rangerender.js) share it.
    function enabledEnd(project) {
        let end = 0;
        ((project && project.tracks) || []).forEach(track => (track.clips || []).forEach(clip => { if (!clip.disabled && clip.start >= 0 && clip.duration > 0) end = Math.max(end, clip.start + clip.duration); }));
        return end;
    }
    async function openAI(s) {
        const generation = s.status && s.status.generation;
        if (!generation || !generation.enabled || !generation.configured || generation.budget_blocked || s.readonly) return showNotice(s, 'generationUnavailable', 'Video generation is not available right now.', true);
        const projectId = s.projectId, epoch = s.projectEpoch;
        const durations = generation.durations_seconds || [];
        const supportsAspectRatio = String(generation.provider || '').toLowerCase() !== 'minimax';
        const images = s.project.assets.filter(asset => asset.kind === 'image' && !window.VideoStudioMedia.isArtwork(asset));
        const supportsStartImage = Array.isArray(generation.image_modes) && generation.image_modes.includes('first_frame');
        const text = (key, fallback) => esc(s, tr(s, key, fallback)), title = `vs-ai-title-${esc(s, s.id)}`;
        const imageField = supportsStartImage ? `<label class="vs-dialog-field"><span>${text('startImage', 'Start image (optional)')}</span><select data-ai-image><option value="">${text('none', 'None')}</option>${images.map(asset => `<option value="${esc(s, asset.id)}">${esc(s, asset.name)}</option>`).join('')}</select></label>` : '';
        const dictation = window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[data-ai-prompt]', scope: '[data-ai-form]' }) : '';
        const host = openModal(s, `<form class="vs-modal vs-ai-modal" data-ai-form role="dialog" aria-modal="true" aria-labelledby="${title}"><header><h2 id="${title}">${text('generateTitle', 'Generate a clip')}</h2>${closeMarkup(s)}</header>`
            + `<div class="vs-modal-body">${generationStatusWarning(s, 'dialog')}<div class="vs-dialog-write"><label class="vs-dialog-field"><span>${text('prompt', 'Describe the clip')}</span><textarea data-ai-prompt rows="4" maxlength="2000" required placeholder="${text('promptHint', 'A slow aerial view over a quiet coastline at dawn')}"></textarea></label><div class="vs-dialog-under"><span>${text('aiHint', 'Generated clips appear in your media library. Add them to the timeline when you are ready.')}</span>${dictation}</div></div>`
            + `<div class="vs-dialog-pair" data-ai-options><label class="vs-dialog-field"><span>${text('duration', 'Duration')}</span><select data-ai-duration>${durations.map(value => `<option value="${Number(value)}">${Number(value)} ${text('seconds', 'seconds')}</option>`).join('')}</select></label></div>${imageField}</div>`
            + `<footer><p class="vs-dialog-note">${generation.provider ? text('usingModel', 'Provider') + ': ' + esc(s, generation.provider) : ''}</p><button type="button" class="vs-button" data-modal-close>${text('cancel', 'Cancel')}</button><button type="submit" class="vs-primary">${text('generateSubmit', 'Generate')}</button></footer></form>`);
        syncGenerationStatusWarning(s);
        const ratioLabel = document.createElement('label');
        ratioLabel.className = 'vs-dialog-field';
        const ratioText = document.createElement('span'); ratioText.textContent = tr(s, 'aspectRatio', 'Aspect ratio'); ratioLabel.append(ratioText);
        const ratioSelect = document.createElement('select'); ratioSelect.dataset.aiRatio = '';
        [['16:9', 'ratioLandscape', '16:9'], ['9:16', 'ratioPortrait', '9:16'], ['1:1', 'ratioSquare', '1:1']].forEach(([value, key, fallback]) => {
            const option = document.createElement('option'); option.value = value; option.textContent = tr(s, key, fallback); ratioSelect.append(option);
        });
        ratioSelect.value = s.project.width === s.project.height ? '1:1' : s.project.width > s.project.height ? '16:9' : '9:16';
        ratioLabel.append(ratioSelect); if (supportsAspectRatio) host.querySelector('[data-ai-options]').append(ratioLabel);
        host.querySelector('[data-ai-form]').addEventListener('submit', async event => {
            event.preventDefault();
            const prompt = host.querySelector('[data-ai-prompt]').value.trim();
            const duration = Number(host.querySelector('[data-ai-duration]').value);
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) { host.replaceChildren(); return; }
            const firstFrame = host.querySelector('[data-ai-image]')?.value || '';
            const payload = { kind: 'generate', prompt, duration_seconds: duration }; if (supportsAspectRatio) payload.aspect_ratio = ratioSelect.value;
            if (firstFrame) payload.first_frame_asset_id = firstFrame;
            host.replaceChildren();
            try { await createJob(s, payload, projectId, epoch); if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'generationStarted', 'Generation started. Results will appear in your media library.', false); }
            catch (error) { if (epoch === s.projectEpoch && projectId === s.projectId) { const failure = jobFailure({ status: 'failed', error: error.body && error.body.code }); showNotice(s, failure[0] === 'jobFailed' ? 'generationFailed' : failure[0], failure[0] === 'jobFailed' ? 'Could not start generation.' : failure[1], true); } }
        });
    }

    // Voiceover (Vertonung). GET .../voices is cached per window for a minute; the dialog and the plan board share it.
    const VOICEOVER_MAX = 5000;
    const VOICEOVER_WPS = 2.3;
    function loadVoices(s, force) {
        const now = Date.now();
        if (!force && s.voiceList && now - s.voiceList.at < 60000) return s.voiceList.promise;
        const promise = request(API + '/voices', { signal: s.abort.signal }).then(response => {
            const body = response.body || {};
            const voices = Array.isArray(body.voices) ? body.voices.filter(voice => voice && voice.id).map(voice => ({ id: String(voice.id), name: String(voice.name || voice.id), language: String(voice.language || '') })) : [];
            return { provider: String(body.provider || ''), ready: !!body.ready, configured_voice: String(body.configured_voice || ''), selectable: !!body.selectable, voices };
        });
        s.voiceList = { at: now, promise };
        promise.catch(() => { if (s.voiceList && s.voiceList.promise === promise) s.voiceList = null; });
        return promise;
    }
    function openVoiceover(s) {
        const info = s.status && s.status.voiceover;
        if (!info || !info.available || s.readonly || !s.projectId || !s.project) return showNotice(s, 'voiceover.unavailable', 'Voiceover needs a ready text-to-speech voice.', true);
        const projectId = s.projectId, epoch = s.projectEpoch, title = esc(s, 'vs-voiceover-title-' + s.id);
        const text = (key, fallback) => esc(s, tr(s, key, fallback));
        const host = openModal(s, `<form class="vs-modal vs-voiceover-modal" data-voiceover-form role="dialog" aria-modal="true" aria-labelledby="${title}"><header><h2 id="${title}">${text('voiceover.title', 'Create a voiceover')}</h2>${closeMarkup(s)}</header>`
            + `<div class="vs-modal-body"><p class="vs-dialog-text">${text('voiceover.intro', 'The active text-to-speech voice reads your text. The result is one audio file in the media library.')}</p>`
            + `<div class="vs-dialog-write"><label class="vs-dialog-field"><span>${text('voiceover.text', 'Text')}</span><textarea data-voiceover-text rows="7" maxlength="${VOICEOVER_MAX}" required placeholder="${text('voiceover.textHint', 'What should be read aloud? A blank line makes a longer pause.')}"></textarea></label>`
            + `<div class="vs-dialog-under vs-voiceover-meta"><span data-voiceover-count></span><span data-voiceover-estimate></span></div></div>`
            + `<label class="vs-dialog-field" data-voiceover-voice-field hidden><span>${text('voiceover.voice', 'Voice')}</span><select data-voiceover-voice></select></label>`
            + `<p class="vs-dialog-text" data-voiceover-note hidden></p>`
            + `<label class="vs-check"><input type="checkbox" data-voiceover-place checked><span>${text('voiceover.place', 'Place at the playhead')}</span></label></div>`
            + `<footer><p class="vs-dialog-note" data-voiceover-provider><span>${text('voiceover.loadingVoices', 'Loading voices…')}</span></p><button type="button" class="vs-button" data-modal-close>${text('cancel', 'Cancel')}</button><button type="submit" class="vs-primary" data-voiceover-submit>${text('voiceover.submit', 'Create voiceover')}</button></footer></form>`);
        const form = host.querySelector('[data-voiceover-form]');
        const field = form.querySelector('[data-voiceover-text]'), select = form.querySelector('[data-voiceover-voice]');
        const providerLine = (provider, voice) => { form.querySelector('[data-voiceover-provider] span').textContent = fill(tr(s, 'voiceover.provider', 'Voice: {{provider}} · {{voice}}'), { provider: provider || '–', voice: voice || '–' }); };
        const meta = () => {
            const value = field.value, words = value.trim() ? value.trim().split(/\s+/).length : 0;
            form.querySelector('[data-voiceover-count]').textContent = fill(tr(s, 'voiceover.count', '{{used}} / {{max}} characters'), { used: String(value.length), max: String(VOICEOVER_MAX) });
            form.querySelector('[data-voiceover-estimate]').textContent = words ? fill(tr(s, 'voiceover.estimate', 'About {{duration}}'), { duration: clockSeconds(Math.max(1, Math.round(words / VOICEOVER_WPS))) }) : '';
        };
        field.addEventListener('input', meta);
        meta();
        loadVoices(s).then(list => {
            if (!form.isConnected) return;
            providerLine(list.provider || info.provider, list.configured_voice);
            if (list.selectable) {
                select.innerHTML = `<option value="">${esc(s, fill(tr(s, 'voiceover.voiceDefault', 'Configured voice ({{voice}})'), { voice: list.configured_voice || list.provider }))}</option>` + list.voices.map(voice => `<option value="${esc(s, voice.id)}">${esc(s, voice.language ? voice.name + ' (' + voice.language + ')' : voice.name)}</option>`).join('');
                form.querySelector('[data-voiceover-voice-field]').hidden = false;
            }
            if (!list.ready) {
                const note = form.querySelector('[data-voiceover-note]');
                note.textContent = tr(s, 'voiceover.notReady', 'The voice is not ready. Check the text-to-speech settings.');
                note.hidden = false;
                form.querySelector('[data-voiceover-submit]').disabled = true;
            }
        }).catch(() => { if (form.isConnected) providerLine(info.provider, ''); });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const value = field.value.trim();
            if (!value) return;
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) { host.replaceChildren(); return; }
            const voice = form.querySelector('[data-voiceover-voice-field]').hidden ? '' : select.value;
            // The playhead when the job starts: the result lands there even after the playhead moved on.
            const frame = s.frame, place = form.querySelector('[data-voiceover-place]').checked;
            host.replaceChildren();
            s.app.focus({ preventScroll: true });
            try {
                await createJob(s, { kind: 'voiceover', text: value, voice }, projectId, epoch, place ? job => placeVoiceover(s, job, frame) : undefined);
                if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'voiceover.started', 'Voiceover started. You can keep editing while it runs.', false);
            } catch (error) {
                if (epoch !== s.projectEpoch || projectId !== s.projectId) return;
                const failure = jobFailure({ status: 'failed', error: error.body && error.body.code });
                if (failure[0] === 'jobFailed') showNotice(s, 'voiceover.startFailed', 'Could not start the voiceover.', true); else showNotice(s, failure[0], failure[1], true);
            }
        });
    }
    // The job hook (runJobHooks): it runs after a refresh that loaded the asset, and only in the project and epoch the job
    // started in. A refused placement already explained itself (addAssetToTrack's notices), so the generic toast stays off.
    function placeVoiceover(s, job, frame) {
        const assetId = job.result && job.result.asset && job.result.asset.id;
        if (!assetId) return true;
        // addAssetToTrack refuses silently while read-only or during a timeline drag: the asset is in the library all the same.
        if (s.readonly || s.timelineDragging || !s.project) { showNotice(s, 'voiceover.ready', 'The voiceover is in your media library.', false); return false; }
        if (!P.addAssetToTrack(s, assetId, '', frame)) return false;
        showNotice(s, 'voiceover.placed', 'The voiceover is in your media library and on the timeline at the playhead.', false);
        return false;
    }

    // Preview proxies (2a). A video that finishes importing gets the server's preview job (at most 960x540, at the source
    // frame rate). The one job worker also runs exports and range renders, so the editor keeps at most one preview job of
    // the project queued or running, and waits while the job list shows another one (another tab). The store belongs to
    // the open project; a new project epoch starts an empty one. Proxy jobs never toast: a failed proxy only means the
    // original plays.
    function proxyStore(s) {
        if (!s.proxies || s.proxies.projectId !== s.projectId || s.proxies.epoch !== s.projectEpoch) s.proxies = { projectId: s.projectId, epoch: s.projectEpoch, items: new Map(), queue: [] };
        return s.proxies;
    }
    // '' (never requested), 'queued' (waiting here or on the server), 'running', 'ready' or 'failed'.
    function proxyState(s, assetId) {
        const store = proxyStore(s), item = store.items.get(assetId);
        if (item) return item.state;
        return store.queue.includes(assetId) ? 'queued' : '';
    }
    // A pending import has no kind yet and a derived clip may not be in the loaded project yet; the server checks those.
    function proxyCandidate(s, assetId) {
        const asset = (s.project && s.project.assets || []).find(item => item.id === assetId);
        return !asset || !asset.kind || asset.kind === 'video';
    }
    function queueProxy(s, assetId) {
        if (!assetId || s.readonly || s.disposed || !s.projectId || !proxyCandidate(s, assetId)) return false;
        const store = proxyStore(s), state = proxyState(s, assetId);
        if (state === 'queued' || state === 'running' || state === 'ready') return false;
        store.items.delete(assetId);
        store.queue.push(assetId);
        renderAssets(s);
        pumpProxies(s);
        return true;
    }
    async function pumpProxies(s) {
        const store = proxyStore(s);
        if (s.disposed || s.readonly || !store.queue.length) return;
        const inFlight = Array.from(store.items.values()).some(item => item.state === 'queued' || item.state === 'running');
        if (inFlight || s.jobs.some(job => job.kind === 'preview' && !TERMINAL.includes(job.status))) return;
        const assetId = store.queue.shift();
        if (!proxyCandidate(s, assetId)) { pumpProxies(s); return; }
        const projectId = s.projectId, epoch = s.projectEpoch;
        store.items.set(assetId, { jobId: '', state: 'queued', url: '' });
        let job = null;
        try {
            const response = await request(API + '/projects/' + encodeURIComponent(projectId) + '/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey() }, body: JSON.stringify({ kind: 'preview', asset_id: assetId }), signal: s.abort.signal });
            job = response.body.job || response.body;
        } catch (_) { job = null; }
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
        if (!job || !job.id) { store.items.set(assetId, { jobId: '', state: 'failed', url: '' }); renderAssets(s); pumpProxies(s); return; }
        store.items.set(assetId, { jobId: job.id, state: job.status === 'running' ? 'running' : 'queued', url: '' });
        if (!s.jobs.some(item => item.id === job.id)) s.jobs.unshift(job);
        renderAssets(s);
        pollProxy(s, job.id, assetId, projectId, epoch).catch(() => {});
    }
    function proxyItemOf(job) {
        const url = job.status === 'succeeded' && job.artifact ? safeSameOrigin(job.artifact.download_url) : '';
        if (url) return { jobId: job.id, state: 'ready', url };
        if (job.status === 'running') return { jobId: job.id, state: 'running', url: '' };
        return { jobId: job.id, state: TERMINAL.includes(job.status) ? 'failed' : 'queued', url: '' };
    }
    // Watches one proxy job without toasts. An unreadable status ends the watch as failed (the original plays); the job
    // list keeps the job's last known state, so the pump still waits for it.
    async function pollProxy(s, jobId, assetId, projectId, epoch) {
        const current = () => !s.disposed && epoch === s.projectEpoch && projectId === s.projectId;
        while (current()) {
            await new Promise(resolve => window.setTimeout(resolve, PROXY_POLL_MS));
            if (!current()) return null;
            let job = null;
            try { const response = await request(API + '/jobs/' + encodeURIComponent(jobId), { signal: s.abort.signal }); job = response.body.job || response.body; } catch (_) { job = null; }
            if (!current()) return null;
            const store = proxyStore(s), before = store.items.get(assetId);
            if (!before || before.jobId !== jobId) return null;
            const known = !!job && job.id === jobId;
            const next = known ? proxyItemOf(job) : { jobId, state: 'failed', url: '' };
            if (known) { const index = s.jobs.findIndex(item => item.id === jobId); if (index >= 0) s.jobs[index] = job; else s.jobs.unshift(job); }
            if (next.state !== before.state || next.url !== before.url) {
                store.items.set(assetId, next);
                renderAssets(s);
                if (next.state === 'ready') repaintPaused(s);
            }
            if (next.state === 'ready' || next.state === 'failed') {
                if (known && TERMINAL.includes(job.status)) { if (!s.finishedJobs) s.finishedJobs = new Set(); s.finishedJobs.add(jobId); }
                pumpProxies(s);
                return job;
            }
        }
        return null;
    }
    // Proxies finished in an earlier session or another tab: the newest succeeded preview job of an asset whose file is
    // still published (a replaced or trimmed one has no artifact or has left the list). A local queued, running or failed
    // state stays as it is; a ready proxy whose file is gone is dropped, so the original plays again.
    function adoptProxyJobs(s) {
        const store = proxyStore(s), listed = new Map(s.jobs.map(job => [job.id, job])), newest = new Map();
        s.jobs.forEach(job => {
            const assetId = job.result && job.result.asset_id, url = job.artifact ? safeSameOrigin(job.artifact.download_url) : '';
            if (job.kind === 'preview' && job.status === 'succeeded' && assetId && url && !newest.has(assetId)) newest.set(assetId, { jobId: job.id, state: 'ready', url });
        });
        let changed = false;
        store.items.forEach((item, assetId) => {
            if (item.state !== 'ready') return;
            const job = listed.get(item.jobId);
            if (!job || job.status === 'succeeded' && !(job.artifact && safeSameOrigin(job.artifact.download_url))) { store.items.delete(assetId); changed = true; }
        });
        newest.forEach((entry, assetId) => {
            const item = store.items.get(assetId);
            if (!item || item.state === 'ready' && item.jobId !== entry.jobId) { store.items.set(assetId, entry); changed = true; }
        });
        if (changed) { renderAssets(s); repaintPaused(s); }
    }
    // A video that finished importing queues its proxy. Called for jobs this tab watched finish (pollJob, loadJobs).
    function noteFinishedJob(s, job) {
        const asset = job && job.status === 'succeeded' && PROXY_SOURCES.includes(job.kind) && job.result && job.result.asset;
        if (!asset || asset.kind !== 'video' || !asset.id) return false;
        return queueProxy(s, asset.id);
    }
    // The URL the stage plays: the proxy at Auto, Half and Quarter quality once it is ready, the original otherwise
    // (Full quality, images, audio, and proxies that are missing, queued, running or failed).
    function previewMediaURL(s, asset) {
        if (!asset) return '';
        const original = asset.media_url || '';
        if (asset.kind !== 'video' || (s.previewQuality || 'auto') === 'full') return original;
        const item = proxyStore(s).items.get(asset.id);
        return item && item.state === 'ready' && item.url ? item.url : original;
    }
    // A paused stage repaints so it picks up the proxy (or the original again); a playing one picks it up on its next frame.
    function repaintPaused(s) { if (s.preview && s.project && !s.preview.isPlaying()) s.preview.seek(s.frame); }

    Object.assign(P, { installEmailExports, loadJobs, fill, jobFailure, exportName, exportInfo, keepExport, announceJob, visibleJobs, renderJobsButton, renderJobs, safeSameOrigin, createJob, pollJob, cancelJob, refreshJobStatus, refreshProject, openModal, enabledEnd, generationStatusWarning, syncGenerationStatusWarning, openAI, loadVoices, openVoiceover, queueProxy, pumpProxies, proxyState, previewMediaURL, noteFinishedJob });
})();

(function () {
    'use strict';

    // Background jobs, project refresh, export and AI generation dialogs.
    const P = window.VideoStudioParts;
    const { API, TERMINAL } = P;
    const I = (...args) => P.I(...args);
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
    const mutate = (...args) => P.mutate(...args);
    const projectDuration = (...args) => P.projectDuration(...args);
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
        const projectId = s.projectId, epoch = s.projectEpoch;
        const response = await request(API + '/jobs?project_id=' + encodeURIComponent(projectId), { signal: s.abort.signal });
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
        const previous = new Map(s.jobs.map(job => [job.id, job.status]));
        s.jobs = Array.isArray(response.body.jobs) ? response.body.jobs : [];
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
    const clockSeconds = value => window.VideoStudioTime.clockSeconds(value);
    function jobFailure(job) {
        if (job.external_status_unknown && ['failed', 'cancelled', 'interrupted'].includes(job.status)) return ['generationStatusUnknown', 'The provider status is unclear; it may still be processing. Check its status before making another paid request.'];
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
    // The download name: the project name, " (in-out)" for a range export, then ".mp4" (or ".m4a" for audio-only).
    function exportName(s, job) {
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
        if (job.kind === 'render' && job.status === 'succeeded' && artifact) showNotice(s, 'exportReady', 'Your video is ready.', false, { href: artifact, download: exportName(s, job), label: tr(s, 'download', 'Download') });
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
        window.AuraDesktopEmail?.attach(s.id, '.vs-tb-actions', () => {
            const jobs=visibleJobs(s).filter(job=>job.status==='succeeded'&&job.artifact?.download_url&&safeSameOrigin(job.artifact.download_url));
            return {key:s.projectEpoch,signal:s.abort.signal,disabled:s.disposed||!jobs.length,subject:s.project?.name,
                formats:jobs.map(job=>({id:job.id,label:job.kind==='render'?exportName(s,job):String(job.artifact.download_url).split('/').pop()})),
                createFiles:(id,signal)=>{const job=jobs.find(item=>item.id===id);return window.AuraDesktopEmail.files([{url:job.artifact.download_url,name:job.kind==='render'?exportName(s,job):String(job.artifact.download_url).split('/').pop().split('?')[0]}],signal);}};
        });
    }
    function renderJobsButton(s) {
        const button = s.q('[data-action="jobs"]');
        if (!button) return;
        const jobs = visibleJobs(s);
        const active = jobs.filter(job => !TERMINAL.includes(job.status));
        const failed = jobs.filter(job => job.status === 'failed');
        button.hidden = !jobs.length && s.q('[data-jobs-popover]').hidden;
        button.classList.toggle('is-busy', !!active.length);
        button.classList.toggle('has-failure', !active.length && !!failed.length);
        const render = active.find(job => job.kind === 'render');
        s.q('[data-jobs-icon]').innerHTML = icon(active.length ? 'spinner' : failed.length ? 'alert' : 'check', 16, 'vs-icon' + (active.length ? ' vs-spin' : ''));
        s.q('[data-jobs-label]').textContent = render ? tr(s, 'exportingPercent', 'Exporting {{percent}} %').replace('{{percent}}', String(Math.round(clamp(Number(render.progress || 0), 0, 1) * 100))) : active.length ? trCount(s, 'jobsRunning', active.length, '1 running', '{{count}} running') : tr(s, 'jobsDone', 'Tasks');
    }
    function renderJobs(s) {
        const host = s.q('[data-jobs]');
        if (!host) return;
        const visible = visibleJobs(s);
        host.innerHTML = visible.length ? visible.map(job => {
            const percent = Math.round(clamp(Number(job.progress || 0), 0, 1) * 100);
            const terminal = TERMINAL.includes(job.status);
            const failure = job.status === 'failed' || (job.external_status_unknown && ['cancelled', 'interrupted'].includes(job.status)) ? jobFailure(job) : null;
            const artifact = job.artifact && safeSameOrigin(job.artifact.download_url);
            const kindIcon = job.kind === 'render' ? 'export' : job.kind === 'generate' ? 'sparkle' : job.kind === 'voiceover' ? 'audio' : job.kind === 'frame_export' ? 'image' : 'film';
            const dlName = job.kind === 'render' ? exportName(s, job) : (job.kind === 'still' || job.kind === 'frame_export') ? exportFrameName(s, job) : '';
            return `<article class="vs-job vs-job-${esc(s, job.status)}"><div class="vs-job-heading">${icon(kindIcon, 15)}<strong>${esc(s, tr(s, 'job_' + job.kind, job.kind))}</strong><span class="vs-job-state">${esc(s, tr(s, 'job_' + job.status, job.status))}</span></div>${terminal ? '' : `<progress max="100" value="${percent}" aria-label="${esc(s, tr(s, 'job_' + job.kind, job.kind))}"></progress>`}<div class="vs-job-footer"><small>${terminal ? '' : percent + ' %'}</small><span>${artifact ? `<a href="${esc(s, artifact)}" download="${esc(s, dlName)}">${icon('download', 14)} ${esc(s, tr(s, 'download', 'Download'))}</a>` : ''}${!terminal && job.kind !== 'generate' ? `<button type="button" data-cancel-job="${esc(s, job.id)}">${esc(s, tr(s, 'cancelJob', 'Cancel'))}</button>` : ''}${!terminal && job.kind === 'generate' ? `<button type="button" data-stop-watch="${esc(s, job.id)}">${esc(s, tr(s, 'stopTracking', 'Stop tracking'))}</button>` : ''}</span></div>${failure ? '<small class="vs-job-error">' + esc(s, fill(tr(s, failure[0], failure[1]), failure[2])) + '</small>' : ''}</article>`;
        }).join('') : `<p class="vs-hint">${esc(s, tr(s, 'noJobs', 'No tasks right now.'))}</p>`;
        renderJobsButton(s);
        if (window.VideoStudioPlan && window.VideoStudioPlan.jobsChanged) window.VideoStudioPlan.jobsChanged(s);
    }
    function safeSameOrigin(raw) {
        try { const url = new URL(raw, location.origin); return url.origin === location.origin ? url.href : ''; } catch (_) { return ''; }
    }
    // onFailed(error) runs when the job can no longer be followed (its poll failed, or the server no longer knows it); a job
    // that ends failed or cancelled is reported by the job list instead.
    async function createJob(s, payload, expectedProjectId, expectedEpoch, onSucceeded, onFailed) {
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
    function openModal(s, markup) {
        const host = s.q('[data-modal-host]');
        closePopovers(s);
        host.innerHTML = `<div class="vs-modal-backdrop">${markup}</div>`;
        host.querySelectorAll('[data-modal-close]').forEach(button => button.addEventListener('click', () => { host.replaceChildren(); s.app.focus({ preventScroll: true }); }, { once: true }));
        host.querySelector('.vs-modal textarea,.vs-modal select,.vs-modal input,.vs-modal [type="submit"]')?.focus();
        return host;
    }
    // The renderer's length (EnabledDuration in Go): the end of the last enabled clip. Disabled clips do not count. The
    // export dialog and the range check (video-studio-rangerender.js) share it.
    function enabledEnd(project) {
        let end = 0;
        ((project && project.tracks) || []).forEach(track => (track.clips || []).forEach(clip => { if (!clip.disabled && clip.start >= 0 && clip.duration > 0) end = Math.max(end, clip.start + clip.duration); }));
        return end;
    }
    function openExport(s) {
        if (!s.projectId || s.readonly) return;
        const projectId = s.projectId, epoch = s.projectEpoch;
        const size = `${s.project.width}x${s.project.height}`;
        // The in/out points are clamped to the renderer's length (enabledEnd), so the request always satisfies
        // 0 ≤ start < end ≤ EnabledDuration.
        const range = P.inOut(s), length = enabledEnd(s.project);
        const inFrame = range.in == null ? null : Math.max(0, Math.min(range.in, length));
        const outFrame = range.out == null ? null : Math.max(0, Math.min(range.out, length));
        const hasRange = inFrame != null && outFrame != null && outFrame > inFrame;
        const rangeText = hasRange ? `${I().formatTime(inFrame, s.project)}–${I().formatTime(outFrame, s.project)}` : '';
        const rangeScope = hasRange ? `<label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'exportScope', 'What to export'))}</span><select data-export-scope><option value="whole">${esc(s, tr(s, 'exportWhole', 'Whole project'))}</option><option value="range">${esc(s, fill(tr(s, 'exportInOut', 'Only the in/out range ({{range}})'), { range: rangeText }))}</option></select></label>` : '';
        const qualityOptions = [['standard', 'exportQualityStandard', 'Standard (balanced)'], ['draft', 'exportQualityDraft', 'Draft (fast)'], ['high', 'exportQualityHigh', 'High'], ['master', 'exportQualityMaster', 'Master (visually lossless)']].map(([val, key, fb]) => `<option value="${val}">${esc(s, tr(s, key, fb))}</option>`).join('');
        const bitrateOptions = [['192k', '192 kbps'], ['128k', '128 kbps'], ['256k', '256 kbps'], ['320k', '320 kbps']].map(([val, lbl]) => `<option value="${val}">${lbl}</option>`).join('');
        const videoFormatText = `MP4 · H.264 · ${window.VideoStudioTime.rateLabel(s.project, P.uiLocale())}`;
        const host = openModal(s, `<form class="vs-modal" data-export-form role="dialog" aria-modal="true" aria-labelledby="vs-export-title-${esc(s, s.id)}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 18)}</button><span class="vs-modal-icon">${icon('export', 22)}</span><h2 id="vs-export-title-${esc(s, s.id)}">${esc(s, tr(s, 'exportVideo', 'Export video'))}</h2><p>${esc(s, tr(s, 'exportIntro', 'The video is rendered on the server. You can keep editing while it runs and download it when it is ready.'))}</p><dl class="vs-facts"><div><dt>${esc(s, tr(s, 'length', 'Length'))}</dt><dd>${esc(s, I().formatTime(projectDuration(s), s.project))}</dd></div><div><dt>${esc(s, tr(s, 'fileName', 'File'))}</dt><dd>${esc(s, exportName(s))}</dd></div><div><dt>${esc(s, tr(s, 'fileFormat', 'Format'))}</dt><dd>${esc(s, videoFormatText)}</dd></div></dl><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'resolution', 'Resolution and aspect ratio'))}</span><select data-export-size>${s.q('[data-canvas]').innerHTML}</select></label><div class="vs-field-row"><label class="vs-field"><span>${esc(s, tr(s, 'exportQuality', 'Video quality'))}</span><select data-export-quality>${qualityOptions}</select></label><label class="vs-field"><span>${esc(s, tr(s, 'exportAudioBitrate', 'Audio quality'))}</span><select data-export-audio-bitrate>${bitrateOptions}</select></label></div>${rangeScope}<label class="vs-check"><input type="checkbox" data-export-normalize><span>${esc(s, tr(s, 'exportNormalizeAudio', 'Normalize loudness (-14 LUFS)'))}</span></label><label class="vs-check"><input type="checkbox" data-export-audio-only><span>${esc(s, tr(s, 'exportAudioOnly', 'Audio only (.m4a)'))}</span></label><div class="vs-modal-actions"><button type="button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${icon('export', 16)}<span>${esc(s, tr(s, 'startExport', 'Start export'))}</span></button></div></form>`);
        const sizeSelect = host.querySelector('[data-export-size]'), qualitySelect = host.querySelector('[data-export-quality]'), scopeSelect = host.querySelector('[data-export-scope]'), audioOnlyCheck = host.querySelector('[data-export-audio-only]');
        sizeSelect.value = size;
        const syncExportFacts = () => {
            const ranged = !!(scopeSelect && scopeSelect.value === 'range' && hasRange), audioOnly = !!audioOnlyCheck?.checked, facts = host.querySelectorAll('.vs-facts dd');
            sizeSelect.disabled = audioOnly;
            qualitySelect.disabled = audioOnly;
            facts[0].textContent = I().formatTime(ranged ? outFrame - inFrame : projectDuration(s), s.project);
            facts[1].textContent = exportName(s, { result: { range: ranged, audio_only: audioOnly } });
            facts[2].textContent = audioOnly ? 'M4A · AAC' : videoFormatText;
        };
        scopeSelect?.addEventListener('change', syncExportFacts);
        audioOnlyCheck?.addEventListener('change', syncExportFacts);
        host.querySelector('[data-export-form]').addEventListener('submit', async event => {
            event.preventDefault();
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) { host.replaceChildren(); return; }
            const [width, height] = sizeSelect.value.split('x').map(Number);
            const scope = scopeSelect?.value || 'whole';
            const audioOnly = !!audioOnlyCheck?.checked;
            const payload = scope === 'range' && hasRange ? { kind: 'render', range: { start: inFrame, end: outFrame } } : { kind: 'render' };
            payload.audio_bitrate = host.querySelector('[data-export-audio-bitrate]')?.value || '192k';
            if (host.querySelector('[data-export-normalize]')?.checked) payload.normalize_audio = true;
            if (audioOnly) payload.audio_only = true;
            else payload.quality = qualitySelect?.value || 'standard';
            if (!audioOnly && (width !== s.project.width || height !== s.project.height)) mutate(s, 'export canvas', project => { project.width = width; project.height = height; });
            host.replaceChildren();
            await P.flushArtwork(s);
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            if (!(await P.saveUntilClean(s))) return;
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            const start = () => createJob(s, payload, projectId, epoch);
            try {
                try { await start(); }
                catch (error) {
                    // After "Replace latest" the project is saved with the observed ETag: start the export once more.
                    const resolved = (error.status === 412 || error.status === 428) && !s.conflict && !s.dirty && epoch === s.projectEpoch && projectId === s.projectId;
                    if (!resolved) throw error;
                    await start();
                }
                if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'exportStarted', 'Export started. You can keep editing while it runs.', false);
            } catch (_) { if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'exportFailed', 'Could not start the export.', true); }
        });
    }
    async function openAI(s) {
        const generation = s.status && s.status.generation;
        if (!generation || !generation.enabled || !generation.configured || generation.budget_blocked || s.readonly) return showNotice(s, 'generationUnavailable', 'Video generation is not available right now.', true);
        const projectId = s.projectId, epoch = s.projectEpoch;
        const durations = generation.durations_seconds || [];
        const supportsAspectRatio = String(generation.provider || '').toLowerCase() !== 'minimax';
        const images = s.project.assets.filter(asset => asset.kind === 'image' && !window.VideoStudioMedia.isArtwork(asset));
        const supportsStartImage = Array.isArray(generation.image_modes) && generation.image_modes.includes('first_frame');
        const imageField = supportsStartImage ? `<label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'startImage', 'Start image (optional)'))}</span><select data-ai-image><option value="">${esc(s, tr(s, 'none', 'None'))}</option>${images.map(asset => `<option value="${esc(s, asset.id)}">${esc(s, asset.name)}</option>`).join('')}</select></label>` : '';
        const host = openModal(s, `<form class="vs-modal vs-ai-modal" data-ai-form role="dialog" aria-modal="true" aria-labelledby="vs-ai-title-${esc(s, s.id)}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 18)}</button><span class="vs-modal-icon">${icon('sparkle', 22)}</span><h2 id="vs-ai-title-${esc(s, s.id)}">${esc(s, tr(s, 'generateTitle', 'Generate a clip'))}</h2><p>${esc(s, tr(s, 'aiHint', 'Generated clips appear in your media library. Add them to the timeline when you are ready.'))}</p><label class="vs-field vs-field-wide"><span>${esc(s, tr(s, 'prompt', 'Describe the clip'))}</span><textarea data-ai-prompt rows="4" maxlength="2000" required placeholder="${esc(s, tr(s, 'promptHint', 'A slow aerial view over a quiet coastline at dawn'))}"></textarea></label>${window.AuraDictation ? `<div style="display:flex;justify-content:flex-end;margin-top:4px">${window.AuraDictation.buttonMarkup({ target: '[data-ai-prompt]', scope: '[data-ai-form]' })}</div>` : ''}<div class="vs-field-row" data-ai-options><label class="vs-field"><span>${esc(s, tr(s, 'duration', 'Duration'))}</span><select data-ai-duration>${durations.map(value => `<option value="${Number(value)}">${Number(value)} ${esc(s, tr(s, 'seconds', 'seconds'))}</option>`).join('')}</select></label></div>${imageField}<div class="vs-ai-provider">${icon('info', 13)} ${esc(s, tr(s, 'usingModel', 'Provider'))}${generation.provider ? ': ' + esc(s, generation.provider) : ''}</div><div class="vs-modal-actions"><button type="button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${icon('sparkle', 16)}<span>${esc(s, tr(s, 'generateSubmit', 'Generate'))}</span></button></div></form>`);
        const ratioLabel = document.createElement('label');
        ratioLabel.className = 'vs-field';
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
        const host = openModal(s, `<form class="vs-modal vs-voiceover-modal" data-voiceover-form role="dialog" aria-modal="true" aria-labelledby="${title}">`
            + `<button type="button" class="vs-modal-close" data-modal-close aria-label="${text('close', 'Close')}">${icon('close', 18)}</button>`
            + `<span class="vs-modal-icon">${icon('audio', 22)}</span><h2 id="${title}">${text('voiceover.title', 'Create a voiceover')}</h2>`
            + `<p>${text('voiceover.intro', 'The active text-to-speech voice reads your text. The result is one audio file in the media library.')}</p>`
            + `<label class="vs-field vs-field-wide"><span>${text('voiceover.text', 'Text')}</span><textarea data-voiceover-text rows="7" maxlength="${VOICEOVER_MAX}" required placeholder="${text('voiceover.textHint', 'What should be read aloud? A blank line makes a longer pause.')}"></textarea></label>`
            + `<div class="vs-voiceover-meta"><span data-voiceover-count></span><span data-voiceover-estimate></span></div>`
            + `<label class="vs-field vs-field-wide" data-voiceover-voice-field hidden><span>${text('voiceover.voice', 'Voice')}</span><select data-voiceover-voice></select></label>`
            + `<p class="vs-ai-provider" data-voiceover-provider>${icon('info', 13)} <span>${text('voiceover.loadingVoices', 'Loading voices…')}</span></p>`
            + `<p class="vs-hint" data-voiceover-note hidden></p>`
            + `<label class="vs-check"><input type="checkbox" data-voiceover-place checked><span>${text('voiceover.place', 'Place at the playhead')}</span></label>`
            + `<div class="vs-modal-actions"><button type="button" data-modal-close>${text('cancel', 'Cancel')}</button><button type="submit" class="vs-primary" data-voiceover-submit>${icon('audio', 16)}<span>${text('voiceover.submit', 'Create voiceover')}</span></button></div></form>`);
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

    Object.assign(P, { installEmailExports, loadJobs, fill, jobFailure, exportName, announceJob, visibleJobs, renderJobsButton, renderJobs, safeSameOrigin, createJob, pollJob, cancelJob, refreshProject, openModal, openExport, enabledEnd, openAI, loadVoices, openVoiceover, queueProxy, pumpProxies, proxyState, previewMediaURL, noteFinishedJob });
})();

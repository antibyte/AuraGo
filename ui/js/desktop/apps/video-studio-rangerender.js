(function () {
    'use strict';

    // Render range exactly (spec §7.8, plan index §4.15). The in/out range, or 5 s around the playhead, is rendered on
    // the server through the export pipeline (job kind range_render: 540 lines, at most 60 s, the export encoder) and
    // played over the live preview inside .vs-preview-mat, so it follows the mat into full screen. Rendered / Split / Live
    // preview switch between the two at the same timeline frame. In the split view the rendered picture stands left of a
    // line that follows the pointer; it moves and plays with the timeline, so both halves always show the same frame. An
    // edit inside the range marks the result as out of date. The job is polled here; the jobs list hides it
    // (visibleJobs). Closing the comparison (button or Escape) cancels a render that is still running; closing the
    // window or switching projects leaves the job to finish like every server job.
    const P = window.VideoStudioParts;
    const { API, TERMINAL } = P;
    const esc = (...args) => P.esc(...args);
    const fill = (...args) => P.fill(...args);
    const icon = (...args) => P.icon(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const Time = () => window.VideoStudioTime;
    const AROUND_SECONDS = 5;
    const MAX_SECONDS = 60; // Go: videostudio.MaxRangeRenderSeconds
    const FIRST_POLL_MS = 300;
    const POLL_MS = 1000;
    const MAX_POLL_ERRORS = 5;
    const WIPE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab']);
    const MAX_DRIFT = 0.08; // s the rendered picture may run ahead or behind before it is set again

    // Go's MaxRangeRenderFrames: 60 s rounded down to whole frames (1798 at 29.97 fps).
    function maxRangeFrames(project) { return Math.floor(MAX_SECONDS * Time().rate(project) + 1e-9); }
    // The frames to render as {start, end}, or {error: 'empty' | 'too_long'}. With both in/out points set: that range,
    // clamped to the enabled end (P.enabledEnd, Go's EnabledDuration) like the export. Otherwise, or when the clamped
    // points leave nothing: 5 s around the playhead inside [0, enabled end]. More than 60 s is refused, never clamped.
    function rangeRenderRange(s) {
        const project = s && s.project;
        const length = project ? P.enabledEnd(project) : 0;
        if (length <= 0) return { error: 'empty' };
        const io = P.inOut(s);
        if (io.in != null && io.out != null) {
            const start = Math.max(0, Math.min(io.in, length)), end = Math.max(0, Math.min(io.out, length));
            if (end > start) return end - start > maxRangeFrames(project) ? { error: 'too_long', start, end } : { start, end };
        }
        const span = Math.max(1, Time().secondsToFrames(AROUND_SECONDS, project));
        const frame = Math.max(0, Math.min(length, Math.round(Number(s.frame) || 0)));
        const start = Math.max(0, Math.min(frame - Math.floor(span / 2), length - span));
        return { start, end: Math.min(length, start + span) };
    }
    function overlay(s) { return s.q ? s.q('[data-range-overlay]') : null; }
    function rangeText(s, range) { return Time().formatTime(range.start, s.project) + '–' + Time().formatTime(range.end, s.project); }
    // The timeline frame the rendered video shows at `seconds`: start + round(seconds · fps), kept inside the range.
    function frameAt(s, seconds) {
        const range = s.rangeCompare.range;
        return Math.max(range.start, Math.min(range.end - 1, range.start + Math.round((Number(seconds) || 0) * Time().rate(s.project))));
    }
    // The video time that shows timeline frame `frame` (a frame outside the range shows the nearest end).
    function secondsAt(s, frame) {
        const range = s.rangeCompare.range;
        return Time().framesToSeconds(Math.max(range.start, Math.min(range.end - 1, Math.round(Number(frame) || 0))) - range.start, s.project);
    }
    function failureText(s, job) {
        const failure = P.jobFailure(job);
        return fill(tr(s, failure[0], failure[1]), failure[2]);
    }
    function resetVideo(s) {
        const video = overlay(s)?.querySelector('[data-range-video]');
        if (!video) return;
        try { video.pause(); video.removeAttribute('src'); video.load(); } catch (_) { /* detached element */ }
    }
    // Everything of the project that this range shows or sounds: another value means the result is out of date. Names, marks
    // and colours of clips do not count, nor what lies outside the range.
    const QUIET = new Set(['label', 'link_id', 'group_id', 'name']);
    function rangePrint(project, range) {
        const clips = track => track.clips.filter(clip => clip.start < range.end && clip.start + clip.duration > range.start);
        return JSON.stringify([project.width, project.height, project.fps, !!project.ntsc, project.tracks.map(track => [track.kind, !!track.muted, !!track.hidden, track.volume, clips(track)])], (key, value) => (QUIET.has(key) ? undefined : value));
    }
    // The playhead stands in the part that was rendered.
    function insideRange(s, rc) { return s.frame >= rc.range.start && s.frame < rc.range.end; }
    // Puts the line at pct (0 to 100): left of it the rendered picture, right of it the live one.
    function applyWipe(s, host, pct) {
        const rc = s.rangeCompare, video = host.querySelector('[data-range-video]'), handle = host.querySelector('[data-range-wipe]');
        const val = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 50)), split = !!(rc && rc.open && rc.status === 'ready' && rc.view === 'split' && !rc.videoError && insideRange(s, rc));
        if (rc) rc.wipe = val;
        if (video) video.style.clipPath = split ? `inset(0 ${100 - val}% 0 0)` : '';
        host.classList.toggle('is-split', split);
        host.style.setProperty('--at', val + '%');
        if (handle) { handle.hidden = !split; handle.setAttribute('aria-valuenow', String(Math.round(val))); handle.setAttribute('aria-valuetext', Math.round(val) + ' %'); }
    }
    // Builds the overlay's controls once per opening; renderRangeOverlay only updates them, so focus survives updates.
    function ensureOverlay(s) {
        const host = overlay(s);
        if (!host || host.querySelector('[data-range-video]')) return host;
        const label = (key, fallback) => esc(s, tr(s, key, fallback));
        const view = (name, key, fallback, on) => `<button type="button" data-action="range-view" data-view="${name}" aria-pressed="${on}">${label(key, fallback)}</button>`;
        host.innerHTML = `<video class="vs-range-video" data-range-video playsinline preload="auto" aria-label="${label('rangeRendered', 'Rendered')}" hidden></video><div class="vs-range-tags" aria-hidden="true"><span>${label('rangeRendered', 'Rendered')}</span><span>${label('rangeLive', 'Live preview')}</span></div><div class="vs-range-wipe" data-range-wipe role="slider" tabindex="0" aria-label="${label('rangeWipeHandle', 'Comparison split position')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" hidden></div><div class="vs-range-bar" role="group" aria-label="${label('job_range_render', 'Range check')}"><span class="vs-range-status" data-range-status role="status" aria-live="polite"></span><div class="vs-segmented vs-range-switch" role="group" aria-label="${label('rangeShow', 'Picture to show')}">${view('rendered', 'rangeRendered', 'Rendered', true)}${view('split', 'rangeSplit', 'Split', false)}${view('live', 'rangeLive', 'Live preview', false)}</div><button type="button" class="vs-button is-dense" data-action="range-retry" aria-label="${label('rangeRetry', 'Render again')}" title="${label('rangeRetry', 'Render again')}" hidden>${icon('rangeRender', 16)}<span>${label('rangeRetry', 'Render again')}</span></button><button type="button" class="vs-icon-button is-dense" data-action="range-close" aria-label="${label('rangeClose', 'Close the comparison')}" title="${label('rangeClose', 'Close the comparison')} (Esc)">${icon('close', 16)}</button><progress data-range-progress max="100" value="0" aria-label="${label('job_range_render', 'Range check')}"></progress></div>`;
        const video = host.querySelector('[data-range-video]'), wipe = host.querySelector('[data-range-wipe]');
        video.addEventListener('error', () => { if (s.rangeCompare && video.getAttribute('src')) { s.rangeCompare.videoError = true; renderRangeOverlay(s); } });
        video.addEventListener('loadedmetadata', () => { if (s.rangeCompare && s.rangeCompare.videoError) { s.rangeCompare.videoError = false; renderRangeOverlay(s); } });
        video.addEventListener('seeked', () => { if (s.rangeCompare && s.rangeCompare.waiting != null) { const frame = s.rangeCompare.waiting; s.rangeCompare.waiting = null; showRendered(s, frame); } });
        let grip = null;
        const moveWipe = clientX => {
            const rect = host.getBoundingClientRect();
            if (rect.width > 0) applyWipe(s, host, (clientX - grip.off - rect.left) / rect.width * 100);
        };
        const endWipe = () => { if (!grip) return; grip = null; s.stageDrag = null; wipe.classList.remove('is-dragging'); };
        wipe.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !s.rangeCompare) return;
            const box = wipe.getBoundingClientRect(), from = s.rangeCompare.wipe;
            // The line keeps its distance to the pointer, so it does not jump when it is taken at its side.
            grip = { off: event.clientX - box.left - box.width / 2 };
            s.stageDrag = { move() {}, cancel() { endWipe(); applyWipe(s, host, from); } };
            try { wipe.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            wipe.classList.add('is-dragging');
            wipe.focus({ preventScroll: true });
            event.preventDefault();
        });
        // A click on the picture gives the keys back to the editor; the line keeps them.
        wipe.addEventListener('click', event => event.stopPropagation());
        wipe.addEventListener('pointermove', event => { if (grip) moveWipe(event.clientX); });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => wipe.addEventListener(name, endWipe));
        wipe.addEventListener('keydown', event => {
            const step = event.shiftKey ? 10 : 2, now = s.rangeCompare && Number.isFinite(s.rangeCompare.wipe) ? s.rangeCompare.wipe : 50;
            const next = { ArrowLeft: now - step, ArrowDown: now - step, ArrowRight: now + step, ArrowUp: now + step, Home: 0, End: 100 }[event.key];
            if (next == null || event.ctrlKey || event.altKey || event.metaKey) return;
            event.preventDefault(); event.stopPropagation();
            applyWipe(s, host, next);
        });
        return host;
    }

    // ---- The rendered picture goes with the timeline -------------------------------------------------------------------
    // Shows timeline frame `frame` in the rendered video. A seek that comes while one runs waits, and only the last counts.
    function showRendered(s, frame) {
        const rc = s.rangeCompare, video = overlay(s)?.querySelector('[data-range-video]');
        if (!rc || !video || !video.getAttribute('src')) return;
        if (video.seeking) { rc.waiting = frame; return; }
        try { video.currentTime = secondsAt(s, frame); } catch (_) { /* metadata still loading */ }
    }
    function followFrame(s, frame, playing) {
        const rc = s.rangeCompare;
        if (!rc || !rc.open || rc.status !== 'ready' || rc.view === 'live' || rc.followed === frame) return;
        rc.followed = frame;
        const host = overlay(s), video = host.querySelector('[data-range-video]'), inside = insideRange(s, rc);
        if (rc.inside !== inside) { rc.inside = inside; renderRangeOverlay(s); }
        if (!playing) { showRendered(s, frame); return; }
        voice(s, video, inside);
        if (!inside) { if (!video.paused) video.pause(); return; }
        if (Math.abs(video.currentTime - secondsAt(s, frame)) > MAX_DRIFT && !video.seeking) showRendered(s, frame);
        if (video.paused) startRendered(s, video);
    }
    // One of the two sounds: in the rendered view the rendered one, so that its mix can be checked, else the timeline.
    function voice(s, video, playing) {
        const rc = s.rangeCompare, own = !!(playing && rc && rc.open && rc.status === 'ready' && rc.view === 'rendered' && !rc.videoError);
        if (video) video.muted = !own || !!s.muted;
        if (s.preview && s.preview.setMuted) s.preview.setMuted(own || !!s.muted);
    }
    function startRendered(s, video) {
        const rate = s.preview && typeof s.preview.rate === 'function' ? s.preview.rate() : 1;
        if (!(rate > 0)) return;
        video.playbackRate = Math.max(0.0625, Math.min(16, rate));
        video.play().catch(() => { /* paused again meanwhile */ });
    }
    function followPlay(s, playing) {
        const rc = s.rangeCompare, video = rc && rc.open && rc.status === 'ready' ? overlay(s)?.querySelector('[data-range-video]') : null;
        if (!video) return;
        const inside = insideRange(s, rc);
        voice(s, video, playing && inside);
        if (rc.view === 'live') return;
        if (playing) { if (inside) { showRendered(s, s.frame); startRendered(s, video); } return; }
        video.pause();
        video.playbackRate = 1;
        showRendered(s, s.frame);
    }
    function renderRangeOverlay(s) {
        const rc = s.rangeCompare, host = overlay(s);
        if (!host) return;
        if (!rc || !rc.open) { host.hidden = true; return; }
        ensureOverlay(s);
        const ready = rc.status === 'ready', failed = rc.status === 'failed' || (ready && rc.videoError);
        const percent = Math.round(Math.max(0, Math.min(1, Number(rc.progress) || 0)) * 100);
        host.hidden = false;
        host.dataset.rangeState = rc.status;
        host.dataset.rangeView = rc.view;
        const status = host.querySelector('[data-range-status]'), progress = host.querySelector('[data-range-progress]'), video = host.querySelector('[data-range-video]');
        rc.stale = ready && !failed && !!rc.print && rangePrint(s.project, rc.range) !== rc.print;
        rc.inside = insideRange(s, rc);
        host.dataset.rangeStale = String(rc.stale);
        // One line: what happens, what went wrong, or what the picture shows.
        const text = rc.status === 'rendering'
            ? fill(tr(s, 'rangeRendering', 'Rendering {{range}} exactly… {{percent}} %'), { range: rangeText(s, rc.range), percent: String(percent) })
            : failed ? (rc.failure || tr(s, 'rangeFailed', 'The range could not be rendered. Try again.'))
                : rc.stale ? tr(s, 'rangeStale', 'Out of date')
                    : rc.view !== 'live' && !rc.inside ? fill(tr(s, 'rangeOutside', 'Rendered is {{range}}'), { range: rangeText(s, rc.range) }) : rangeText(s, rc.range);
        if (status.textContent !== text) status.textContent = text;
        status.classList.toggle('is-error', failed);
        status.classList.toggle('is-stale', rc.stale);
        progress.hidden = rc.status !== 'rendering';
        progress.value = percent;
        host.querySelectorAll('[data-action="range-view"]').forEach(button => { button.disabled = !ready; button.setAttribute('aria-pressed', String(button.dataset.view === rc.view)); });
        host.querySelector('.vs-range-switch').hidden = !ready || failed;
        host.querySelector('[data-action="range-retry"]').hidden = !failed && !rc.stale;
        video.hidden = !ready || failed || rc.view === 'live' || !rc.inside;
        if (ready && rc.url && video.getAttribute('src') !== rc.url) {
            video.src = rc.url;
            try { video.currentTime = secondsAt(s, s.frame); } catch (_) { /* metadata still loading */ }
        }
        applyWipe(s, host, rc.wipe);
        syncRangeButton(s);
    }
    // Shows the comparison for s.rangeCompare (set by startRangeRender) and adopts a polled range_render job: its
    // progress, its result or its failure. Focus moves into the overlay only when it opens.
    function openRangeCompare(s, job) {
        const rc = s.rangeCompare;
        if (!rc || s.disposed) return false;
        const opening = !rc.open;
        rc.open = true;
        if (job) {
            rc.job = job;
            rc.jobId = job.id || rc.jobId;
            rc.progress = Number(job.progress) || 0;
            const url = job.artifact ? P.safeSameOrigin(job.artifact.download_url) : '';
            if (job.status === 'succeeded' && url) Object.assign(rc, { status: 'ready', url, failure: null, videoError: false });
            else if (TERMINAL.includes(job.status)) Object.assign(rc, { status: 'failed', failure: failureText(s, job.status === 'succeeded' ? { status: 'failed', error: 'range_render_failed' } : job) });
            else rc.status = 'rendering';
        }
        // The result is to be seen at once: a playhead outside the range goes to its start.
        if (rc.status === 'ready' && !insideRange(s, rc) && s.preview && !s.preview.isPlaying()) s.preview.seek(rc.range.start);
        renderRangeOverlay(s);
        if (opening) overlay(s)?.querySelector('[data-action="range-close"]')?.focus({ preventScroll: true });
        return true;
    }
    // Saves the project first, then asks for a range_render job bound to the saved ETag and polls it. `given` (Render
    // again) reuses an earlier range.
    async function startRangeRender(s, given) {
        if (!s.project || !s.projectId || s.disposed) return null;
        if (s.readonly) { showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return null; }
        if (s.rangeCompare && s.rangeCompare.open && s.rangeCompare.status === 'rendering') { overlay(s)?.querySelector('[data-action="range-close"]')?.focus({ preventScroll: true }); return null; }
        const range = given || rangeRenderRange(s);
        if (range.error === 'too_long') { showNotice(s, 'rangeTooLong', 'Render range exactly works on up to 60 seconds. Move the in and out points closer together.', true); return null; }
        if (range.error) { showNotice(s, 'invalidRange', 'The in/out range is not valid.', true); return null; }
        const projectId = s.projectId, epoch = s.projectEpoch, token = {};
        const previous = s.rangeCompare;
        s.rangeCompare = { open: !!(previous && previous.open), token, projectId, epoch, range: { start: range.start, end: range.end }, status: 'rendering', progress: 0, job: null, jobId: '', url: '', view: previous && previous.view === 'split' ? 'split' : 'rendered', wipe: previous && Number.isFinite(previous.wipe) ? previous.wipe : 50, print: '', stale: false, inside: true, waiting: null, followed: -1, failure: null, videoError: false };
        const current = () => !s.disposed && s.rangeCompare && s.rangeCompare.token === token && projectId === s.projectId && epoch === s.projectEpoch;
        const fail = text => { if (current()) { s.rangeCompare.status = 'failed'; s.rangeCompare.failure = text; renderRangeOverlay(s); } };
        resetVideo(s);
        voice(s, null, false);
        openRangeCompare(s, null);
        await P.flushArtwork(s);
        if (!current()) return null;
        if (!(await P.saveUntilClean(s))) { fail(tr(s, 'saveFailed', 'Save failed')); return null; }
        if (!current()) return null;
        s.rangeCompare.print = rangePrint(s.project, s.rangeCompare.range);
        const post = () => P.request(API + '/projects/' + encodeURIComponent(projectId) + '/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': P.idempotencyKey(), 'If-Match': s.etag }, body: JSON.stringify({ kind: 'range_render', range: s.rangeCompare.range }), signal: s.abort.signal });
        let job;
        try {
            let response;
            try { response = await post(); }
            catch (error) {
                if (!(error.status === 412 || error.status === 428) || !current()) throw error;
                // As for an export: after "Replace latest" the project is saved with the observed ETag, so ask once more.
                s.conflict = true;
                await P.showConflict(s);
                if (!current() || s.conflict || s.dirty) throw error;
                response = await post();
            }
            job = response.body.job || response.body;
        } catch (error) {
            fail(failureText(s, { status: 'failed', error: error.body && error.body.code }));
            return null;
        }
        if (!current()) { cancelRemote(job.id); return null; }
        openRangeCompare(s, job);
        pollRangeRender(s, token, job.id).catch(() => {});
        return job;
    }
    async function pollRangeRender(s, token, jobId) {
        const live = () => !s.disposed && s.rangeCompare && s.rangeCompare.token === token && s.rangeCompare.projectId === s.projectId && s.rangeCompare.epoch === s.projectEpoch;
        let delay = FIRST_POLL_MS, errors = 0;
        while (live()) {
            await new Promise(resolve => window.setTimeout(resolve, delay));
            delay = POLL_MS;
            if (!live()) return;
            let job;
            try {
                const response = await P.request(API + '/jobs/' + encodeURIComponent(jobId), { signal: s.abort.signal });
                job = response.body.job || response.body;
                errors = 0;
            } catch (error) {
                if (!live()) return;
                if (error.status !== 404 && ++errors < MAX_POLL_ERRORS) continue;
                job = { id: jobId, status: 'failed', error: error.body && error.body.code };
            }
            if (!live()) return;
            openRangeCompare(s, job);
            if (TERMINAL.includes(job.status)) return;
        }
    }
    // Rendered / Split / Live preview.
    function setRangeView(s, view) {
        const rc = s.rangeCompare, host = overlay(s);
        if (!rc || !rc.open || rc.status !== 'ready' || !host || !['rendered', 'live', 'split'].includes(view) || rc.view === view) return false;
        const video = host.querySelector('[data-range-video]');
        if (view === 'live') {
            if (video) video.pause();
            const frame = video && !video.hidden ? frameAt(s, video.currentTime) : s.frame;
            rc.view = 'live';
            renderRangeOverlay(s);
            if (s.preview) { s.preview.pause(); s.preview.seek(frame); }
        } else if (view === 'split') {
            if (video) video.pause();
            const frame = video && !video.hidden ? frameAt(s, video.currentTime) : s.frame;
            rc.view = 'split';
            if (s.preview) { s.preview.pause(); s.preview.seek(frame); }
            if (video) { try { video.currentTime = secondsAt(s, frame); } catch (_) {} }
            renderRangeOverlay(s);
        } else {
            if (s.preview && s.preview.isPlaying()) s.preview.pause();
            rc.view = 'rendered';
            renderRangeOverlay(s);
            if (video) { try { video.currentTime = secondsAt(s, s.frame); } catch (_) { /* metadata still loading */ } }
        }
        return true;
    }
    // Ends the comparison. A render that is still running is cancelled unless options.keepJob (window close, project
    // switch: server jobs outlive the editor). Focus returns to the transport button unless options.restoreFocus is false.
    function closeRangeCompare(s, options) {
        const rc = s.rangeCompare, opts = options || {};
        if (!rc) return false;
        s.rangeCompare = null;
        voice(s, null, false);
        if (!opts.keepJob && rc.jobId && !(rc.job && TERMINAL.includes(rc.job.status))) cancelRemote(rc.jobId);
        resetVideo(s);
        const host = overlay(s);
        if (host) { host.hidden = true; host.replaceChildren(); host.classList.remove('is-split'); delete host.dataset.rangeState; delete host.dataset.rangeView; delete host.dataset.rangeStale; }
        syncRangeRender(s);
        if (opts.restoreFocus !== false && rc.open && !s.disposed) {
            const button = s.q('[data-action="range-render"]');
            if (button && !button.disabled) button.focus({ preventScroll: true }); else if (s.app) s.app.focus({ preventScroll: true });
        }
        return true;
    }
    function cancelRemote(jobId) {
        P.request(API + '/jobs/' + encodeURIComponent(jobId) + '/cancel', { method: 'POST' }).catch(() => { /* already finished or gone */ });
    }
    // The transport button follows the editor: enabled with an open project, a clip to render, FFmpeg and write access;
    // busy while a range renders. A comparison of another project (switched or reloaded) closes without cancelling.
    function syncRangeRender(s) {
        const rc = s.rangeCompare;
        if (rc && (rc.projectId !== s.projectId || rc.epoch !== s.projectEpoch)) { closeRangeCompare(s, { restoreFocus: false, keepJob: true }); return; }
        // An edit (or its undo) can make the result old, or fresh again.
        if (rc && rc.open && rc.status === 'ready' && rc.print && (rangePrint(s.project, rc.range) !== rc.print) !== rc.stale) renderRangeOverlay(s);
        else syncRangeButton(s);
    }
    function syncRangeButton(s) {
        const rc = s.rangeCompare, button = s.q && s.q('[data-action="range-render"]'), enabled = canExportFrame(s);
        if (s.q) s.host?.querySelectorAll('[data-action="export-frame"]').forEach(item => { item.disabled = !enabled; });
        if (!button) return;
        button.disabled = !enabled;
        const busy = !!(rc && rc.open && rc.status === 'rendering');
        button.classList.toggle('is-busy', busy);
        button.setAttribute('aria-busy', String(busy));
    }
    // The server can render a part of this project: a range, or the single frame of "Export current frame".
    function canExportFrame(s) { return !!(s.project && s.projectId && s.status && s.status.ffmpeg_ready) && !s.readonly && !s.featureDisabled && P.enabledEnd(s.project) > 0; }
    function handleRangeClick(s, event) {
        const button = event.target.closest('[data-action^="range-"]');
        if (!button || button.disabled) return false;
        const action = button.dataset.action, rc = s.rangeCompare;
        if (action === 'range-render') startRangeRender(s).catch(() => {});
        else if (action === 'range-view') setRangeView(s, button.dataset.view || (rc && rc.view === 'live' ? 'rendered' : 'live'));
        else if (action === 'range-close') closeRangeCompare(s);
        else if (action === 'range-retry') startRangeRender(s, rc ? { start: rc.range.start, end: rc.range.end } : null).catch(() => {});
        else return false;
        return true;
    }
    // Escape closes the comparison (handleKeys checks dialogs, popovers and the narrow drawer first). Other plain keys on
    // the overlay's own controls (the video's native controls, the buttons) stay with them.
    function handleRangeKeys(s, event) {
        const rc = s.rangeCompare;
        if (!rc || !rc.open || s.stageMode === 'source') return false;
        if (event.key === 'Escape') { event.preventDefault(); closeRangeCompare(s); return true; }
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        const target = event.target && typeof event.target.closest === 'function' ? event.target : null;
        if (!target) return false;
        if (!target.closest('[data-range-wipe]')) return !!target.closest('[data-range-overlay]');
        // The line takes only its own keys; the picture still plays and moves under it.
        if (WIPE_KEYS.has(event.key)) return true;
        if (event.code !== 'Space') return P.handleNavKeys(s, event);
        event.preventDefault();
        P.togglePlay(s);
        return true;
    }

    (P.onFrame = P.onFrame || []).push(followFrame);
    (P.onPlay = P.onPlay || []).push(followPlay);
    Object.assign(P, { canExportFrame, rangePrint, rangeRenderRange, startRangeRender, openRangeCompare, closeRangeCompare, setRangeView, syncRangeRender, handleRangeClick, handleRangeKeys });
})();

(function () {
    'use strict';

    // The export dialog. Jobs, the dialog frame, the rendered length and the file name come from video-studio-jobs.js.
    const P = window.VideoStudioParts;
    const I = (...args) => P.I(...args);
    const createJob = (...args) => P.createJob(...args);
    const enabledEnd = (...args) => P.enabledEnd(...args);
    const esc = (...args) => P.esc(...args);
    const exportName = (...args) => P.exportName(...args);
    const fill = (...args) => P.fill(...args);
    const icon = (...args) => P.icon(...args);
    const mutate = (...args) => P.mutate(...args);
    const openModal = (...args) => P.openModal(...args);
    const projectDuration = (...args) => P.projectDuration(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);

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

    Object.assign(P, { openExport });
})();

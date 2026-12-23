(function () {
    'use strict';

    // The export workspace: the formats as cards that show the current picture, the settings in rows, the facts above the one
    // strong button, and the range on a slim film. The queue, the job requests and the file names are in video-studio-jobs.js.
    const P = window.VideoStudioParts;
    const I = (...args) => P.I(...args);
    const createJob = (...args) => P.createJob(...args);
    const enabledEnd = (...args) => P.enabledEnd(...args);
    const esc = (...args) => P.esc(...args);
    const exportName = (...args) => P.exportName(...args);
    const fill = (...args) => P.fill(...args);
    const mutate = (...args) => P.mutate(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

    // id, name, size ('' = the size of the project), what the format is for. "Full HD" and "4K" are names in every language.
    const PRESETS = [
        ['project', ['exportAsProject', 'Like the project'], ''],
        ['fhd', 'Full HD', '1920x1080', ['shapeLandscapeUse', 'YouTube, television, web']],
        ['uhd', '4K', '3840x2160', ['shapeLandscapeUse', 'YouTube, television, web']],
        ['tall', ['shapePortrait', 'Portrait'], '1080x1920', ['shapePortraitUse', 'Reels, Shorts, Stories']],
        ['square', ['shapeSquare', 'Square'], '1080x1080', ['shapeSquareUse', 'Feed and ads']],
        ['sound', ['exportSound', 'Sound only'], '']
    ];
    // Megabits per second at 1920 × 1080, for the estimate.
    const QUALITIES = [['draft', 'exportQualityDraft', 'Draft (fast)', 6], ['standard', 'exportQualityStandard', 'Standard (balanced)', 10], ['high', 'exportQualityHigh', 'High', 16], ['master', 'exportQualityMaster', 'Master (visually lossless)', 45]];
    const BITRATES = ['128k', '192k', '256k', '320k'];
    // The picture on the stage is composed again in the other shapes when it has been still for this long.
    const STILL_MS = 140, LIVE_MS = 240, FILM_TILE = 71;
    // So long the start button is busy at least: a double click or a held key starts one export, not two.
    const START_MS = 700;

    // ---- What was chosen ----------------------------------------------------------------------------------------------
    // Another project starts with its own format; quality, sound quality and loudness stay as this window last had them.
    function formOf(s) {
        const last = s.exportForm;
        if (last && last.projectId === s.projectId) return last;
        s.exportForm = { projectId: s.projectId, preset: 'project', size: '', scope: 'whole', name: null, quality: last ? last.quality : 'standard', bitrate: last ? last.bitrate : '192k', normalize: !!last && last.normalize };
        return s.exportForm;
    }
    const projectSize = s => `${s.project.width}x${s.project.height}`;
    const pairOf = size => String(size).split('x').map(Number);
    const sizeText = size => pairOf(size).join(' × ');
    const isSound = form => form.preset === 'sound';
    const sizeOf = (s, form) => form.size || projectSize(s);
    // The sizes the server offers, with the size of the project if it is not one of them.
    function offered(s) {
        const canvas = s.q('[data-canvas]'), list = canvas ? Array.from(canvas.options, option => option.value).filter(value => /^\d+x\d+$/.test(value)) : [];
        const own = projectSize(s);
        return list.includes(own) ? list : [own].concat(list);
    }
    // The in and out points inside the length that is rendered: 0 ≤ start < end ≤ length. Null when they are no range.
    function marked(s) {
        const range = P.inOut(s), length = enabledEnd(s.project);
        const start = range.in == null ? null : clamp(range.in, 0, length), end = range.out == null ? null : clamp(range.out, 0, length);
        return start != null && end != null && end > start ? { start, end } : null;
    }
    function spanOf(s, form) {
        const range = form.scope === 'range' ? marked(s) : null;
        return range || { start: 0, end: enabledEnd(s.project) };
    }
    function choosePreset(s, id) {
        const form = formOf(s), preset = PRESETS.find(item => item[0] === id);
        if (!preset) return;
        form.preset = id;
        if (id !== 'sound') form.size = preset[2];
        changed(s);
    }
    function chooseSize(s, size) {
        const form = formOf(s), preset = PRESETS.find(item => item[2] === size);
        form.preset = size === projectSize(s) ? 'project' : preset ? preset[0] : '';
        form.size = form.preset === 'project' ? '' : size;
        changed(s);
    }
    function chooseScope(s, scope) {
        if (scope === 'range' && !marked(s)) { showNotice(s, 'exportRangeHint', 'Set the in point and the out point first', false, { kind: 'info' }); return; }
        formOf(s).scope = scope;
        changed(s);
    }
    // The stage shows what will come out: a choice that changes its shape paints it again.
    function changed(s) {
        render(s);
        if (s.preview && viewOf(s).painted !== shapeKey(stageShape(s))) s.preview.seek(s.frame);
    }

    // ---- The request --------------------------------------------------------------------------------------------------
    // options: { size: 'WxH', quality, bitrate, audioOnly, normalize, scope: 'whole' | 'range', range, name }. range names the
    // frames itself (an export that is started again); without it scope "range" takes the in and out points.
    async function startExport(s, options) {
        if (!s.projectId || s.readonly || !s.project) return null;
        const projectId = s.projectId, epoch = s.projectEpoch, same = () => !s.disposed && epoch === s.projectEpoch && projectId === s.projectId;
        const length = enabledEnd(s.project), again = options.range ? { start: clamp(options.range.start, 0, length), end: clamp(options.range.end, 0, length) } : null;
        const range = again ? (again.end > again.start ? again : null) : options.scope === 'range' ? marked(s) : null;
        const [width, height] = pairOf(options.size || projectSize(s)), audioOnly = !!options.audioOnly;
        const payload = range ? { kind: 'render', range: { start: range.start, end: range.end } } : { kind: 'render' };
        payload.audio_bitrate = options.bitrate || '192k';
        if (options.normalize) payload.normalize_audio = true;
        if (audioOnly) payload.audio_only = true;
        else payload.quality = options.quality || 'standard';
        const info = { name: options.name || '', width, height, quality: payload.quality || '', audio_only: audioOnly, options: Object.assign({}, options, { size: `${width}x${height}`, range: payload.range || null, scope: range ? 'range' : 'whole' }) };
        const face = audioOnly ? wavePicture(s) : pictureOf(s, width, height);
        if (!audioOnly && (width !== s.project.width || height !== s.project.height)) mutate(s, 'export canvas', project => { project.width = width; project.height = height; });
        await P.flushArtwork(s);
        if (!same()) return null;
        if (!(await P.saveUntilClean(s))) return null;
        if (!same()) return null;
        // What the export was started with is known before its row is drawn.
        const start = () => createJob(s, payload, projectId, epoch, null, null, made => {
            P.keepExport(s, made, info);
            if (face) s.exportFaces.set(made.id, face);
        });
        let job = null;
        try {
            try { job = await start(); }
            catch (error) {
                // After "Replace latest" the project is saved with the observed ETag: start the export once more.
                const resolved = (error.status === 412 || error.status === 428) && !s.conflict && !s.dirty && epoch === s.projectEpoch && projectId === s.projectId;
                if (!resolved) throw error;
                job = await start();
            }
            if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'exportStarted', 'Export started. You can keep editing while it runs.', false);
        } catch (_) { if (epoch === s.projectEpoch && projectId === s.projectId) showNotice(s, 'exportFailed', 'Could not start the export.', true); }
        return job;
    }
    // The button keeps its place and the focus while the project is saved and the job is sent; a second press does nothing.
    async function submit(s) {
        const view = viewOf(s), button = s.q('[data-export-start]');
        if (view.starting || !button || button.disabled) return;
        const form = formOf(s), typed = clean(form.name);
        view.starting = true;
        renderFooter(s);
        const least = new Promise(resolve => window.setTimeout(resolve, START_MS));
        try {
            await startExport(s, { size: sizeOf(s, form), quality: form.quality, bitrate: form.bitrate, audioOnly: isSound(form), normalize: form.normalize, scope: form.scope, name: typed && typed !== defaultName(s, form) ? typed : '' });
        } finally {
            await least;
            view.starting = false;
            if (!s.disposed && s.project) renderFooter(s);
        }
    }

    // ---- The file name ------------------------------------------------------------------------------------------------
    const clean = name => String(name || '').replace(/[\\/:*?"<>|\s]+/g, ' ').trim().slice(0, 80);
    const extension = form => (isSound(form) ? '.m4a' : '.mp4');
    function defaultName(s, form) { return exportName(s, { result: { range: form.scope === 'range' && !!marked(s), audio_only: isSound(form) } }).slice(0, -4); }

    // ---- The estimate -------------------------------------------------------------------------------------------------
    // Bytes from the usual data rate of the quality, scaled with the number of pixels. Only ever shown as an estimate.
    function estimate(options) {
        const quality = QUALITIES.find(item => item[0] === options.quality) || QUALITIES[1];
        const picture = options.audioOnly ? 0 : quality[3] * options.width * options.height / 2073600 * (options.need || 1);
        return (picture + parseInt(options.bitrate, 10) / 1000) * options.seconds * 125000;
    }
    // Quiet pictures need less, busy ones more. The finished exports of a project say how much: the middle one of the last five,
    // measured against the plain estimate.
    function pictureNeed(jobs, project) {
        const needs = (jobs || []).filter(job => job.kind === 'render' && job.status === 'succeeded' && job.artifact && job.artifact.size > 0 && job.result && job.result.duration_frames && job.result.width && !job.result.audio_only).slice(0, 5).map(job => {
            const { width, height, quality, audio_bitrate: bitrate = '192k', duration_frames: frames } = job.result, options = { width, height, quality, bitrate, seconds: window.VideoStudioTime.framesToSeconds(frames, project) };
            const sound = estimate(Object.assign({ audioOnly: true }, options));
            return (job.artifact.size - sound) / (estimate(options) - sound);
        }).sort((a, b) => a - b);
        return needs.length ? clamp(needs[needs.length >> 1], .05, 5) : 1;
    }
    function estimateText(bytes) {
        const unit = bytes >= 1024 ** 3 ? 1024 ** 3 / 10 : bytes >= 1024 ** 2 * 10 ? 1024 ** 2 : 1024 ** 2 / 10;
        return bytes > 0 ? P.formatBytes(Math.max(unit, Math.round(bytes / unit) * unit), P.uiLocale()) : '–';
    }

    // ---- The panel ----------------------------------------------------------------------------------------------------
    function markup(s, label) {
        const name = text => (Array.isArray(text) ? label(text[0], text[1]) : esc(s, text)), id = esc(s, s.id);
        const cards = PRESETS.map(([key, title, , use]) => `<label class="vs-preset" data-preset-card="${key}"${use ? ` data-tip="${label(use[0], use[1])}"` : ''}><input type="radio" name="vs-preset-${id}" value="${key}" data-export-preset><span class="vs-preset-pic"><canvas data-preset-face="${key}"${key === 'sound' ? ' class="vs-export-wave"' : ''}></canvas></span><strong>${name(title)}</strong><small data-preset-size>${key === 'sound' ? 'M4A, AAC' : '&nbsp;'}</small></label>`).join('');
        const row = (text, control) => `<label class="vs-export-row"><span>${text}</span>${control}</label>`;
        return `<form class="vs-export-body" data-export-form novalidate autocomplete="off">
 <div class="vs-panel-head"><h2>${label('exportVideo', 'Export video')}</h2></div>
 <div class="vs-export-scroll">
  <div class="vs-presets" role="radiogroup" aria-label="${label('fileFormat', 'Format')}">${cards}</div>
  <div class="vs-export-rows">
   ${row(label('colResolution', 'Resolution'), '<select data-export-size></select>')}
   ${row(label('exportQuality', 'Video quality'), `<select data-export-quality>${QUALITIES.map(([value, key, fallback]) => `<option value="${value}">${label(key, fallback)}</option>`).join('')}</select>`)}
   ${row(label('exportAudioBitrate', 'Audio quality'), `<select data-export-audio-bitrate>${BITRATES.map(value => `<option value="${value}">${parseInt(value, 10)} kbit/s</option>`).join('')}</select>`)}
   <div class="vs-export-row"><span id="vs-export-scope-${id}">${label('exportRange', 'Range')}</span><div class="vs-segmented" role="group" aria-labelledby="vs-export-scope-${id}"><button type="button" data-export-scope="whole" aria-pressed="true">${label('exportWhole', 'Whole project')}</button><button type="button" data-export-scope="range" aria-pressed="false">${label('exportInToOut', 'In to out')}</button></div></div>
   ${row(label('exportFileName', 'File name'), '<span class="vs-search vs-name-field"><input type="text" data-export-name maxlength="80" spellcheck="false" enterkeyhint="done"><span data-export-extension>.mp4</span></span>')}
   <label class="vs-export-row is-switch"><span>${label('exportLoudness', 'Normalise loudness')}<small>−14 LUFS</small></span><button type="button" class="vs-switch" role="switch" data-export-normalize aria-checked="false" aria-label="${label('exportLoudness', 'Normalise loudness')}, −14 LUFS"></button></label>
  </div>
 </div>
 <footer>
  <dl><div><dt>${label('length', 'Length')}</dt><dd data-export-length></dd></div><div><dt>${label('fileFormat', 'Format')}</dt><dd data-export-format></dd></div><div><dt>${label('exportSizeGuess', 'Size, estimated')}</dt><dd data-export-bytes></dd></div></dl>
  <button type="submit" class="vs-primary" data-export-start>${label('startExport', 'Start export')}</button>
  <p data-export-note></p>
 </footer>
</form>`;
    }
    function fillSizes(s, form) {
        const select = s.q('[data-export-size]'), list = offered(s), none = isSound(form), key = list.join() + none;
        if (select._vsKey !== key) {
            select._vsKey = key;
            const shapes = new Map();
            list.forEach(size => { const [w, h] = pairOf(size), id = P.ratioOf(w, h) || ''; if (!shapes.has(id)) shapes.set(id, []); shapes.get(id).push(size); });
            const options = sizes => sizes.map(size => `<option value="${size}">${sizeText(size)}</option>`).join('');
            select.innerHTML = (none ? `<option value="">${esc(s, tr(s, 'exportNoPicture', 'No picture'))}</option>` : '') + Array.from(shapes, ([id, sizes]) => {
                const shape = P.RATIOS.find(item => item.id === id);
                return shape ? `<optgroup label="${esc(s, tr(s, ...shape.name))}, ${id}">${options(sizes)}</optgroup>` : options(sizes);
            }).join('');
        }
        select.value = none ? '' : sizeOf(s, form);
        select.disabled = none;
    }
    function render(s) {
        const view = viewOf(s), body = s.q('[data-export-form]');
        if (!body || !s.project) return;
        const form = formOf(s), own = projectSize(s), sizes = offered(s), sound = isSound(form), range = marked(s);
        // Points that are set while this workspace is open mean the range; without two points there is none.
        const points = JSON.stringify([s.projectId, P.inOut(s)]);
        if (view.points && view.points !== points && view.points.startsWith(`["${s.projectId}"`) && range && !view.drag) form.scope = 'range';
        view.points = points;
        if (form.scope === 'range' && !range) form.scope = 'whole';
        if (form.size && !sizes.includes(form.size)) { form.size = ''; if (!sound) form.preset = 'project'; }

        PRESETS.forEach(([id, , size]) => {
            const card = body.querySelector(`[data-preset-card="${id}"]`), input = card.querySelector('input');
            card.hidden = !!size && !sizes.includes(size);
            input.checked = form.preset === id;
            if (id === 'sound') return;
            const [w, h] = pairOf(size || own), shape = w / h * 9 / 16, face = card.querySelector('canvas');
            card.querySelector('[data-preset-size]').textContent = sizeText(size || own);
            face.style.width = Math.min(1, shape) * 100 + '%';
            face.style.height = Math.min(1, 1 / shape) * 100 + '%';
        });
        fillSizes(s, form);
        // Without a picture there is no picture quality to choose.
        const quality = body.querySelector('[data-export-quality]');
        if (sound && !quality.querySelector('[value=""]')) quality.insertAdjacentHTML('afterbegin', `<option value="">${esc(s, tr(s, 'exportNoPicture', 'No picture'))}</option>`);
        else if (!sound && quality.querySelector('[value=""]')) quality.querySelector('[value=""]').remove();
        quality.value = sound ? '' : form.quality;
        quality.disabled = sound;
        body.querySelector('[data-export-audio-bitrate]').value = form.bitrate;
        body.querySelectorAll('[data-export-scope]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.exportScope === form.scope)));
        const ranged = body.querySelector('[data-export-scope="range"]'), hint = range ? '' : tr(s, 'exportRangeHint', 'Set the in point and the out point first');
        ranged.setAttribute('aria-disabled', String(!range));
        if (hint) ranged.dataset.tip = hint; else delete ranged.dataset.tip;
        body.querySelector('[data-export-normalize]').setAttribute('aria-checked', String(form.normalize));
        const field = body.querySelector('[data-export-name]'), wanted = defaultName(s, form);
        if (field !== document.activeElement) field.value = form.name == null ? wanted : form.name;
        field.placeholder = wanted;
        body.querySelector('[data-export-extension]').textContent = extension(form);
        renderFooter(s);
        renderStage(s, form);
        renderRange(s);
        paintSoon(s);
    }
    function renderFooter(s) {
        const form = formOf(s), span = spanOf(s, form), sound = isSound(form), [width, height] = pairOf(sizeOf(s, form)), seconds = window.VideoStudioTime.framesToSeconds(span.end - span.start, s.project);
        const text = (name, value) => { const el = s.q(`[data-export-${name}]`); if (el && el.textContent !== value) el.textContent = value; };
        text('length', I().formatTime(span.end - span.start, s.project));
        text('format', sound ? 'AAC, 48 kHz' : fill(tr(s, 'exportCodec', 'H.264, {{rate}} fps'), { rate: window.VideoStudioTime.rateLabel(s.project, P.uiLocale()).replace(/[^\d]+$/, '') }));
        text('bytes', estimateText(estimate({ audioOnly: sound, quality: form.quality, bitrate: form.bitrate, width, height, seconds, need: pictureNeed(s.jobs, s.project) })));
        const button = s.q('[data-export-start]'), gate = s.q('.vs-export-button'), starting = viewOf(s).starting, blocked = !gate || gate.disabled || !(span.end > span.start);
        if (!button) return;
        const reshaped = !sound && (width !== s.project.width || height !== s.project.height);
        const empty = tr(s, 'exportNeedsClip', 'Add a clip to the timeline before exporting.');
        button.disabled = blocked && !starting;
        button.setAttribute('aria-busy', String(starting));
        text('start', starting ? tr(s, 'exportStarting', 'Starting …') : tr(s, 'startExport', 'Start export'));
        text('note', blocked && !starting ? (s.readonly || span.end > span.start && gate && gate.title === tr(s, 'export', 'Export') ? tr(s, 'cmdNotNow', 'Not possible right now') : empty)
            : reshaped ? fill(tr(s, 'exportReshapes', 'The start changes the project to {{size}}. Undo brings the old size back.'), { size: sizeText(sizeOf(s, form)) })
                : tr(s, 'exportNote', 'The video is made on the server. Work can go on meanwhile.'));
    }

    // ---- The stage in the chosen shape ----------------------------------------------------------------------------------
    // P.previewProject(s) names the project the stage shows. In this workspace it is a copy in the size of the export, so that the
    // picture is the one that will come out; the project itself stays as it is.
    const views = new WeakMap();
    function viewOf(s) {
        let view = views.get(s);
        if (!view) { view = { shapes: new Map(), images: new Map(), shape: null, painted: '', starting: false, drag: null, points: '' }; views.set(s, view); }
        return view;
    }
    const here = s => s.workspace === 'export' && !!s.project;
    const shapeKey = ([w, h]) => (w / h).toFixed(3);
    // Sound only shows the project as it is.
    function stageShape(s) {
        const own = [s.project.width, s.project.height], form = formOf(s), size = isSound(form) || !form.size ? own : pairOf(form.size);
        return shapeKey(size) === shapeKey(own) ? own : size;
    }
    function reshape(s, project) {
        if (!project || !here(s)) return project;
        const [width, height] = viewOf(s).shape || stageShape(s);
        if (width === project.width && height === project.height) return project;
        // The picture in the header belongs to the project: it is never taken from another shape.
        s.posterAt = performance.now();
        return Object.assign({}, project, { width, height });
    }
    function hookPreview() {
        const other = P.previewProject;
        if (other && other.forExport) return;
        P.previewProject = Object.assign(s => reshape(s, other ? other(s) : s.project), { forExport: true });
    }
    function renderStage(s, form) {
        const mat = s.q('.vs-preview-mat'), [width, height] = stageShape(s), sound = s.q('[data-export-sound]'), lead = s.q('[data-monitor-lead]');
        if (mat) { mat.style.aspectRatio = `${width} / ${height}`; mat.style.setProperty('--vs-ar', String(width / height)); }
        if (sound) sound.hidden = !isSound(form);
        if (lead) {
            const name = lead.querySelector('[data-export-project]') || lead.appendChild(Object.assign(document.createElement('strong'), { className: 'vs-export-project' }));
            if (!name.dataset.exportProject) { lead.replaceChildren(name); name.dataset.exportProject = 'true'; }
            name.textContent = s.project.name || tr(s, 'untitled', 'Untitled project');
        }
    }
    function leave(s) {
        const lead = s.q('[data-export-project]'), sound = s.q('[data-export-sound]'), view = viewOf(s);
        window.clearInterval(view.watch); window.clearTimeout(view.still);
        view.watch = view.still = 0;
        if (view.drag) view.drag.cancel();
        if (view.keys) endKeys(s);
        if (lead) lead.remove();
        if (sound) sound.hidden = true;
        // The stage goes back to the project's own shape (the frame around it is set by the next render).
        if (s.project && s.preview && view.painted !== shapeKey([s.project.width, s.project.height])) s.preview.seek(s.frame);
        view.painted = '';
    }
    function enter(s) {
        const view = viewOf(s);
        view.points = '';
        view.sum = '';
        window.clearInterval(view.watch);
        // Thumbnails and waveforms arrive one after the other; the film and the waves are drawn again when there are more.
        view.watch = window.setInterval(() => { if (s.disposed || !here(s)) window.clearInterval(view.watch); else drawMedia(s); }, 500);
        if (s.preview) s.preview.seek(s.frame);
    }

    // ---- The pictures on the cards --------------------------------------------------------------------------------------
    function surface(canvas) {
        const ratio = Math.min(3, window.devicePixelRatio || 1), width = canvas.clientWidth, height = canvas.clientHeight;
        if (!width || !height) return null;
        const w = Math.round(width * ratio), h = Math.round(height * ratio);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const ctx = canvas.getContext('2d'), style = getComputedStyle(canvas);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, width, height);
        return { ctx, width, height, body: style.color, peak: style.borderTopColor };
    }
    // Draws the middle of a picture so that it fills the box.
    function cover(ctx, source, sw, sh, x, y, w, h) {
        const scale = Math.max(w / sw, h / sh), cw = w / scale, ch = h / scale;
        ctx.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
    }
    // A small copy of the stage, valid only in the task that painted it (the drawing buffer is not kept).
    function copyStage(s, view, key) {
        const stage = s.q('[data-preview]'), scale = Math.min(1, 640 / Math.max(stage.width, stage.height)), entry = view.shapes.get(key) || { canvas: document.createElement('canvas') };
        const width = Math.max(1, Math.round(stage.width * scale)), height = Math.max(1, Math.round(stage.height * scale));
        if (entry.canvas.width !== width || entry.canvas.height !== height) { entry.canvas.width = width; entry.canvas.height = height; }
        entry.canvas.getContext('2d').drawImage(stage, 0, 0, width, height);
        view.shapes.set(key, entry);
        return entry;
    }
    const probe = { ctx: null };
    // Eighty points of a picture: enough to see that it is another one.
    function sample(canvas, shape) {
        if (!probe.ctx) probe.ctx = Object.assign(document.createElement('canvas'), { width: 10, height: 8 }).getContext('2d', { willReadFrequently: true });
        const w = canvas.width, h = canvas.height, cut = shape ? Math.min(w, h * shape) : w, high = shape ? cut / shape : h;
        probe.ctx.drawImage(canvas, (w - cut) / 2, (h - high) / 2, cut, high, 0, 0, 10, 8);
        return probe.ctx.getImageData(0, 0, 10, 8).data;
    }
    const near = (a, b, limit) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length < limit; };
    // Every shape the cards need, without the one on the stage.
    function otherShapes(s, stage) {
        const list = new Map();
        PRESETS.forEach(([id, , size]) => { if (id === 'sound') return; const pair = size ? pairOf(size) : [s.project.width, s.project.height], key = shapeKey(pair); if (key !== stage) list.set(key, pair); });
        return list;
    }
    function drawFaces(s, live) {
        const view = viewOf(s);
        s.app.querySelectorAll('[data-preset-face]').forEach(canvas => {
            const preset = PRESETS.find(item => item[0] === canvas.dataset.presetFace);
            if (preset[0] === 'sound') return;
            const key = shapeKey(preset[2] ? pairOf(preset[2]) : [s.project.width, s.project.height]), entry = view.shapes.get(key), stage = view.shapes.get(view.painted);
            // During playback another shape follows only where it is nothing but the middle of the picture; else it stands still.
            const cropped = live && key !== view.painted && entry && entry.cropped === view.painted, source = cropped ? stage : entry || stage;
            if (!source || live && key !== view.painted && !cropped) return;
            const face = surface(canvas);
            if (face) cover(face.ctx, source.canvas, source.canvas.width, source.canvas.height, 0, 0, face.width, face.height);
        });
    }
    // The current frame in the other shapes, composed by the stage itself: text and overlays stand where they will be.
    function composeOthers(s) {
        const view = viewOf(s);
        view.still = 0;
        if (s.disposed || !here(s) || !s.preview || s.preview.isPlaying()) return;
        if (s.fieldGesture || view.drag) { composeLater(s); return; }
        const stage = view.shapes.get(view.painted);
        if (!stage) return;
        view.composing = true;
        try {
            otherShapes(s, view.painted).forEach((pair, key) => {
                view.shape = pair;
                s.preview.seek(s.frame);
                const entry = copyStage(s, view, key);
                entry.cropped = near(sample(entry.canvas), sample(stage.canvas, pair[0] / pair[1]), 7) ? view.painted : '';
            });
        } finally {
            view.shape = null;
            s.preview.seek(s.frame);
            view.composing = false;
        }
        view.composed = { key: composeKey(s), sample: stage.sample };
        drawFaces(s, false);
    }
    const composeKey = s => [s.projectId, s.frame, s.revision, projectSize(s), viewOf(s).painted].join('|');
    function composeLater(s) { const view = viewOf(s); window.clearTimeout(view.still); view.still = window.setTimeout(() => composeOthers(s), STILL_MS); }
    // After every paint of the stage. A paused picture is compared with the last one, so that a paint without a change (media that
    // report late) never starts the next round.
    function afterPaint(s) {
        const view = viewOf(s);
        if (view.composing || !here(s) || !s.preview) return;
        const playing = s.preview.isPlaying(), now = performance.now();
        if (playing && now - (view.at || 0) < LIVE_MS) return;
        view.at = now;
        view.painted = shapeKey(stageShape(s));
        const entry = copyStage(s, view, view.painted);
        drawFaces(s, playing);
        if (playing) { view.composed = null; return; }
        entry.sample = sample(entry.canvas);
        const last = view.composed;
        if (!last || last.key !== composeKey(s) || !last.sample || !near(last.sample, entry.sample, .4)) composeLater(s);
    }
    // The picture of an export in the queue: the frame it was started on, in its own shape.
    function pictureOf(s, width, height) {
        const view = viewOf(s), entry = view.shapes.get(shapeKey([width, height])) || view.shapes.get(view.painted);
        if (!entry || !here(s)) return '';
        const ratio = width / height, canvas = document.createElement('canvas');
        canvas.width = ratio >= 1 ? 240 : Math.round(240 * ratio); canvas.height = Math.round(canvas.width / ratio);
        try { cover(canvas.getContext('2d'), entry.canvas, entry.canvas.width, entry.canvas.height, 0, 0, canvas.width, canvas.height); return canvas.toDataURL('image/jpeg', .82); } catch (_) { return ''; }
    }

    function wavePicture(s) { const card = s.q('[data-preset-face="sound"]'); try { return card && card.width > 2 && here(s) ? card.toDataURL() : ''; } catch (_) { return ''; } }

    // ---- Film and waves -------------------------------------------------------------------------------------------------
    const loudness = value => (value <= 0.004 ? 0 : Math.pow(Math.min(1, (20 * Math.log10(value) + 48) / 48), 1.1));
    const assetOf = (s, clip) => (s.project.assets || []).find(asset => asset.id === clip.asset_id);
    // The tracks that are heard; a video's own sound is read only when nothing else sounds.
    function soundTracks(s) {
        const heard = kind => s.project.tracks.filter(track => !track.muted).map(track => track.clips.filter(clip => { const asset = !clip.disabled && assetOf(s, clip); return asset && asset.kind === kind && (kind === 'audio' || asset.has_audio); })).filter(clips => clips.length);
        const audio = heard('audio');
        return audio.length ? audio : heard('video');
    }
    // The loudest and the mean level of clips along the whole edit, one value for each column.
    function levels(s, clips, columns) {
        const total = enabledEnd(s.project) || 1, fps = window.VideoStudioTime.rate(s.project), top = new Float32Array(columns), mean = new Float32Array(columns);
        clips.forEach(clip => {
            const data = s.media.peaks(assetOf(s, clip));
            if (!data || !data.peaks.length) return;
            const gain = clamp(Number(clip.volume == null ? 1 : clip.volume), 0, 2), source = frame => (clip.offset + window.VideoStudioEffects.clipSource(clip, clamp(frame - clip.start, 0, clip.duration))) / fps * data.perSecond;
            for (let x = Math.max(0, Math.floor(clip.start / total * columns)), last = Math.min(columns, Math.ceil((clip.start + clip.duration) / total * columns)); x < last; x++) {
                const from = Math.floor(source(x / columns * total)), to = Math.max(from + 1, Math.floor(source((x + 1) / columns * total)));
                let high = 0, sum = 0;
                for (let i = from; i < to; i++) { const value = data.peaks[i] || 0; high = Math.max(high, value); sum += value; }
                top[x] = Math.max(top[x], high * gain); mean[x] = Math.max(mean[x], sum / (to - from) * gain * .5);
            }
        });
        return { top, mean };
    }
    function drawWave(face, wave, x, y, width, height) {
        const { ctx } = face, body = new Path2D(), peak = new Path2D(), middle = y + height / 2, step = width / wave.top.length;
        wave.top.forEach((value, i) => {
            const high = Math.max(1, loudness(value) * height), mean = Math.min(high, loudness(wave.mean[i]) * height);
            peak.rect(x + i * step, middle - high / 2, step, high);
            if (mean > 0) body.rect(x + i * step, middle - mean / 2, step, mean);
        });
        ctx.fillStyle = face.peak; ctx.fill(peak);
        ctx.fillStyle = face.body; ctx.fill(body);
    }
    // All tracks in one band. What sounds all the time (music, atmosphere) lies faintly behind what comes and goes (a voice).
    function drawMix(s, face, tracks, x, y, width, height) {
        const waves = tracks.map(clips => levels(s, clips, Math.max(8, Math.round(width)))), busy = wave => wave.mean.reduce((sum, value) => sum + (value > .01 ? 1 : 0), 0);
        waves.sort((a, b) => busy(b) - busy(a)).forEach((wave, i) => { face.ctx.globalAlpha = i === waves.length - 1 ? 1 : .42; drawWave(face, wave, x, y, width, height); });
        face.ctx.globalAlpha = 1;
    }
    // The clip of the main picture at a frame: the lowest video track that has one.
    function filmClip(s, frame) {
        for (const track of s.project.tracks) {
            if (track.kind === 'audio' || track.hidden) continue;
            const clip = track.clips.find(item => !item.disabled && !item.text && frame >= item.start && frame < item.start + item.duration), asset = clip && assetOf(s, clip);
            if (asset && (asset.kind === 'video' || asset.kind === 'image') && !window.VideoStudioMedia.isArtwork(asset)) return { clip, asset };
        }
        return null;
    }
    function imageOf(s, url) {
        const images = viewOf(s).images;
        let image = images.get(url);
        if (!image) { image = new Image(); images.set(url, image); if (images.size > 160) images.delete(images.keys().next().value); image.src = url; }
        return image.complete && image.naturalWidth ? image : null;
    }
    // Whole tiles side by side; each shows its own moment of the edit.
    function filmTiles(s, width) {
        const total = enabledEnd(s.project), count = Math.max(1, Math.ceil(width / FILM_TILE)), fps = window.VideoStudioTime.rate(s.project);
        return Array.from({ length: count }, (_, i) => {
            const frame = Math.floor((i + .5) / count * total), found = filmClip(s, frame);
            const thumb = found && window.VideoStudioMedia.pickThumb(s.media.thumbs(found.asset), (found.clip.offset + window.VideoStudioEffects.clipSource(found.clip, frame - found.clip.start)) / fps);
            return thumb ? { url: thumb.url, image: imageOf(s, thumb.url) } : null;
        });
    }
    // Draws the film or the waves when something about them is new: the edit, the size, or media that have arrived.
    function drawMedia(s) {
        if (!here(s) || !s.media) return;
        const view = viewOf(s), form = formOf(s), canvas = s.q('[data-range-canvas]'), card = s.q('[data-preset-face="sound"]'), width = canvas ? canvas.clientWidth : 0;
        if (!width) return;
        const sound = isSound(form), tracks = soundTracks(s), tiles = sound ? [] : filmTiles(s, width);
        const waves = tracks.map(clips => clips.map(clip => { const data = s.media.peaks(assetOf(s, clip)); return data ? data.peaks.length : 0; }).join()).join('/');
        canvas.classList.toggle('is-sound', sound);
        const sum = [s.projectId, s.revision, sound, width, canvas.clientHeight, card && card.clientWidth, window.devicePixelRatio, waves, getComputedStyle(canvas).color, tiles.map(tile => (tile ? tile.url + !!tile.image : '')).join()].join('|');
        if (sum !== view.sum) {
            view.sum = sum;
            const film = surface(canvas), small = card && surface(card);
            if (film && sound) drawMix(s, film, tracks, 0, 4, width, film.height - 8);
            else if (film) tiles.forEach((tile, i) => { const x = Math.round(i / tiles.length * width), next = Math.round((i + 1) / tiles.length * width); if (tile && tile.image) cover(film.ctx, tile.image, tile.image.naturalWidth, tile.image.naturalHeight, x, 0, next - x, film.height); });
            if (small) drawMix(s, small, tracks, 6, small.height * .12, small.width - 12, small.height * .76);
            const stage = sound && surface(s.q('[data-export-sound] canvas'));
            if (stage && tracks.length) {
                const gap = Math.min(20, stage.height * .04), high = Math.min(stage.height * .22, (stage.height * .8 - gap * (tracks.length - 1)) / tracks.length), top = (stage.height - high * tracks.length - gap * (tracks.length - 1)) / 2;
                tracks.forEach((clips, i) => { const y = top + i * (high + gap); stage.ctx.fillStyle = 'rgba(255, 255, 255, .07)'; stage.ctx.fillRect(0, y + high / 2 - .5, stage.width, 1); drawWave(stage, levels(s, clips, Math.round(stage.width)), 0, y, stage.width, high); });
            }
        }
        drawQueueFaces(s);
    }
    // The pictures of the queue: the frame an export was started on; one from an earlier session gets a picture out of its own file.
    function drawQueueFaces(s) {
        if (!here(s) || !s.media) return;
        s.app.querySelectorAll('[data-queue-face]').forEach(pic => {
            if (pic._vsFace) return;
            const id = pic.dataset.queueFace, job = s.jobs.find(item => item.id === id), result = job && job.result || {}, sound = pic.classList.contains('is-sound');
            // The icon stands there until there is a picture, and for good when the file cannot be read.
            const drawn = () => { pic._vsFace = true; pic.classList.add('has-face'); };
            const show = url => { const image = new Image(); image.alt = ''; image.src = url; pic.prepend(image); drawn(); };
            const kept = s.exportFaces.get(id), url = job && job.status === 'succeeded' && job.artifact ? P.safeSameOrigin(job.artifact.download_url) : '';
            if (kept) { show(kept); return; }
            if (!url) return;
            const file = { id: 'export:' + id, media_url: url, width: result.width, height: result.height, duration_frames: result.duration_frames || 0 };
            if (sound) {
                const data = s.media.peaks(Object.assign(file, { kind: 'audio' })), face = data && data.peaks.length && surface(pic.querySelector('canvas'));
                if (!face) return;
                const columns = Math.round(face.width - 8), wave = { top: new Float32Array(columns), mean: new Float32Array(columns) };
                for (let x = 0; x < columns; x++) {
                    const from = Math.floor(x / columns * data.peaks.length), to = Math.max(from + 1, Math.floor((x + 1) / columns * data.peaks.length));
                    let sum = 0;
                    for (let i = from; i < to; i++) { wave.top[x] = Math.max(wave.top[x], data.peaks[i] || 0); sum += data.peaks[i] || 0; }
                    wave.mean[x] = sum / (to - from) * .5;
                }
                drawWave(face, wave, 4, face.height * .14, columns, face.height * .72);
                drawn();
                return;
            }
            // From the middle of the video: many begin with black.
            const list = s.media.thumbs(Object.assign(file, { kind: 'video' }));
            if (list.length) pic._vsSince = pic._vsSince || performance.now();
            if (list.length > 4 || list.length && performance.now() - pic._vsSince > 6000) show(list[Math.min(4, list.length - 1)].url);
        });
    }
    function paintSoon(s) {
        const view = viewOf(s);
        if (view.frame) return;
        view.frame = requestAnimationFrame(() => { view.frame = 0; if (!s.disposed && here(s)) { drawFaces(s, s.preview && s.preview.isPlaying()); drawMedia(s); } });
    }

    // ---- The range ------------------------------------------------------------------------------------------------------
    function rangeMarkup(s, label) {
        const grip = (which, key, fallback) => `<b data-range-grip="${which}" role="slider" tabindex="0" aria-label="${label(key, fallback)}" data-tip="${label(key, fallback)}" data-keys="${which === 'in' ? 'I' : 'O'}"></b>`;
        return `<section class="vs-export-range" data-region="exportRange" data-ws="export" aria-label="${label('exportRange', 'Range')}">
 <div class="vs-export-film" data-range-film><canvas class="vs-export-wave" data-range-canvas aria-hidden="true"></canvas><i class="vs-film-dim" data-dim="start"></i><i class="vs-film-dim" data-dim="end"></i><i class="vs-film-mark" data-range-mark hidden></i><div class="vs-film-window" data-range-window>${grip('in', 'exportIn', 'In point')}${grip('out', 'exportOut', 'Out point')}</div><i class="vs-film-needle" data-range-needle></i></div>
 <div class="vs-film-facts"><span data-range-from></span><strong data-range-length></strong><span data-range-to></span></div>
</section>`;
    }
    const share = (s, frame) => clamp(frame / (enabledEnd(s.project) || 1), 0, 1) * 100;
    function lengthText(s, frames) {
        const seconds = window.VideoStudioTime.framesToSeconds(frames, s.project);
        return seconds < 600 ? seconds.toLocaleString(P.uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s' : window.VideoStudioTime.clockSeconds(seconds);
    }
    function renderRange(s) {
        const film = s.q('[data-range-film]');
        if (!film) return;
        const { start, end } = spanOf(s, formOf(s)), points = P.inOut(s), from = share(s, start), to = share(s, end), time = frame => I().formatTime(frame, s.project);
        film.querySelector('[data-dim="start"]').style.width = from + '%';
        film.querySelector('[data-dim="end"]').style.width = 100 - to + '%';
        Object.assign(film.querySelector('[data-range-window]').style, { left: from + '%', right: 100 - to + '%' });
        // One point alone is no range yet; a thin line says that it is there.
        const mark = film.querySelector('[data-range-mark]'), alone = (points.in == null) !== (points.out == null) ? (points.in == null ? points.out : points.in) : null;
        mark.hidden = alone == null;
        if (alone != null) mark.style.left = share(s, alone) + '%';
        [['in', start, 0, Math.max(0, end - 1)], ['out', end, start + 1, enabledEnd(s.project)]].forEach(([which, now, low, high]) => {
            const grip = film.querySelector(`[data-range-grip="${which}"]`);
            [['aria-valuemin', low], ['aria-valuemax', high], ['aria-valuenow', now], ['aria-valuetext', time(now)], ['aria-disabled', !!s.readonly]].forEach(([name, value]) => grip.setAttribute(name, String(value)));
        });
        s.q('[data-range-from]').textContent = fill(tr(s, 'exportFrom', 'From {{time}}'), { time: time(start) });
        s.q('[data-range-length]').textContent = lengthText(s, end - start);
        s.q('[data-range-to]').textContent = fill(tr(s, 'exportTo', 'To {{time}}'), { time: time(end) });
        moveNeedle(s);
    }
    function moveNeedle(s) {
        if (!here(s)) return;
        const at = share(s, s.frame) + '%', needle = s.q('[data-range-needle]'), line = s.q('[data-export-sound] i');
        if (needle) needle.style.left = at;
        if (line) line.style.left = at;
    }
    // One pull or one held key is one undo step. The first change of a grip sets both points and chooses the range.
    function moveGrip(s, gesture, which, frame, least) {
        const form = formOf(s), { start, end } = spanOf(s, form), length = enabledEnd(s.project);
        const next = which === 'in' ? { start: clamp(frame, 0, Math.max(0, end - least)), end } : { start, end: clamp(frame, Math.min(length, start + least), length) };
        if (next.start === start && next.end === end && form.scope === 'range') return;
        s.frame = which === 'in' ? next.start : Math.max(0, next.end - 1);
        if (!gesture.live(project => { project.in_point = next.start; project.out_point = next.end; return true; })) return;
        form.scope = 'range';
        const view = viewOf(s);
        view.points = JSON.stringify([s.projectId, P.inOut(s)]);
        markScope(s);
        renderRange(s);
        renderFooter(s);
    }
    function markScope(s) {
        const form = formOf(s);
        s.app.querySelectorAll('[data-export-scope]').forEach(button => { button.setAttribute('aria-pressed', String(button.dataset.exportScope === form.scope)); if (button.dataset.exportScope === 'range') { button.setAttribute('aria-disabled', String(!marked(s))); if (marked(s)) delete button.dataset.tip; } });
    }
    function onFilmDown(s, event) {
        const film = s.q('[data-range-film]'), grip = event.target.closest('[data-range-grip]'), which = grip ? grip.dataset.rangeGrip : '', view = viewOf(s);
        if (event.button || !s.project || view.drag || !enabledEnd(s.project)) return;
        if (which && P.refuse(s)) return;
        if (view.keys) endKeys(s);
        const box = film.getBoundingClientRect(), length = enabledEnd(s.project), frameAt = x => Math.round(clamp((x - box.left) / box.width, 0, 1) * length);
        const span = spanOf(s, formOf(s)), scope = formOf(s).scope, held = which ? event.clientX - box.left - (which === 'in' ? span.start : span.end) / length * box.width : 0;
        const gesture = which ? P.gesture(s) : null, least = Math.max(1, Math.round(window.VideoStudioTime.rate(s.project) / 2)), abort = new AbortController(), listen = { signal: abort.signal };
        let moved = false;
        const move = x => { if (which) moveGrip(s, gesture, which, frameAt(x - held), Math.min(least, length)); else s.preview.seek(frameAt(x)); };
        const end = keep => {
            if (view.drag !== drag) return;
            view.drag = null;
            abort.abort();
            s.app.classList.remove('is-scrubbing');
            if (which && moved && keep) gesture.commit();
            else if (which && moved) { gesture.cancel(); formOf(s).scope = scope; }
            if (!s.disposed && s.project && here(s)) { view.points = JSON.stringify([s.projectId, P.inOut(s)]); render(s); composeLater(s); }
        };
        const drag = view.drag = { cancel: () => end(false) };
        if (s.preview.isPlaying()) s.preview.pause();
        event.preventDefault();
        if (which) grip.focus({ preventScroll: true }); else s.app.focus({ preventScroll: true });
        s.app.classList.add('is-scrubbing');
        film.setPointerCapture(event.pointerId);
        film.addEventListener('pointermove', next => { if (moved || !which || Math.abs(next.clientX - event.clientX) > 1) { moved = true; move(next.clientX); } }, listen);
        film.addEventListener('pointerup', () => end(true), listen);
        ['pointercancel', 'lostpointercapture'].forEach(type => film.addEventListener(type, () => end(type === 'lostpointercapture'), listen));
        if (!which) move(event.clientX);
    }
    // Arrow keys on a grip; Home and End go to the ends of the edit.
    function onGripKey(s, event, which) {
        const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }, step = steps[event.key];
        if (!step && event.key !== 'Home' && event.key !== 'End') return false;
        event.preventDefault();
        if (P.refuse(s)) return true;
        const view = viewOf(s), span = spanOf(s, formOf(s)), now = which === 'in' ? span.start : span.end;
        if (s.preview.isPlaying()) s.preview.pause();
        if (!view.keys) view.keys = P.gesture(s);
        moveGrip(s, view.keys, which, event.key === 'Home' ? 0 : event.key === 'End' ? enabledEnd(s.project) : now + step * (event.shiftKey ? 10 : 1), 1);
        return true;
    }
    function endKeys(s) {
        const view = viewOf(s), gesture = view.keys;
        view.keys = null;
        if (gesture) gesture.commit();
        if (!s.disposed && s.project && here(s)) render(s);
    }

    // ---- Wiring ---------------------------------------------------------------------------------------------------------
    function mount(s) {
        const body = s.q('[data-export-form]'), mat = s.q('.vs-preview-mat'), signal = s.abort.signal;
        hookPreview();
        if (mat && !s.q('[data-export-sound]')) mat.insertAdjacentHTML('beforeend', '<div class="vs-export-sound" data-export-sound aria-hidden="true" hidden><span><canvas></canvas><i></i></span></div>');
        if (!body) return;
        body.addEventListener('submit', event => { event.preventDefault(); submit(s); }, { signal });
        body.addEventListener('change', event => {
            const target = event.target, form = formOf(s);
            if (target.matches('[data-export-preset]')) choosePreset(s, target.value);
            else if (target.matches('[data-export-size]')) chooseSize(s, target.value);
            else if (target.matches('[data-export-quality]')) { form.quality = target.value; render(s); }
            else if (target.matches('[data-export-audio-bitrate]')) { form.bitrate = target.value; render(s); }
        }, { signal });
        body.addEventListener('input', event => { if (event.target.matches('[data-export-name]')) formOf(s).name = event.target.value; }, { signal });
        // An empty name is the name of the project again; characters no file name can have are taken out.
        body.addEventListener('focusout', event => {
            if (!event.target.matches('[data-export-name]') || !s.project) return;
            const form = formOf(s), typed = clean(form.name);
            form.name = typed && typed !== defaultName(s, form) ? typed : null;
            event.target.value = form.name == null ? defaultName(s, form) : form.name;
        }, { signal });
        body.addEventListener('click', event => {
            const scope = event.target.closest('[data-export-scope]');
            if (scope) chooseScope(s, scope.dataset.exportScope);
            else if (event.target.closest('[data-export-normalize]')) { const form = formOf(s); form.normalize = !form.normalize; render(s); }
        }, { signal });
        const film = s.q('[data-range-film]');
        if (film) {
            film.addEventListener('pointerdown', event => onFilmDown(s, event), { signal });
            film.addEventListener('keyup', event => { if (viewOf(s).keys && event.target.closest('[data-range-grip]')) endKeys(s); }, { signal });
            film.addEventListener('focusout', () => { if (viewOf(s).keys) endKeys(s); }, { signal });
        }
    }
    // The cards are one group of radio buttons; up and down go to the card above and below. The other keys stay with the editor: a card takes no text.
    function onKeyFirst(s, event) {
        const target = event.target, view = viewOf(s);
        if (!here(s) || typeof target.closest !== 'function') return false;
        if (event.key === 'Escape' && view.drag) { event.preventDefault(); view.drag.cancel(); return true; }
        const grip = target.closest('[data-range-grip]');
        if (grip && !event.ctrlKey && !event.metaKey && !event.altKey) return onGripKey(s, event, grip.dataset.rangeGrip);
        // Enter in the name ends the typing; only the button starts an export.
        if (target.matches('[data-export-name]')) {
            if (event.key === 'Escape') formOf(s).name = null;
            if (event.key !== 'Enter' && event.key !== 'Escape' || event.isComposing) return false;
            event.preventDefault();
            target.blur();
            s.app.focus({ preventScroll: true });
            render(s);
            return true;
        }
        if (!target.matches('[data-export-preset]') || event.ctrlKey || event.metaKey || event.altKey) return false;
        const inputs = Array.from(s.app.querySelectorAll('[data-export-preset]')).filter(input => !input.closest('[hidden]')), at = inputs.indexOf(target), line = input => Math.round(input.getBoundingClientRect().top);
        const columns = inputs.filter(input => line(input) === line(inputs[0])).length, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
        if (step || event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            const next = inputs[event.key === 'Home' ? 0 : event.key === 'End' ? inputs.length - 1 : at + step];
            if (next) { next.focus({ preventScroll: true }); next.closest('.vs-preset').scrollIntoView({ block: 'nearest' }); choosePreset(s, next.value); }
            return true;
        }
        if (event.code === 'Space') { if (target.checked) { event.preventDefault(); P.togglePlay(s); } return true; }
        return !!P.handleNavKeys && P.handleNavKeys(s, event);
    }
    // Every way to the export ends here.
    function openExport(s) { return P.setWorkspace(s, 'export'); }

    P.regions = P.regions || {};
    P.regions.exportForm = { ws: 'export', markup, mount, render };
    P.regions.exportRange = { ws: 'export', markup: rangeMarkup };
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    (P.onPaint = P.onPaint || []).push(afterPaint);
    (P.onFrame = P.onFrame || []).push(moveNeedle);
    (P.onLayout = P.onLayout || []).push(s => { if (here(s)) paintSoon(s); });
    (P.onPlay = P.onPlay || []).push((s, playing) => { if (!playing && here(s)) composeLater(s); });
    (P.onWorkspace = P.onWorkspace || []).push((s, next, previous) => { if (next === 'export') enter(s); else if (previous === 'export') leave(s); });
    (P.onDispose = P.onDispose || []).push(s => { const view = viewOf(s); window.clearInterval(view.watch); window.clearTimeout(view.still); cancelAnimationFrame(view.frame); });
    (P.commands = P.commands || []).push({
        id: 'export-start', group: 'workspace', icon: 'deliver', label: ['startExport', 'Start export'], keys: '', ws: 'export', words: 'rendern ausgabe mp4',
        enabled: s => { const button = s.q('[data-export-start]'); return !!button && !button.disabled; }, run: s => { submit(s); }
    });
    Object.assign(P, { openExport, startExport, estimateExport: estimate, pictureNeed, drawQueueFaces });
})();

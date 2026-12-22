(function () {
    'use strict';

    // The viewer: the monitor bar, stage and transport markup, the preview transform box, the persistent preview notice
    // and the on-canvas crop handles.
    const P = window.VideoStudioParts;
    const I = (...args) => P.I(...args);
    const T = (...args) => P.T(...args);
    const boxAt = (...args) => P.boxAt(...args);
    const clamp = (...args) => P.clamp(...args);
    const esc = (...args) => P.esc(...args);
    const hydrateProject = (...args) => P.hydrateProject(...args);
    const icon = (...args) => P.icon(...args);
    const liveValues = (...args) => P.liveValues(...args);
    const recordChange = (...args) => P.recordChange(...args);
    const refreshProject = (...args) => P.refreshProject(...args);
    const renderUI = (...args) => P.renderUI(...args);
    const selectedClip = (...args) => P.selectedClip(...args);
    const setInspectorOpen = (...args) => P.setInspectorOpen(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const snapshot = (...args) => P.snapshot(...args);
    const touchedBox = (...args) => P.touchedBox(...args);
    const tr = (...args) => P.tr(...args);

    // The viewer column; the layout (video-studio-layout.js) wraps it. The scopes add their toggle and dock (video-studio-scopes.js).
    function viewerMarkup(s, label) {
        const key = name => esc(s, tr(s, 'key' + name, name));
        const slot = name => P.slot(s, name);
        const button = (action, name, size, text, title, more) => `<button type="button" class="vs-icon-button" data-action="${action}" aria-label="${text}" title="${title || text}"${more || ''}>${icon(name, size)}</button>`;
        const qualities = ['auto', 'full', 'half', 'quarter'].map(q => `<option value="${q}">${label('quality_' + q, q)}</option>`).join('');
        return `<div class="vs-monitor-bar">
   <div class="vs-stage-switch vs-text-tabs" data-stage-switch data-ws="edit" role="group" aria-label="${label('monitor', 'Monitor')}"><button type="button" data-stage-mode="source" aria-pressed="false">${label('sourceMonitor', 'Source')}</button><button type="button" data-stage-mode="timeline" aria-pressed="true">${label('programMonitor', 'Program')}</button></div>
   <div class="vs-monitor-lead" data-monitor-lead data-ws="colour export"></div>
   <div class="vs-monitor-tools" data-stage="timeline">
    <button type="button" class="vs-button is-dense vs-before" data-action="before" aria-pressed="false" data-ws="colour" title="${label('beforeHint', 'Show the picture without colour correction: hold or click')} (#)">${label('before', 'Before')}</button>
    <button type="button" class="vs-icon-button is-dense vs-toggle" data-action="split-view" aria-pressed="false" data-ws="colour" aria-label="${label('splitView', 'Split picture: before and after')}" title="${label('splitView', 'Split picture: before and after')}">${icon('splitView', 18)}</button>
    <label class="vs-format vs-pick" data-ws="edit" title="${label('projectFormat', 'Format of the project')}"><select data-canvas aria-label="${label('format', 'Format')}"></select></label>
    <label class="vs-quality vs-pick" title="${label('previewQuality', 'Preview quality')}"><select data-preview-quality aria-label="${label('previewQuality', 'Preview quality')}">${qualities}</select></label>
    <button type="button" class="vs-icon-button is-dense" data-action="view-menu" aria-haspopup="menu" aria-label="${label('viewMenu', 'View: guides, safe area, scopes')}" title="${label('viewMenu', 'View: guides, safe area, scopes')}">${icon('view', 18)}</button>
    <button type="button" class="vs-icon-button is-dense" data-action="fullscreen" aria-label="${label('fullscreen', 'Full screen preview')}" title="${label('fullscreen', 'Full screen preview')}">${icon('fullscreen', 18)}</button>
    <button type="button" class="vs-icon-button is-dense vs-drawer-button" data-action="toggle-inspector" data-ws="edit" aria-controls="vs-inspector-${esc(s, s.id)}" aria-expanded="false" aria-label="${label('inspector', 'Inspector')}" title="${label('inspector', 'Inspector')}">${icon('panelRight', 18)}</button>
   </div>
  </div>
  <div class="vs-stage-row">
   <div class="vs-preview-stage" data-stage="timeline"><div class="vs-preview-mat"><canvas data-preview width="1280" height="720" aria-label="${label('preview', 'Preview')}"></canvas><canvas class="vs-compare" data-compare aria-hidden="true" hidden></canvas><div class="vs-stage-guides" data-stage-guides aria-hidden="true" hidden><i class="is-safe"></i><i class="is-title"></i><i class="is-cx" data-guide-cx></i><i class="is-cy" data-guide-cy></i></div><div class="vs-preview-notice" data-preview-notice role="status" hidden></div><div class="vs-preview-empty" data-preview-empty hidden></div><div class="vs-transform" data-transform hidden><span class="vs-handle" data-handle="nw"></span><span class="vs-handle" data-handle="ne"></span><span class="vs-handle" data-handle="sw"></span><span class="vs-handle" data-handle="se"></span></div><div class="vs-range-overlay" data-range-overlay role="region" aria-label="${label('job_range_render', 'Range check')}" hidden></div></div></div>
  </div>
  ${slot('exportRange')}
  ${slot('source')}
  <div class="vs-transport" data-stage="timeline">
   <div class="vs-transport-left"><div class="vs-time" aria-live="off"><button type="button" class="vs-time-button" data-action="goto-time" title="${label('goToTitle', 'Go to timecode')} (${key('Ctrl')}+G)"><span class="vs-time-current" data-time>0:00.00</span><span class="vs-sr-only"> – ${label('goToTitle', 'Go to timecode')}</span></button><span class="vs-timecode" data-transport-time>/ 0:00.00</span></div><canvas class="vs-jog" data-jog role="slider" tabindex="0" width="264" height="44" aria-label="${label('jogLabel', 'Move frame by frame')}" aria-valuemin="0" aria-valuenow="0"></canvas></div>
   <div class="vs-transport-buttons">${button('seek-start', 'toStart', 20, label('toStart', 'To start'), `${label('toStart', 'To start')} (${key('Home')})`)}${button('step-back', 'frameBack', 20, label('previousFrame', 'Previous frame'), `${label('previousFrame', 'Previous frame')} (←)`)}<button type="button" class="vs-play" data-action="play" aria-label="${label('play', 'Play')}" title="${label('play', 'Play')} (${key('Space')})">${icon('play', 20)}</button>${button('step-forward', 'frameForward', 20, label('nextFrame', 'Next frame'), `${label('nextFrame', 'Next frame')} (→)`)}${button('seek-end', 'toEnd', 20, label('toEnd', 'To end'), `${label('toEnd', 'To end')} (${key('End')})`)}</div>
   <div class="vs-transport-right"><div class="vs-mark-buttons">${button('mark-in', 'markIn', 20, label('markIn', 'In'), `${label('markIn', 'In')} (I)`)}${button('mark-out', 'markOut', 20, label('markOut', 'Out'), `${label('markOut', 'Out')} (O)`)}<button type="button" class="vs-icon-button" data-action="loop" aria-pressed="false" aria-label="${label('loop', 'Loop')}" title="${label('loopHint', 'Play from in to out, or the whole timeline, repeatedly')}">${icon('loop', 20)}</button>${button('add-marker', 'marker', 20, label('addMarker', 'Add marker'), `${label('addMarker', 'Add marker')} (M)`)}</div>${button('range-render', 'rangeRender', 20, label('rangeRender', 'Render range exactly'), '', ' disabled')}</div>
  </div>
  ${slot('filmstrip')}`;
    }
    // Direct manipulation: the selected visual clip gets a box over the preview canvas.
    function transformTarget(s) {
        if (s.stageMode === 'source') return null;
        const found = selectedClip(s);
        if (!found || s.readonly || found.track.locked || found.track.hidden || found.track.kind === 'audio') return null;
        const clip = found.clip;
        if (s.frame < clip.start || s.frame >= clip.start + clip.duration) return null;
        return found;
    }
    function updateTransform(s) {
        const box = s.q('[data-transform]');
        if (!box) return;
        // Crop mode (2c) and mask mode (2d, video-studio-mask.js) show their overlay instead of the transform box.
        updateCropBox(s);
        if (P.updateMaskBox) P.updateMaskBox(s);
        const found = s.project && !s.q('.vs-no-project') && !s.cropMode && !s.maskMode ? transformTarget(s) : null;
        box.hidden = !found;
        if (!found) return;
        // The box at the playhead, keyframes included.
        const st = window.VideoStudioEffects.clipState(found.clip, s.frame, s.project);
        box.style.left = st.x * 100 + '%'; box.style.top = st.y * 100 + '%';
        box.style.width = st.width * 100 + '%'; box.style.height = st.height * 100 + '%';
        box.style.transform = st.rotation ? `rotate(${st.rotation}deg)` : '';
        box.title = tr(s, 'dragToMove', 'Drag to move, corners to resize');
    }
    // The persistent preview notice (index §4.5). It is a status line inside the mat, not a toast:
    // - the 2D painter cannot show effects, blend modes, masks or keying;
    // - a transition shader that failed shows as a cut;
    // - an effect shader that failed is skipped, and its input passes through.
    // A transition failure takes precedence over an effect failure.
    function syncPreviewNotice(s) {
        const notice = s.q('[data-preview-notice]');
        if (!notice) return;
        const preview = s.preview;
        const kind = s.project && preview && typeof preview.painterKind === 'function' ? preview.painterKind() : '';
        const failed = kind === 'gl' && typeof preview.failedPrograms === 'function' ? preview.failedPrograms() : [];
        const text = kind === '2d' ? tr(s, 'previewFallback', 'Simple preview: effects, blend modes, masks and keying are not shown here.')
            : failed.some(item => item.kind === 'transition') ? tr(s, 'previewTransitionFallback', 'A transition cannot be drawn in this preview and shows as a cut. The export is not affected.')
                : failed.some(item => item.kind === 'effect') ? tr(s, 'previewEffectFallback', 'An effect cannot be drawn in this preview and is skipped here. The export is not affected.') : '';
        if (notice.textContent !== text) notice.textContent = text;
        notice.hidden = !text;
    }
    function wireTransform(s) {
        const box = s.q('[data-transform]'), mat = s.q('.vs-preview-mat'), signal = s.abort.signal;
        let gesture = null;
        box.addEventListener('pointerdown', event => {
            const found = transformTarget(s);
            if (!found || event.button !== 0 || s.timelineDragging) return;
            const rect = mat.getBoundingClientRect();
            const clip = found.clip;
            gesture = { clipId: clip.id, handle: event.target.closest('[data-handle]')?.dataset.handle || '', x: event.clientX, y: event.clientY, w: rect.width, h: rect.height, box: boxAt(s, clip), before: snapshot(s), epoch: s.projectEpoch, projectId: s.projectId };
            s.timelineDragging = true; s.transformDrag = true;
            clearTimeout(s.autosaveTimer);
            try { box.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            box.classList.add('is-dragging');
            event.preventDefault(); event.stopPropagation();
        }, { signal });
        box.addEventListener('pointermove', event => {
            if (!gesture) return;
            const found = T().clipFor(s.project, gesture.clipId);
            if (!found || gesture.epoch !== s.projectEpoch) return;
            const dx = (event.clientX - gesture.x) / gesture.w, dy = (event.clientY - gesture.y) / gesture.h, b = gesture.box;
            let next, snapX = false, snapY = false;
            if (!gesture.handle) {
                let nx = b.x + dx, ny = b.y + dy;
                if (!event.altKey) {
                    if (Math.abs((nx + b.width / 2) - 0.5) <= 0.015) { nx = 0.5 - b.width / 2; snapX = true; }
                    if (Math.abs((ny + b.height / 2) - 0.5) <= 0.015) { ny = 0.5 - b.height / 2; snapY = true; }
                }
                next = I().clampBox({ x: nx, y: ny, width: b.width, height: b.height });
            } else {
                const east = gesture.handle.includes('e'), south = gesture.handle.includes('s');
                const ratio = b.height / b.width;
                let width = clamp(b.width + (east ? dx : -dx), 0.03, 1);
                const maxWidth = Math.min(east ? 1 - b.x : b.x + b.width, (south ? 1 - b.y : b.y + b.height) / ratio);
                width = Math.min(width, maxWidth);
                const height = width * ratio;
                next = I().clampBox({ x: east ? b.x : b.x + b.width - width, y: south ? b.y : b.y + b.height - height, width, height });
            }
            const guides = s.q('[data-stage-guides]');
            if (guides) {
                guides.hidden = !s.safeGuides && !snapX && !snapY;
                guides.querySelector('[data-guide-cx]')?.classList.toggle('is-snap', snapX);
                guides.querySelector('[data-guide-cy]')?.classList.toggle('is-snap', snapY);
            }
            liveValues(s, found, touchedBox(gesture, gesture.box, next), gesture);
            s.preview.seek(s.frame);
            updateTransform(s);
        }, { signal });
        const finish = event => {
            if (!gesture) return;
            const { before, epoch, projectId } = gesture;
            gesture = null;
            s.timelineDragging = false; s.transformDrag = false;
            box.classList.remove('is-dragging');
            const guides = s.q('[data-stage-guides]');
            if (guides) {
                guides.hidden = !s.safeGuides;
                guides.querySelector('[data-guide-cx]')?.classList.remove('is-snap');
                guides.querySelector('[data-guide-cy]')?.classList.remove('is-snap');
            }
            if (epoch !== s.projectEpoch || projectId !== s.projectId) return;
            if (event.type === 'pointercancel') { s.project = hydrateProject(s, before); renderUI(s); }
            else if (JSON.stringify(before) !== JSON.stringify(s.project)) recordChange(s, 'transform', before);
            P.retryArtwork(s);
            // pointerdown paused the autosave; a click without movement must not leave edits unsaved.
            if (s.dirty && !s.conflict) P.queueAutosave(s);
            if (s.pendingRefresh) { s.pendingRefresh = false; refreshProject(s).catch(() => {}); }
        };
        box.addEventListener('pointerup', finish, { signal });
        box.addEventListener('pointercancel', finish, { signal });
        box.addEventListener('lostpointercapture', () => { if (gesture) finish({ type: 'pointercancel' }); }, { signal });
        window.addEventListener('blur', () => { if (gesture) finish({ type: 'pointercancel' }); }, { signal });
        // Clicking the picture selects the front-most visible clip under the pointer.
        mat.addEventListener('click', event => {
            if (event.target.closest('[data-transform],[data-no-project],button') || !s.project) return;
            const rect = mat.getBoundingClientRect();
            const px = (event.clientX - rect.left) / rect.width, py = (event.clientY - rect.top) / rect.height;
            const hit = I().displayTracks(s.project.tracks).filter(track => track.kind !== 'audio' && !track.hidden).flatMap(track => track.clips.filter(clip => {
                if (s.frame < clip.start || s.frame >= clip.start + clip.duration) return false;
                const st = window.VideoStudioEffects.clipState(clip, s.frame, s.project);
                return px >= st.x && px <= st.x + st.width && py >= st.y && py <= st.y + st.height;
            }))[0];
            if ((hit ? hit.id : '') === s.selectedClipId) return;
            s.timelineOptions.onSelect(hit ? hit.id : '');
            T().render(s.q('[data-timeline]'), s.timelineOptions);
        }, { signal });
    }

    // ---- On-canvas crop handles (2c, spec §8.1) ---------------------------------------------------------------------
    // P.setCropMode(s, on) swaps the transform box for the crop overlay [data-crop-box]. P.wireCropBox builds it once in
    // .vs-preview-mat; P.updateCropBox (called by updateTransform) keeps it on the clip box, rotation included.
    // [data-crop-source] outlines the whole source as the clip shows it; [data-crop-rect] is the crop with eight
    // [data-crop-handle] buttons. A drag moves only the overlay; pointerup commits once through
    // VideoStudioKeyframeEdit.setCrop with the values the gesture changed (animated crop paths get a key at the
    // playhead). Arrow keys move the focused handle's edges, or the whole crop on the rectangle, by 0.01 (Shift 0.1);
    // Enter and Escape leave. Crop fractions refer to the unflipped source (index §4.20), so flips mirror the handles.
    const CROP_HANDLES = [['nw', 'cropHandle_nw', 'Top left corner'], ['n', 'cropHandle_n', 'Top edge'], ['ne', 'cropHandle_ne', 'Top right corner'], ['e', 'cropHandle_e', 'Right edge'], ['se', 'cropHandle_se', 'Bottom right corner'], ['s', 'cropHandle_s', 'Bottom edge'], ['sw', 'cropHandle_sw', 'Bottom left corner'], ['w', 'cropHandle_w', 'Left edge']];
    const CROP_MAX = 0.95;
    const CROP_ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const PIC = () => window.VideoStudioPicture;
    // The crop.* registry step (0.001), rounded to nearest or down; adding 0 turns -0 into 0.
    const cropStep = value => Math.round(value * 1000) / 1000 + 0, cropFloor = value => Math.floor(value * 1000 + 1e-6) / 1000 + 0;
    function cropOf(state) {
        const crop = state && state.crop || {};
        return { l: Number(crop.l) || 0, t: Number(crop.t) || 0, r: Number(crop.r) || 0, b: Number(crop.b) || 0 };
    }
    // Crop mode works on the clip the transform box would show (timeline mode, the selected visual clip on an unlocked,
    // visible track, the playhead inside it), except titles.
    function cropTarget(s) {
        const found = transformTarget(s);
        return found && !found.clip.text ? found : null;
    }
    function cropAsset(s, clip) { return (s.project.assets || []).find(asset => asset.id === clip.asset_id) || null; }
    // The size the clip's media element reports (autorotated; the preview's mediaSize), or null before it is known.
    function cropElement(s, clip) { return s.preview && typeof s.preview.mediaSize === 'function' ? s.preview.mediaSize(clip.id) : null; }
    // The overlay geometry in project pixels for a clip state (clipState at the playhead), its asset and the size its
    // media element reports (element, or null). The source size is VideoStudioPicture.decodedSize, as in both painters,
    // so a rotated phone video shows upright (plan 2c R7). box is the clip box; draw is where the cropped picture lands
    // (VideoStudioEffects.placement with the cropRect size as the source); full is the whole source at the same scale,
    // flips applied; edges is the crop as the screen shows it.
    function cropGeometry(state, asset, project, element) {
        const size = { width: Number(project && project.width) || 1280, height: Number(project && project.height) || 720 };
        const flipH = !!state.flipH, flipV = !!state.flipV, crop = cropOf(state), edges = PIC().mirroredCrop(crop, flipH, flipV);
        const ew = Number(element && element.width) || 0, eh = Number(element && element.height) || 0;
        const known = (Number(asset && asset.width) > 0 && Number(asset && asset.height) > 0) || (ew > 0 && eh > 0);
        const decoded = known ? PIC().decodedSize(asset, ew, eh) : null, sw = decoded ? decoded.width : 0, sh = decoded ? decoded.height : 0;
        const rect = sw > 0 && sh > 0 ? PIC().cropRect(crop, sw, sh) : null;
        const place = window.VideoStudioEffects.placement(state, size, size, rect ? { width: rect.w, height: rect.h } : null), draw = place.draw;
        let full;
        if (rect) {
            const kx = draw.w / rect.w, ky = draw.h / rect.h;
            const left = flipH ? sw - rect.x - rect.w : rect.x, top = flipV ? sh - rect.y - rect.h : rect.y;
            full = { x: draw.x - left * kx, y: draw.y - top * ky, w: sw * kx, h: sh * ky };
        } else {
            // Without a source size the picture fills the box and the fractions place the source.
            const w = draw.w / Math.max(0.05, 1 - edges.l - edges.r), h = draw.h / Math.max(0.05, 1 - edges.t - edges.b);
            full = { x: draw.x - edges.l * w, y: draw.y - edges.t * h, w, h };
        }
        return { box: place.box, draw, full, edges, angle: place.angle, flipH, flipV };
    }
    // A drag or nudge of one handle ('nw' … 'w') or of the whole crop ('move'). dx and dy are fractions of the whole
    // source in screen directions (x right, y down). Edges stay within 0..0.95 with at most 0.95 per axis, round to the
    // 0.001 step (only the edges the gesture moves; the others stay exactly as they were) and map back to unflipped fractions.
    function cropDrag(crop, flipH, flipV, handle, dx, dy) {
        const e = PIC().mirroredCrop(cropOf({ crop }), !!flipH, !!flipV), start = Object.assign({}, e), x = Number(dx) || 0, y = Number(dy) || 0;
        if (handle === 'move') {
            const sx = clamp(x, -e.l, e.r), sy = clamp(y, -e.t, e.b);
            e.l += sx; e.r -= sx; e.t += sy; e.b -= sy;
        } else {
            if (handle.includes('w')) e.l = clamp(e.l + x, 0, CROP_MAX - e.r);
            if (handle.includes('e')) e.r = clamp(e.r - x, 0, CROP_MAX - e.l);
            if (handle.includes('n')) e.t = clamp(e.t + y, 0, CROP_MAX - e.b);
            if (handle.includes('s')) e.b = clamp(e.b - y, 0, CROP_MAX - e.t);
        }
        const settle = key => (e[key] === start[key] ? start[key] : cropStep(e[key])), out = { l: settle('l'), t: settle('t'), r: settle('r'), b: settle('b') };
        // Rounding both edges of an axis up can pass 0.95 by one step; the dragged edge gives way (rounded down, the other edge may be off the step).
        if (out.l + out.r > CROP_MAX + 1e-9) { const key = handle.includes('w') ? 'l' : 'r'; out[key] = cropFloor(CROP_MAX - out[key === 'l' ? 'r' : 'l']); }
        if (out.t + out.b > CROP_MAX + 1e-9) { const key = handle.includes('n') ? 't' : 'b'; out[key] = cropFloor(CROP_MAX - out[key === 't' ? 'b' : 't']); }
        return PIC().mirroredCrop(out, !!flipH, !!flipV);
    }
    // Screen pixels of a drag to fractions of the whole source: the delta turns back by the clip's rotation (clockwise
    // on screen) and divides by the source's size on screen.
    function cropDragDelta(dxPx, dyPx, angle, fullWidthPx, fullHeightPx) {
        const cos = Math.cos(Number(angle) || 0), sin = Math.sin(Number(angle) || 0);
        const lx = dxPx * cos + dyPx * sin, ly = -dxPx * sin + dyPx * cos;
        return { dx: fullWidthPx > 0 ? lx / fullWidthPx : 0, dy: fullHeightPx > 0 ? ly / fullHeightPx : 0 };
    }
    // Places the overlay: the box in percent of the mat, the source and the crop in percent of the box. live draws the
    // crop of a gesture from the gesture's start geometry; otherwise the crop is where the picture lands.
    function drawCropBox(s, el, g, crop, live) {
        const pw = Number(s.project.width) || 1280, ph = Number(s.project.height) || 720, pct = value => value * 100 + '%';
        const put = (node, r) => { node.style.left = pct((r.x - g.box.x) / g.box.w); node.style.top = pct((r.y - g.box.y) / g.box.h); node.style.width = pct(r.w / g.box.w); node.style.height = pct(r.h / g.box.h); };
        el.style.left = pct(g.box.x / pw); el.style.top = pct(g.box.y / ph); el.style.width = pct(g.box.w / pw); el.style.height = pct(g.box.h / ph);
        el.style.transform = g.angle ? `rotate(${g.angle}rad)` : '';
        put(el.querySelector('[data-crop-source]'), g.full);
        const e = PIC().mirroredCrop(crop, g.flipH, g.flipV), rect = el.querySelector('[data-crop-rect]');
        put(rect, live ? { x: g.full.x + e.l * g.full.w, y: g.full.y + e.t * g.full.h, w: g.full.w * (1 - e.l - e.r), h: g.full.h * (1 - e.t - e.b) } : g.draw);
        const percent = value => (Math.round(value * 1000) / 10).toLocaleString(P.uiLocale());
        rect.setAttribute('aria-label', ['l', 't', 'r', 'b'].reduce((text, key) => text.split('{{' + key + '}}').join(percent(crop[key])), tr(s, 'cropBoxLabel', 'Crop: left {{l}} %, top {{t}} %, right {{r}} %, bottom {{b}} %')));
    }
    function syncCropButton(s) {
        const button = s.q('[data-inspector] [data-action="crop-mode"]');
        if (button) button.setAttribute('aria-pressed', String(!!s.cropMode));
    }
    function updateCropBox(s) {
        const el = s.q('[data-crop-box]');
        if (!el) return;
        const found = s.cropMode && s.project && !s.q('.vs-no-project') ? cropTarget(s) : null;
        if (s.cropMode && (!found || found.clip.id !== s.cropMode.clipId)) {
            // The clip left the stage (another selection, the playhead outside it, a lock, the source monitor): the mode
            // ends and keyboard focus stays in the editor.
            const focused = el.contains(document.activeElement);
            s.cropMode = null; s.cropDrag = null;
            el.classList.remove('is-dragging');
            syncCropButton(s);
            if (focused && s.app) s.app.focus({ preventScroll: true });
        }
        el.hidden = !s.cropMode;
        if (!s.cropMode || s.cropDrag) return;
        const state = window.VideoStudioEffects.clipState(found.clip, s.frame, s.project);
        drawCropBox(s, el, cropGeometry(state, cropAsset(s, found.clip), s.project, cropElement(s, found.clip)), cropOf(state), false);
    }
    function setCropMode(s, on, options) {
        const found = on ? cropTarget(s) : null;
        if (on && !found) { showNotice(s, 'cropModeOutside', 'Move the playhead into the selected clip to crop in the preview.', false); return false; }
        // Crop mode and mask mode (video-studio-mask.js, 2d) exclude each other.
        if (found && s.maskMode && P.setMaskMode) P.setMaskMode(s, false);
        // The narrow inspector drawer makes the preview inert; it closes so the crop can take focus.
        if (found && s.app.classList.contains('vs-show-inspector')) setInspectorOpen(s, false, false);
        s.cropMode = found ? { clipId: found.clip.id } : null;
        s.cropDrag = null;
        s.q('[data-crop-box]')?.classList.remove('is-dragging');
        updateTransform(s);
        syncCropButton(s);
        if (s.cropMode) s.q('[data-crop-rect]')?.focus({ preventScroll: true });
        else if (options && options.restoreFocus) (s.q('[data-inspector] [data-action="crop-mode"]:not(:disabled)') || s.app).focus({ preventScroll: true });
        return true;
    }
    // One undo step with the values that changed (cropDrag returns the other sides untouched); setCrop keys animated crop paths at the playhead.
    function commitCrop(s, clipId, before, after) {
        const values = {};
        ['l', 't', 'r', 'b'].forEach(key => { if (Math.abs(after[key] - before[key]) > 1e-9) values[key] = after[key]; });
        if (!Object.keys(values).length) return false;
        return P.applyEdit(s, 'crop', project => window.VideoStudioKeyframeEdit.setCrop(project, clipId, values, s.frame));
    }
    // Keys inside the crop overlay (handleKeys calls this after the range keys): Enter and Escape leave, the arrows nudge
    // (Shift: ten times as far), and Delete/Backspace stay here, so they never delete the clip being cropped.
    function handleCropKeys(s, event) {
        if (!s.cropMode || typeof event.target.closest !== 'function' || !event.target.closest('[data-crop-box]')) return false;
        if (event.key === 'Escape' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); setCropMode(s, false, { restoreFocus: true }); return true; }
        if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); return true; }
        const arrow = CROP_ARROWS[event.key];
        if (!arrow || event.altKey || event.ctrlKey || event.metaKey) return false;
        event.preventDefault(); event.stopPropagation();
        const found = cropTarget(s);
        if (!found || s.cropDrag) return true;
        const state = window.VideoStudioEffects.clipState(found.clip, s.frame, s.project), step = event.shiftKey ? 0.1 : 0.01;
        const handle = event.target.closest('[data-crop-handle]'), before = cropOf(state);
        commitCrop(s, found.clip.id, before, cropDrag(before, state.flipH, state.flipV, handle ? handle.dataset.cropHandle : 'move', arrow[0] * step, arrow[1] * step));
        return true;
    }
    function wireCropBox(s) {
        const mat = s.q('.vs-preview-mat'), anchor = s.q('[data-transform]');
        if (!mat || !anchor || s.q('[data-crop-box]')) return;
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), signal = s.abort.signal;
        const handles = CROP_HANDLES.map(([id, key, fallback]) => `<button type="button" class="vs-crop-handle" data-crop-handle="${id}" aria-label="${label(key, fallback)}" title="${label(key, fallback)}"></button>`).join('');
        anchor.insertAdjacentHTML('afterend', `<div class="vs-crop-box" data-crop-box role="group" aria-label="${label('cropMode', 'Crop in the preview')}" hidden><div class="vs-crop-source" data-crop-source aria-hidden="true"></div><div class="vs-crop-rect" data-crop-rect tabindex="0" title="${label('cropBoxHint', 'Drag an edge or a corner to crop, or drag inside to move the crop. The arrow keys move the crop, or the focused edge (Shift: ten times as far). Enter or Esc finishes.')}">${handles}</div></div>`);
        const el = s.q('[data-crop-box]'), rect = el.querySelector('[data-crop-rect]');
        rect.addEventListener('pointerdown', event => {
            const found = s.cropMode ? cropTarget(s) : null;
            if (!found || event.button !== 0 || s.timelineDragging) return;
            const state = window.VideoStudioEffects.clipState(found.clip, s.frame, s.project), geometry = cropGeometry(state, cropAsset(s, found.clip), s.project, cropElement(s, found.clip));
            const area = mat.getBoundingClientRect(), handle = event.target.closest('[data-crop-handle]'), start = cropOf(state);
            s.cropDrag = {
                clipId: found.clip.id, handle: handle ? handle.dataset.cropHandle : 'move', x: event.clientX, y: event.clientY, geometry, start, crop: start,
                width: geometry.full.w * area.width / (Number(s.project.width) || 1280), height: geometry.full.h * area.height / (Number(s.project.height) || 720), epoch: s.projectEpoch
            };
            (handle || rect).focus({ preventScroll: true });
            try { rect.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            el.classList.add('is-dragging');
            event.preventDefault(); event.stopPropagation();
        }, { signal });
        rect.addEventListener('pointermove', event => {
            const drag = s.cropDrag;
            if (!drag) return;
            const delta = cropDragDelta(event.clientX - drag.x, event.clientY - drag.y, drag.geometry.angle, drag.width, drag.height);
            drag.crop = cropDrag(drag.start, drag.geometry.flipH, drag.geometry.flipV, drag.handle, delta.dx, delta.dy);
            drawCropBox(s, el, drag.geometry, drag.crop, true);
        }, { signal });
        const finish = event => {
            const drag = s.cropDrag;
            if (!drag) return;
            s.cropDrag = null;
            el.classList.remove('is-dragging');
            if (event.type !== 'pointercancel' && drag.epoch === s.projectEpoch) commitCrop(s, drag.clipId, drag.start, drag.crop);
            updateCropBox(s);
        };
        rect.addEventListener('pointerup', finish, { signal });
        rect.addEventListener('pointercancel', finish, { signal });
        rect.addEventListener('lostpointercapture', () => { if (s.cropDrag) finish({ type: 'pointercancel' }); }, { signal });
        window.addEventListener('blur', () => { if (s.cropDrag) finish({ type: 'pointercancel' }); }, { signal });
        // Clicks inside the overlay stay there: no clip picking under the picture (mat click) and no focus jump to the app.
        el.addEventListener('click', event => event.stopPropagation(), { signal });
    }

    (P.regions = P.regions || {}).viewer = { ws: 'edit colour export', markup: viewerMarkup };
    Object.assign(P, { transformTarget, updateTransform, wireTransform, syncPreviewNotice, setCropMode, updateCropBox, wireCropBox, handleCropKeys, cropGeometry, cropDrag, cropDragDelta });
})();

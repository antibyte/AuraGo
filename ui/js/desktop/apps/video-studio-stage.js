(function () {
    'use strict';

    // The viewer: the monitor bar, stage and transport markup, the view menu with the guide lines, the box of the selected
    // clip, the persistent preview notice, full screen and the on-canvas crop handles.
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
        // The words and the arrow are drawn; the native list lies over them, invisible, and keeps the keyboard and the names.
        const pick = (name, face, text, select, more) => `<label class="vs-pick ${name}"${more || ''} title="${text}"><span class="vs-pick-face" aria-hidden="true"><span ${face}></span>${icon('chevronDown', 14)}</span>${select}</label>`;
        return `<div class="vs-monitor-bar">
   <div class="vs-stage-switch vs-text-tabs" data-stage-switch data-ws="edit" role="group" aria-label="${label('monitor', 'Monitor')}"><button type="button" data-stage-mode="source" aria-pressed="false">${label('sourceMonitor', 'Source')}</button><button type="button" data-stage-mode="timeline" aria-pressed="true">${label('programMonitor', 'Program')}</button></div>
   <div class="vs-monitor-lead" data-monitor-lead data-ws="colour export"></div>
   <div class="vs-monitor-name" data-monitor-name data-ws="edit"></div>
   <div class="vs-monitor-tools">
    <button type="button" class="vs-button is-dense vs-before" data-action="before" aria-pressed="false" data-ws="colour" title="${label('beforeHint', 'Show the picture without colour correction: hold or click')} (#)">${label('before', 'Before')}</button>
    <button type="button" class="vs-icon-button is-dense vs-toggle" data-action="split-view" aria-pressed="false" data-ws="colour" aria-label="${label('splitView', 'Split picture: before and after')}" title="${label('splitView', 'Split picture: before and after')}">${icon('splitView', 18)}</button>
    ${pick('vs-format', 'data-format', label('projectFormat', 'Format of the project'), `<select data-canvas aria-label="${label('projectFormat', 'Format of the project')}"></select>`, ' data-ws="edit"')}
    ${pick('vs-quality', 'data-quality', label('previewQuality', 'Preview quality'), `<select data-preview-quality aria-label="${label('previewQuality', 'Preview quality')}">${qualities}</select>`)}
    <button type="button" class="vs-icon-button is-dense" data-action="view-menu" aria-haspopup="menu" aria-label="${label('viewMenu', 'View: guides, safe area, scopes')}" title="${label('viewMenu', 'View: guides, safe area, scopes')}">${icon('view', 18)}</button>
    <button type="button" class="vs-icon-button is-dense" data-action="fullscreen" aria-label="${label('fullscreen', 'Full screen preview')}" title="${label('fullscreen', 'Full screen preview')}">${icon('fullscreen', 18)}</button>
    <button type="button" class="vs-icon-button is-dense vs-drawer-button" data-action="toggle-inspector" data-ws="edit" aria-controls="vs-inspector-${esc(s, s.id)}" aria-expanded="false" aria-label="${label('inspector', 'Inspector')}" title="${label('inspector', 'Inspector')}">${icon('panelRight', 18)}</button>
   </div>
  </div>
  <div class="vs-stage-row" data-stage="timeline">
   <div class="vs-preview-stage" data-stage="timeline"><div class="vs-preview-mat"><canvas data-preview width="1280" height="720" aria-label="${label('preview', 'Preview')}"></canvas><canvas class="vs-compare" data-compare aria-hidden="true" hidden></canvas><div class="vs-stage-guides" data-stage-guides aria-hidden="true" hidden><i class="is-safe"></i><i class="is-title"></i><i class="is-cx"></i><i class="is-cy"></i></div><div class="vs-preview-notice" data-preview-notice role="status" hidden></div><div class="vs-preview-empty" data-preview-empty hidden></div><div class="vs-transform" data-transform role="group" aria-label="${label('dragToMove', 'Drag to move, corners to resize')}" hidden>${['nw', 'ne', 'sw', 'se'].map(at => `<span class="vs-handle" data-handle="${at}"></span>`).join('')}</div><i class="vs-snap-line is-x" data-snap-x hidden></i><i class="vs-snap-line is-y" data-snap-y hidden></i><div class="vs-range-overlay" data-range-overlay role="region" aria-label="${label('job_range_render', 'Range check')}" hidden></div><div class="vs-stage-bubble" data-stage-bubble aria-hidden="true" hidden></div></div></div>
  </div>
  ${slot('exportRange')}
  ${slot('source')}
  <div class="vs-transport" data-stage="timeline">
   <div class="vs-transport-left"><div class="vs-time" aria-live="off"><button type="button" class="vs-time-button" data-action="goto-time" title="${label('goToTitle', 'Go to timecode')} (${key('Ctrl')}+G)"><span class="vs-time-current" data-time>0:00.00</span><span class="vs-sr-only"> – ${label('goToTitle', 'Go to timecode')}</span></button></div>${P.jogMarkup ? P.jogMarkup(s, label) : ''}</div>
   <div class="vs-transport-buttons">${button('seek-start', 'toStart', 20, label('toStart', 'To start'), `${label('toStart', 'To start')} (${key('Home')})`)}${button('step-back', 'frameBack', 20, label('previousFrame', 'Previous frame'), `${label('previousFrame', 'Previous frame')} (←)`)}<button type="button" class="vs-play" data-action="play" aria-label="${label('play', 'Play')}" title="${label('play', 'Play')} (${key('Space')})">${icon('play', 20)}</button>${button('step-forward', 'frameForward', 20, label('nextFrame', 'Next frame'), `${label('nextFrame', 'Next frame')} (→)`)}${button('seek-end', 'toEnd', 20, label('toEnd', 'To end'), `${label('toEnd', 'To end')} (${key('End')})`)}</div>
   <div class="vs-transport-right"><div class="vs-mark-buttons">${button('mark-in', 'markIn', 20, label('setIn', 'Set in'), `${label('setIn', 'Set in')} (I)`)}${button('mark-out', 'markOut', 20, label('setOut', 'Set out'), `${label('setOut', 'Set out')} (O)`)}<button type="button" class="vs-icon-button" data-action="loop" aria-pressed="false" aria-label="${label('loop', 'Loop')}" title="${label('loopHint', 'Play from in to out, or the whole timeline, repeatedly')}">${icon('loop', 20)}</button>${button('add-marker', 'marker', 20, label('addMarker', 'Add marker'), `${label('addMarker', 'Add marker')} (M)`)}</div>${button('range-render', 'rangeRender', 20, label('rangeRender', 'Render range exactly'), '', ' disabled')}<span class="vs-timecode vs-duration" data-transport-time title="${label('timelineLength', 'Length of the project')}">0:00.00</span></div>
  </div>
  ${slot('filmstrip')}`;
    }

    // ---- What the bars say --------------------------------------------------------------------------------------------
    // The clip whose picture is in front at the playhead; without one the project. In the source monitor: the open item.
    function monitorName(s) {
        const project = s.project;
        const plain = name => String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '');
        if (s.stageMode === 'source') return P.sourceName ? plain(P.sourceName(s)) : '';
        // From the front: the first picture that fills the frame, or else the lowest one. A small picture lies on that one.
        let name = '';
        for (const track of I().displayTracks(project.tracks)) {
            if (track.kind === 'audio' || track.hidden) continue;
            const clip = track.clips.find(item => !item.text && !item.disabled && s.frame >= item.start && s.frame < item.start + item.duration);
            const asset = clip && project.assets.find(item => item.id === clip.asset_id);
            if (!asset) continue;
            name = plain(P.assetDisplayName(s, asset));
            if (Number(clip.width) >= 0.9 && Number(clip.height) >= 0.9) break;
        }
        if (name) return name;
        return project.name || tr(s, 'untitled', 'Untitled project');
    }
    function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
    function syncMonitorName(s) { if (s.project) setText(s.q('[data-monitor-name]'), monitorName(s)); }
    function renderViewer(s) {
        const total = s.q('[data-transport-time]'), quality = s.q('[data-preview-quality]');
        // renderUI writes "/ 1:08.04"; at the end of the bar the length stands alone.
        if (total) setText(total, total.textContent.replace(/^\/\s*/, ''));
        setText(s.q('[data-format]'), `${s.project.width} × ${s.project.height}`);
        if (quality && quality.selectedOptions[0]) setText(s.q('[data-quality]'), quality.selectedOptions[0].textContent);
        syncMonitorName(s);
        syncGuides(s);
    }

    // ---- Guide lines and the view menu --------------------------------------------------------------------------------
    // s.view.guides holds what this viewer wants to see (kept with the other view choices); it never touches the project.
    const GUIDES = [['.is-safe', 'safe'], ['.is-title', 'title'], ['.is-cx', 'centre'], ['.is-cy', 'centre']];
    const guidesOf = s => s.view && s.view.guides || {};
    function syncGuides(s) {
        const root = s.q('[data-stage-guides]'), on = guidesOf(s);
        if (!root) return;
        GUIDES.forEach(([selector, name]) => { root.querySelector(selector).hidden = !on[name]; });
        root.hidden = !(on.safe || on.title || on.centre);
        s.app.querySelectorAll('[data-action="safe-guides"]').forEach(item => item.setAttribute('aria-pressed', String(!!(on.safe && on.centre))));
    }
    // One kind of line, or (the command without a name) the safe area and the centre lines together.
    function toggleGuides(s, name) {
        const on = guidesOf(s), next = name ? !on[name] : !(on.safe && on.centre);
        if (!s.view) return;
        s.view.guides = Object.assign({ safe: false, title: false, centre: false }, on, name ? { [name]: next } : { safe: next, centre: next });
        if (P.saveView) P.saveView(s);
        syncGuides(s);
    }
    function openViewMenu(s, button) {
        const box = button.getBoundingClientRect(), edit = s.workspace === 'edit', source = s.stageMode === 'source';
        const only = P.fill(tr(s, 'cmdOnlyIn', 'Only in {{name}}'), { name: tr(s, 'programMonitor', 'Program') });
        const line = (name, key, english) => ({ label: tr(s, key, english), checked: () => !!guidesOf(s)[name], stay: true, disabled: source, reason: only, run: () => toggleGuides(s, name) });
        const items = [{ title: tr(s, 'viewInPicture', 'In the picture') }, line('safe', 'guideSafe', 'Safe area'), line('title', 'guideTitle', 'Title area'), line('centre', 'guideCentre', 'Centre lines')];
        if (edit && s.scopes) items.push({ separator: true }, { title: tr(s, 'viewBesidePicture', 'Beside the picture') }, { label: tr(s, 'scopes', 'Scopes'), checked: () => s.scopes.open, disabled: source, reason: only, run: () => P.setScopesOpen(s, !s.scopes.open) });
        // The click on this item reaches the editor through its data-action.
        items.push({ separator: true }, { label: tr(s, 'exportCompositeFrame', 'Export current frame (PNG)'), icon: 'frameOut', attrs: 'data-action="export-frame"', disabled: !P.exportCompositeFrame || !P.canExportFrame || !P.canExportFrame(s), reason: s.readonly ? tr(s, 'cmdReadonly', 'Read-only') : tr(s, 'cmdNotNow', 'Not possible right now'), run() {} });
        P.openMenu(s, box.left, box.bottom, items, tr(s, 'mediaView', 'View'), () => button, { anchor: button, side: 'end' });
    }

    // ---- Full screen: the picture that shows, without the bars. The keys go on working. --------------------------------
    function toggleFullscreen(s) {
        const full = document.fullscreenElement, mat = s.q(s.stageMode === 'source' ? '.vs-source-mat' : '.vs-preview-mat');
        if (full && s.app.contains(full)) { document.exitFullscreen().catch(() => {}); return; }
        if (!mat || !mat.requestFullscreen) return;
        mat.requestFullscreen().catch(() => {});
    }
    // In full screen the browser takes no keys for anything outside the picture, so the picture itself gets the focus.
    function fullscreenFocus(s) {
        [s.q('.vs-preview-mat'), s.q('.vs-source-mat')].filter(Boolean).forEach(mat => {
            if (document.fullscreenElement === mat) { mat.tabIndex = -1; mat.focus({ preventScroll: true }); }
            else if (mat.hasAttribute('tabindex')) {
                const focused = document.activeElement === mat || document.activeElement === document.body;
                mat.removeAttribute('tabindex');
                if (focused) s.app.focus({ preventScroll: true });
            }
        });
    }

    // ---- What a drag on the picture shows ------------------------------------------------------------------------------
    // The resize pointer for a handle that looks into this direction (degrees, clockwise, 0 is right).
    const RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
    const HANDLE_ANGLE = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
    function resizeCursor(handle, turned) {
        const angle = (((HANDLE_ANGLE[handle] || 0) + (Number(turned) || 0)) % 180 + 180) % 180;
        return RESIZE[Math.round(angle / 45) % 4];
    }
    // Turns the pointers of all handles of one overlay with its box.
    function turnCursors(root, name, turned) {
        const step = String(Math.round((((Number(turned) || 0) % 180) + 180) % 180 / 45) % 4);
        if (root.dataset.cursors === step) return;
        root.dataset.cursors = step;
        root.querySelectorAll(`[data-${name}]`).forEach(el => { const at = el.getAttribute('data-' + name); if (at in HANDLE_ANGLE) el.style.cursor = resizeCursor(at, turned); });
    }
    const percent = value => (Math.round(value * 1000) / 10).toLocaleString(P.uiLocale(), { useGrouping: false, maximumFractionDigits: 1 });
    // The value next to the pointer while something on the picture is dragged; an empty text takes it away.
    function stageBubble(s, text, x, y) {
        const el = s.q('[data-stage-bubble]');
        if (!el) return;
        el.hidden = !text;
        if (!text) return;
        el.textContent = text;
        const mat = el.parentElement.getBoundingClientRect(), stage = s.q('.vs-preview-stage').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
        const left = clamp(x - w / 2, stage.left + 4, Math.max(stage.left + 4, stage.right - w - 4)), above = y - h - 14;
        el.style.transform = `translate(${Math.round(left - mat.left)}px, ${Math.round((above < stage.top + 4 ? y + 20 : above) - mat.top)}px)`;
    }
    // A drag on the picture that Escape can take back: s.stageDrag = { move(event), cancel() }. Shift, Alt and Ctrl count at
    // once, without a move of the pointer.
    function stageDragKeys(s, event) {
        const drag = s.stageDrag;
        if (!drag) return false;
        if (event.type === 'keydown' && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); drag.cancel(); return true; }
        if (!['Shift', 'Alt', 'Control', 'Meta'].includes(event.key)) return false;
        event.preventDefault();
        if (!event.repeat && drag.last) drag.move({ clientX: drag.last.clientX, clientY: drag.last.clientY, shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey });
        return true;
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
        // While the film plays the picture stands alone.
        const playing = !!s.preview && typeof s.preview.isPlaying === 'function' && s.preview.isPlaying();
        const found = s.project && !playing && !s.q('.vs-no-project') && !s.cropMode && !s.maskMode ? transformTarget(s) : null;
        box.hidden = !found;
        if (!found) return;
        // The box at the playhead, keyframes included.
        const st = window.VideoStudioEffects.clipState(found.clip, s.frame, s.project);
        box.style.left = st.x * 100 + '%'; box.style.top = st.y * 100 + '%';
        box.style.width = st.width * 100 + '%'; box.style.height = st.height * 100 + '%';
        box.style.transform = st.rotation ? `rotate(${st.rotation}deg)` : '';
        turnCursors(box, 'handle', st.rotation);
        // Its handles must leave room to move it.
        const mat = box.parentElement;
        box.classList.toggle('is-small', Math.min(st.width * mat.clientWidth, st.height * mat.clientHeight) < 56);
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
    // ---- The box: move and scale ----------------------------------------------------------------------------------------
    // - Moving: Shift keeps to one axis, Alt switches the snapping off.
    // - A corner: the opposite corner stays and the shape is kept. Shift sets width and height freely, Ctrl scales around
    //   the centre, Alt switches the snapping off.
    // The box never leaves the picture (I().clampBox), and it turns with the clip.
    const MIN_BOX = 0.03, SNAP = 0.012, EDGE = 1e-6;
    const inPicture = b => b.x >= -EDGE && b.y >= -EDGE && b.x + b.width <= 1 + EDGE && b.y + b.height <= 1 + EDGE;
    // The places a box snaps to on one axis: the middle, and the guide lines that show.
    function snapPlaces(s) {
        const on = guidesOf(s);
        return [0.5].concat(on.safe ? [0.05, 0.95] : [], on.title ? [0.1, 0.9] : []);
    }
    function nearest(value, places) {
        let best = null;
        places.forEach(place => { if (Math.abs(value - place) <= SNAP && (best == null || Math.abs(value - place) < Math.abs(value - best))) best = place; });
        return best;
    }
    // The start box b moved by dx and dy (fractions of the picture). Returns { box, x, y }: x and y are the lines it holds on to.
    function movedBox(b, dx, dy, options) {
        const at = { x: b.x + dx, y: b.y + dy };
        const hold = (axis, size, moved) => {
            if (!options.snap || !moved) return null;
            // Its middle on the middle line, or one of its edges on any line (a turned box has no upright edges).
            const tries = [[at[axis] + size / 2, [0.5], size / 2]].concat(options.turned ? [] : [[at[axis], options.places, 0], [at[axis] + size, options.places, size]]);
            for (const [value, places, back] of tries) {
                const place = nearest(value, places);
                if (place != null && place - back >= 0 && place - back + size <= 1 + EDGE) { at[axis] = place - back; return place; }
            }
            return null;
        };
        const x = hold('x', b.width, dx), y = hold('y', b.height, dy);
        return { box: I().clampBox({ x: at.x, y: at.y, width: b.width, height: b.height }), x, y };
    }
    // The start box b after a corner moved by dx and dy pixels; view = { w, h, turn } is the size of the picture in the same
    // pixels and the turn of the box in radians.
    function scaledBox(b, handle, dx, dy, view, options) {
        const cos = Math.cos(view.turn), sin = Math.sin(view.turn), sx = handle.includes('e') ? 1 : -1, sy = handle.includes('s') ? 1 : -1;
        const bw = b.width * view.w, bh = b.height * view.h, reach = options.centre ? 2 : 1;
        const gx = (dx * cos + dy * sin) * sx * reach, gy = (dy * cos - dx * sin) * sy * reach;
        // A box of w by h pixels, with the opposite corner (or the centre) where it was.
        const place = (w, h) => {
            const mx = options.centre ? 0 : sx * (w - bw) / 2, my = options.centre ? 0 : sy * (h - bh) / 2;
            const cx = b.x + b.width / 2 + (mx * cos - my * sin) / view.w, cy = b.y + b.height / 2 + (mx * sin + my * cos) / view.h;
            return { x: cx - w / view.w / 2, y: cy - h / view.h / 2, width: w / view.w, height: h / view.h };
        };
        // The smallest scale of each side: 3 % of the picture, or the size it already has.
        const leastW = Math.min(1, MIN_BOX / b.width), leastH = Math.min(1, MIN_BOX / b.height), least = Math.max(leastW, leastH);
        const k = Math.max(least, 1 + (gx * bw + gy * bh) / (bw * bw + bh * bh));
        let w = options.free ? Math.max(bw * leastW, bw + gx) : bw * k, h = options.free ? Math.max(bh * leastH, bh + gy) : bh * k, x = null, y = null;
        if (options.snap && !view.turn) {
            const at = place(w, h), fixedX = options.centre ? b.x + b.width / 2 : sx > 0 ? b.x : b.x + b.width, fixedY = options.centre ? b.y + b.height / 2 : sy > 0 ? b.y : b.y + b.height;
            const edgeX = sx > 0 ? at.x + at.width : at.x, edgeY = sy > 0 ? at.y + at.height : at.y;
            const holdX = nearest(edgeX, options.places), holdY = nearest(edgeY, options.places);
            const wide = holdX == null ? 0 : (holdX - fixedX) * sx * reach * view.w, high = holdY == null ? 0 : (holdY - fixedY) * sy * reach * view.h;
            // With the shape kept only one edge can hold: the nearer one.
            const fitsX = wide >= bw * (options.free ? leastW : least), fitsY = high >= bh * (options.free ? leastH : least);
            const useX = fitsX && (options.free || !fitsY || Math.abs(holdX - edgeX) <= Math.abs(holdY - edgeY)), useY = fitsY && (options.free || !useX);
            if (useX) { x = holdX; if (!options.free) h *= wide / w; w = wide; }
            if (useY) { y = holdY; if (!options.free) w *= high / h; h = high; }
        }
        // As far as the picture allows: one way for both sides together, or each side on its own.
        const reachOf = at => {
            if (inPicture(at(1))) return 1;
            let low = 0, high = 1;
            for (let i = 0; i < 30; i++) { const mid = (low + high) / 2; if (inPicture(at(mid))) low = mid; else high = mid; }
            return low;
        };
        if (options.free) {
            const tw = reachOf(t => place(bw + (w - bw) * t, bh)), width = bw + (w - bw) * tw, th = reachOf(t => place(width, bh + (h - bh) * t));
            if (tw < 1) x = null;
            if (th < 1) y = null;
            w = width; h = bh + (h - bh) * th;
        } else {
            const t = reachOf(at => place(bw + (w - bw) * at, bh + (h - bh) * at));
            if (t < 1) x = y = null;
            w = bw + (w - bw) * t; h = bh + (h - bh) * t;
        }
        return { box: I().clampBox(place(w, h)), x, y };
    }
    function showSnap(s, x, y) {
        [['[data-snap-x]', 'left', x], ['[data-snap-y]', 'top', y]].forEach(([selector, side, at]) => {
            const line = s.q(selector);
            if (!line) return;
            line.hidden = at == null;
            if (at != null) line.style[side] = at * 100 + '%';
        });
    }
    function wireTransform(s) {
        const box = s.q('[data-transform]'), mat = s.q('.vs-preview-mat'), signal = s.abort.signal;
        let gesture = null, dragged = false;
        box.addEventListener('pointerdown', event => {
            const found = transformTarget(s);
            dragged = false;
            if (!found || event.button !== 0 || s.timelineDragging) return;
            const rect = mat.getBoundingClientRect();
            const clip = found.clip, grip = event.target.closest('[data-handle]');
            const turned = Number(window.VideoStudioEffects.clipState(clip, s.frame, s.project).rotation) || 0;
            gesture = { clipId: clip.id, handle: grip ? grip.dataset.handle : '', x: event.clientX, y: event.clientY, w: rect.width, h: rect.height, turn: turned * Math.PI / 180, box: boxAt(s, clip), before: snapshot(s), epoch: s.projectEpoch, projectId: s.projectId };
            s.timelineDragging = true; s.transformDrag = true;
            s.stageDrag = { last: event, move, cancel: () => finish({ type: 'pointercancel' }) };
            clearTimeout(s.autosaveTimer);
            if (P.tips) P.tips.hide(s);
            try { box.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
            box.classList.add('is-dragging');
            box.style.cursor = grip ? resizeCursor(gesture.handle, turned) : '';
            s.app.focus({ preventScroll: true });
            event.preventDefault(); event.stopPropagation();
        }, { signal });
        const move = event => {
            if (!gesture) return;
            const found = T().clipFor(s.project, gesture.clipId);
            if (!found || gesture.epoch !== s.projectEpoch) return;
            s.stageDrag.last = event;
            const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y, b = gesture.box, options = { snap: !event.altKey, places: snapPlaces(s), turned: !!gesture.turn };
            let next;
            // A click with a trembling hand is no move.
            if (!gesture.moved && Math.hypot(dx, dy) < 2) return;
            gesture.moved = dragged = true;
            if (!gesture.handle) {
                const level = event.shiftKey && Math.abs(dx) >= Math.abs(dy), upright = event.shiftKey && !level;
                next = movedBox(b, upright ? 0 : dx / gesture.w, level ? 0 : dy / gesture.h, options);
            } else next = scaledBox(b, gesture.handle, dx, dy, gesture, Object.assign(options, { free: event.shiftKey, centre: event.ctrlKey || event.metaKey }));
            showSnap(s, next.x, next.y);
            const at = next.box, same = Math.abs(at.width - at.height) < 5e-4;
            stageBubble(s, gesture.handle ? (same ? percent(at.width) : percent(at.width) + ' × ' + percent(at.height)) + ' %' : `X ${percent(at.x)} %   Y ${percent(at.y)} %`, event.clientX, event.clientY);
            liveValues(s, found, touchedBox(gesture, gesture.box, at), gesture);
            s.preview.seek(s.frame);
            updateTransform(s);
        };
        const finish = event => {
            if (!gesture) return;
            const { before, epoch, projectId } = gesture;
            gesture = null;
            s.timelineDragging = false; s.transformDrag = false; s.stageDrag = null;
            box.classList.remove('is-dragging');
            box.style.cursor = '';
            showSnap(s, null, null);
            stageBubble(s, '');
            if (epoch !== s.projectEpoch || projectId !== s.projectId) return;
            if (event.type === 'pointercancel') { s.project = hydrateProject(s, before); renderUI(s); }
            else if (JSON.stringify(before) !== JSON.stringify(s.project)) recordChange(s, 'transform', before);
            P.retryArtwork(s);
            // pointerdown paused the autosave; a click without movement must not leave edits unsaved.
            if (s.dirty && !s.conflict) P.queueAutosave(s);
            if (s.pendingRefresh) { s.pendingRefresh = false; refreshProject(s).catch(() => {}); }
        };
        box.addEventListener('pointermove', move, { signal });
        box.addEventListener('pointerup', finish, { signal });
        box.addEventListener('pointercancel', finish, { signal });
        box.addEventListener('lostpointercapture', () => { if (gesture) finish({ type: 'pointercancel' }); }, { signal });
        window.addEventListener('blur', () => { if (s.stageDrag) s.stageDrag.cancel(); }, { signal });
        window.addEventListener('keyup', event => stageDragKeys(s, event), { signal, capture: true });
        // Clicking the picture selects the front-most visible clip under the pointer, also through the box of the selected one.
        mat.addEventListener('click', event => {
            if (event.target.closest('[data-no-project],[data-range-overlay],button') || dragged && event.target.closest('[data-transform]') || !s.project) return;
            const rect = mat.getBoundingClientRect();
            const px = (event.clientX - rect.left) / rect.width, py = (event.clientY - rect.top) / rect.height, tall = rect.height / rect.width;
            const hit = I().displayTracks(s.project.tracks).filter(track => track.kind !== 'audio' && !track.hidden).flatMap(track => track.clips.filter(clip => {
                if (s.frame < clip.start || s.frame >= clip.start + clip.duration) return false;
                const st = window.VideoStudioEffects.clipState(clip, s.frame, s.project);
                // Turned back about the middle of the box.
                const turn = -(Number(st.rotation) || 0) * Math.PI / 180, dx = px - st.x - st.width / 2, dy = (py - st.y - st.height / 2) * tall;
                return Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) <= st.width / 2 && Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) <= st.height / 2 * tall;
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
    // Enter and Escape leave. With Shift a corner keeps the shape of the crop and a move keeps to one axis; with Ctrl the
    // opposite edge follows. Crop fractions refer to the unflipped source (index §4.20), so flips mirror the handles.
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
    const CROP_OPPOSITE = { nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e' };
    // The crop after a drag with its modifier keys; the drag is s.cropDrag, dx and dy are fractions of the whole source.
    function cropWith(drag, dx, dy, event) {
        const { flipH, flipV } = drag.geometry, handle = drag.handle, both = (event.ctrlKey || event.metaKey) && handle !== 'move';
        if (event.shiftKey && handle === 'move') { if (Math.abs(dx * drag.width) >= Math.abs(dy * drag.height)) dy = 0; else dx = 0; }
        if (event.shiftKey && handle.length === 2) {
            const e = PIC().mirroredCrop(drag.start, flipH, flipV), w = 1 - e.l - e.r, h = 1 - e.t - e.b, sx = handle.includes('e') ? 1 : -1, sy = handle.includes('s') ? 1 : -1;
            const px = w * drag.width, py = h * drag.height, roomX = both ? 2 * Math.min(e.l, e.r) : sx > 0 ? e.r : e.l, roomY = both ? 2 * Math.min(e.t, e.b) : sy > 0 ? e.b : e.t;
            const wish = (sx * dx * drag.width * px + sy * dy * drag.height * py) / (px * px + py * py) * (both ? 2 : 1);
            const k = clamp(wish, Math.max(0.05 / w, 0.05 / h) - 1, Math.min(roomX / w, roomY / h)) / (both ? 2 : 1);
            dx = sx * k * w; dy = sy * k * h;
        }
        const crop = cropDrag(drag.start, flipH, flipV, handle, dx, dy);
        return both ? cropDrag(crop, flipH, flipV, CROP_OPPOSITE[handle], -dx, -dy) : crop;
    }
    // What the bubble says: how much the dragged edge takes away, the size of what is left, or the place of the crop.
    function cropText(drag) {
        const e = PIC().mirroredCrop(drag.crop, drag.geometry.flipH, drag.geometry.flipV), edge = { w: e.l, n: e.t, e: e.r, s: e.b }[drag.handle];
        if (drag.handle === 'move') return `X ${percent(e.l)} %   Y ${percent(e.t)} %`;
        return edge != null ? percent(edge) + ' %' : `${percent(1 - e.l - e.r)} × ${percent(1 - e.t - e.b)} %`;
    }
    // Places the overlay: the box in percent of the mat, the source and the crop in percent of the box. live draws the
    // crop of a gesture from the gesture's start geometry; otherwise the crop is where the picture lands.
    function drawCropBox(s, el, g, crop, live) {
        const pw = Number(s.project.width) || 1280, ph = Number(s.project.height) || 720, pct = value => value * 100 + '%';
        const put = (node, r) => { node.style.left = pct((r.x - g.box.x) / g.box.w); node.style.top = pct((r.y - g.box.y) / g.box.h); node.style.width = pct(r.w / g.box.w); node.style.height = pct(r.h / g.box.h); };
        el.style.left = pct(g.box.x / pw); el.style.top = pct(g.box.y / ph); el.style.width = pct(g.box.w / pw); el.style.height = pct(g.box.h / ph);
        el.style.transform = g.angle ? `rotate(${g.angle}rad)` : '';
        turnCursors(el, 'crop-handle', g.angle * 180 / Math.PI);
        const e = PIC().mirroredCrop(crop, g.flipH, g.flipV), rect = el.querySelector('[data-crop-rect]'), source = el.querySelector('[data-crop-source]');
        put(source, g.full);
        // The sheet darkens what the crop takes away, while it is dragged.
        source.style.setProperty('--hole', `${pct(e.l)} ${pct(e.t)}, ${pct(1 - e.r)} ${pct(e.t)}, ${pct(1 - e.r)} ${pct(1 - e.b)}, ${pct(e.l)} ${pct(1 - e.b)}, ${pct(e.l)} ${pct(e.t)}`);
        put(rect, live ? { x: g.full.x + e.l * g.full.w, y: g.full.y + e.t * g.full.h, w: g.full.w * (1 - e.l - e.r), h: g.full.h * (1 - e.t - e.b) } : g.draw);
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
        anchor.insertAdjacentHTML('afterend', `<div class="vs-crop-box" data-crop-box role="group" aria-label="${label('cropMode', 'Crop in the preview')}" hidden><div class="vs-crop-source" data-crop-source aria-hidden="true"></div><div class="vs-crop-rect" data-crop-rect tabindex="0" aria-description="${label('cropBoxHint', 'Drag an edge or a corner to crop, or drag inside to move the crop. The arrow keys move the crop, or the focused edge (Shift: ten times as far). Enter or Esc finishes.')}">${handles}</div></div>`);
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
            rect.style.cursor = handle ? handle.style.cursor : '';
            s.stageDrag = { last: event, move, cancel: () => finish({ type: 'pointercancel' }) };
            if (P.tips) P.tips.hide(s);
            event.preventDefault(); event.stopPropagation();
        }, { signal });
        const move = event => {
            const drag = s.cropDrag;
            if (!drag) return;
            s.stageDrag.last = event;
            const delta = cropDragDelta(event.clientX - drag.x, event.clientY - drag.y, drag.geometry.angle, drag.width, drag.height);
            drag.crop = cropWith(drag, delta.dx, delta.dy, event);
            drawCropBox(s, el, drag.geometry, drag.crop, true);
            stageBubble(s, cropText(drag), event.clientX, event.clientY);
        };
        rect.addEventListener('pointermove', move, { signal });
        const finish = event => {
            const drag = s.cropDrag;
            if (!drag) return;
            s.cropDrag = null; s.stageDrag = null;
            el.classList.remove('is-dragging');
            rect.style.cursor = '';
            stageBubble(s, '');
            if (event.type !== 'pointercancel' && drag.epoch === s.projectEpoch) commitCrop(s, drag.clipId, drag.start, drag.crop);
            updateCropBox(s);
        };
        rect.addEventListener('pointerup', finish, { signal });
        rect.addEventListener('pointercancel', finish, { signal });
        rect.addEventListener('lostpointercapture', () => { if (s.cropDrag) finish({ type: 'pointercancel' }); }, { signal });
        // Clicks inside the overlay stay there: no clip picking under the picture (mat click) and no focus jump to the app.
        el.addEventListener('click', event => event.stopPropagation(), { signal });
    }

    // ---- Registration --------------------------------------------------------------------------------------------------
    (P.regions = P.regions || {}).viewer = { ws: 'edit colour export', markup: viewerMarkup, render: renderViewer, mount: s => document.addEventListener('fullscreenchange', () => fullscreenFocus(s), { signal: s.abort.signal }) };
    (P.onFrame = P.onFrame || []).push(syncMonitorName);
    // Playing hides the box of the selected clip and stopping shows it again.
    (P.onPlay = P.onPlay || []).push(updateTransform);
    (P.onKeyFirst = P.onKeyFirst || []).push(stageDragKeys);
    (P.onClick = P.onClick || []).push((s, event) => {
        const button = event.target.closest('[data-action="fullscreen"]');
        if (!button || button.disabled) return false;
        toggleFullscreen(s);
        return true;
    });
    const VIEWER = ['edit', 'colour', 'export'], open = s => !!s.project;
    (P.commands = P.commands || []).push(
        { id: 'guide-safe', group: 'view', icon: 'guides', label: ['guideSafe', 'Safe area'], keys: '', ws: VIEWER, enabled: open, run: s => toggleGuides(s, 'safe'), words: 'guides hilfslinien schutzbereich' },
        { id: 'guide-title', group: 'view', icon: 'guides', label: ['guideTitle', 'Title area'], keys: '', ws: VIEWER, enabled: open, run: s => toggleGuides(s, 'title'), words: 'guides hilfslinien titel' },
        { id: 'guide-centre', group: 'view', icon: 'guides', label: ['guideCentre', 'Centre lines'], keys: '', ws: VIEWER, enabled: open, run: s => toggleGuides(s, 'centre'), words: 'guides hilfslinien mitte center' }
    );
    Object.assign(P, { transformTarget, updateTransform, wireTransform, syncPreviewNotice, openViewMenu, toggleGuides, syncMonitorName, toggleFullscreen, resizeCursor, turnCursors, stageBubble, percentValue: percent, movedBox, scaledBox, setCropMode, updateCropBox, wireCropBox, handleCropKeys, cropGeometry, cropDrag, cropDragDelta });
})();

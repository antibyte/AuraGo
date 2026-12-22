(function () {
    'use strict';

    // Inspector fields: the inspector's markup, live edits and commits of its field and text controls, transitions, and
    // the box and auto-key helpers that the preview's drags share.
    const P = window.VideoStudioParts;
    const I = (...args) => P.I(...args);
    const T = (...args) => P.T(...args);
    const canonicalProject = (...args) => P.canonicalProject(...args);
    const clamp = (...args) => P.clamp(...args);
    const speedOf = clip => (Number(clip.speed) > 0 ? Number(clip.speed) : 1);
    const clearDraft = (...args) => P.clearDraft(...args);
    const hydrateProject = (...args) => P.hydrateProject(...args);
    const icon = (...args) => P.icon(...args);
    const maxFrames = (...args) => P.maxFrames(...args);
    const mutate = (...args) => P.mutate(...args);
    const persistDraft = (...args) => P.persistDraft(...args);
    const renderInspector = (...args) => P.renderInspector(...args);
    const renderToolbar = (...args) => P.renderToolbar(...args);
    const renderUI = (...args) => P.renderUI(...args);
    const scheduleSave = (...args) => P.scheduleSave(...args);
    const selectedClip = (...args) => P.selectedClip(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const snapshot = (...args) => P.snapshot(...args);
    const updateTransform = (...args) => P.updateTransform(...args);

    // The inspector column; the layout (video-studio-layout.js) wraps it.
    function inspectorMarkup(s, label) {
        return `<div class="vs-inspector-head"><h2>${label('properties', 'Properties')}</h2><button type="button" class="vs-inspector-close" data-action="close-inspector" aria-label="${label('close', 'Close')}" title="${label('close', 'Close')}">${icon('close', 16)}</button></div><div data-inspector class="vs-inspector-body"></div>`;
    }
    // Inspector re-renders replace its controls; keep keyboard focus on the equivalent control.
    function focusKey(s) {
        const active = document.activeElement;
        if (!active || !s.q('[data-inspector]')?.contains(active)) return null;
        for (const attr of ['field', 'textField', 'textStyle', 'position', 'fit', 'transition', 'transitionDuration', 'textAlign', 'textToggle', 'value', 'action']) {
            if (active.dataset && active.dataset[attr] != null) return { attr: attr.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value: active.dataset[attr] };
        }
        return null;
    }
    function restoreFocus(s, key) {
        if (!key) return;
        const el = s.q('[data-inspector]').querySelector(`[data-${key.attr}${key.value ? `="${CSS.escape(key.value)}"` : ''}]`);
        if (el && !el.disabled) el.focus({ preventScroll: true });
    }
    // Transitions apply immediately: the outgoing clip owns an exact overlap with the next clip. clipId (2e, the effects
    // library's cut drop and double-click) names the outgoing clip, which the edit then selects; without it the selected
    // clip is used. True when the edit was applied.
    function applyTransition(s, type, frames, clipId) {
        const found = T().clipFor(s.project, clipId || s.selectedClipId);
        if (!found || s.readonly || found.track.locked || found.track.kind === 'audio') return false;
        const ordered = found.track.clips.slice().sort((a, b) => a.start - b.start);
        const next = ordered[ordered.findIndex(clip => clip.id === found.clip.id) + 1];
        if (type !== 'none' && !next) { showNotice(s, 'transitionNeedsNext', 'Add a following clip on this track first.', true); return false; }
        const rate = P.rateOf(s), duration = clamp(Math.round(Number(frames) || rate / 2), 1, Math.round(rate * 3));
        if (type !== 'none' && duration >= Math.min(found.clip.duration, next.duration)) { showNotice(s, 'transitionTooLong', 'Transition duration must be shorter than both clips.', true); return false; }
        return mutate(s, 'transition', project => (T().setTransition(project, found.track.id, found.clip.id, type, duration) ? (clipId ? P.assignSelection(s, [found.clip.id], found.clip.id) : undefined) : false));
    }
    function percentText(value) { return Math.round(value) + ' %'; }
    function updateOutput(input, text) { const output = input.parentElement && input.parentElement.querySelector('output'); if (output) output.textContent = text; }
    // The clip's box at the playhead, keyframes included (index §4.18): field edits and drags start from what is shown.
    function boxAt(s, clip) { const st = window.VideoStudioEffects.clipState(clip, s.frame, s.project); return { x: st.x, y: st.y, width: st.width, height: st.height }; }
    // The box values a gesture has changed so far (holder._vsTouched; once changed, a value stays in the set, so moving back
    // still writes it). Only these go to auto-key, so animated values the edit did not touch get no key. clampBox rounds
    // to 1e-6, hence the tolerance.
    function touchedBox(holder, from, box) {
        holder._vsTouched = holder._vsTouched || new Set();
        ['x', 'y', 'width', 'height'].forEach(path => { if (Math.abs(Number(box[path]) - Number(from[path])) > 1e-6) holder._vsTouched.add(path); });
        const out = {};
        holder._vsTouched.forEach(path => { out[path] = box[path]; });
        return out;
    }
    // Auto-key during a live gesture (spec §8.2): animated values get a key at the playhead, the others change their
    // field (VideoStudioKeyframeEdit.setValues). A refusal, for example the keyframe limit, is explained once per gesture.
    function liveValues(s, found, values, holder) {
        if (!Object.keys(values).length) return;
        const clip = found.clip, saved = JSON.stringify(clip);
        const result = window.VideoStudioKeyframeEdit.setValues(s.project, clip.id, values, s.frame);
        if (result === true) {
            if (JSON.stringify(clip) !== saved) s.sessionActionRevision = (Number(s.sessionActionRevision) || 0) + 1;
            return;
        }
        // A refusal can leave the clip partly changed (outside P.applyEdit nothing restores it): put it back, in place.
        const before = JSON.parse(saved);
        Object.keys(clip).forEach(key => { if (!(key in before)) delete clip[key]; });
        Object.assign(clip, before);
        if (!holder._vsRefused) { holder._vsRefused = true; P.showReason(s, result); }
    }
    function liveField(s, input) {
        const found = selectedClip(s);
        if (!found || found.track.locked) return;
        const field = input.dataset.field, value = Number(input.value);
        if (!input._vsBefore) { input._vsBefore = snapshot(s); input._vsBox = boxAt(s, found.clip); s.fieldGesture = true; }
        clearTimeout(s.autosaveTimer);
        if (field === 'opacity') { liveValues(s, found, { opacity: clamp(value / 100, 0, 1) }, input); updateOutput(input, percentText(value)); }
        else if (field === 'volume') { found.clip.volume = clamp(value / 100, 0, 4); updateOutput(input, percentText(value)); }
        else if (field === 'rotation') { liveValues(s, found, { rotation: clamp(Math.round(value), -360, 360) }, input); updateOutput(input, Math.round(value) + '°'); }
        else if (field === 'size') { liveValues(s, found, touchedBox(input, input._vsBox, I().scaleBox(input._vsBox, clamp(value / 100, 0.05, 1))), input); updateOutput(input, percentText(value)); }
        else if (field === 'fade_in' || field === 'fade_out') { found.clip[field] = clamp(Math.round(value), 0, found.clip.duration); updateOutput(input, I().formatSeconds(found.clip[field], P.uiLocale(), s.project) + ' s'); }
        else return;
        s.dirty = true; s.revision++;
        renderToolbar(s);
        s.preview.seek(s.frame);
        updateTransform(s);
    }
    function commitField(s, input) {
        const found = selectedClip(s);
        if (!found || found.track.locked) { renderInspector(s); return; }
        const field = input.dataset.field;
        if (field === 'speed') { P.commitSpeedField(s, input); return; }
        if (['start', 'duration', 'offset'].includes(field)) {
            const frames = I().parseTime(input.value, s.project);
            if (frames == null) { showNotice(s, 'invalidTime', 'Enter a time like 4,5 or 1:04.5.', true); renderInspector(s); return; }
            const asset = s.project.assets.find(item => item.id === found.clip.asset_id) || {};
            mutate(s, field, project => {
                const target = T().clipFor(project, found.clip.id).clip, FX = window.VideoStudioEffects, ramped = FX.hasRamp(target);
                // The source extent rule: offset + clipSource(duration - 1) <= duration_frames - 1, with (duration - 1) × speed
                // or a ramp's sourceExtent. The absolute offset stays editable on a ramped clip (index §4.18).
                const extent = ramped ? FX.sourceExtent(target) - 1e-9 : (target.duration - 1) * speedOf(target);
                const maxOffset = asset.kind === 'image' ? 0 : Math.max(0, Math.floor(asset.duration_frames - 1 - extent));
                if (field === 'start') target.start = clamp(frames, 0, maxFrames(s) - target.duration);
                else if (field === 'offset') target.offset = asset.kind === 'image' ? 0 : clamp(frames, 0, maxOffset);
                else {
                    const sourceLimit = asset.kind === 'image' || target.text ? maxFrames(s) : ramped ? FX.maxDurationFor(target, asset.duration_frames, target.offset) : Math.floor((asset.duration_frames - 1 - target.offset) / speedOf(target) + 1e-9) + 1;
                    target.duration = clamp(frames, 1, Math.min(sourceLimit, maxFrames(s) - target.start));
                    target.fade_in = Math.min(target.fade_in, target.duration); target.fade_out = Math.min(target.fade_out, target.duration);
                }
            });
            return;
        }
        if (['x', 'y', 'width', 'height'].includes(field)) {
            const value = Number(input.value) / 100;
            if (!Number.isFinite(value)) { renderInspector(s); return; }
            // The edit starts from the box shown at the playhead; animated values get a key there (auto-key).
            P.applyEdit(s, 'box', project => {
                const from = boxAt(s, T().clipFor(project, found.clip.id).clip);
                return window.VideoStudioKeyframeEdit.setValues(project, found.clip.id, touchedBox({ _vsTouched: new Set([field]) }, from, I().clampBox(Object.assign({}, from, { [field]: value }))), s.frame);
            });
            return;
        }
        const before = input._vsBefore; delete input._vsBefore; delete input._vsBox; delete input._vsTouched; delete input._vsRefused;
        s.fieldGesture = false;
        if (!before) { P.retryArtwork(s); return; }
        if (T().validTimeline && !T().validTimeline(s.project)) {
            s.project = hydrateProject(s, before);
            showNotice(s, 'invalidTiming', 'That edit would create invalid timing or an overlap.', true);
            renderUI(s); return;
        }
        s.history.push(before); if (s.history.length > 50) s.history.shift(); s.redo = [];
        s.dirty = JSON.stringify(canonicalProject(s.project)) !== JSON.stringify(s.savedProject);
        if (s.dirty) { persistDraft(s); scheduleSave(s); } else clearDraft(s);
        renderInspector(s); renderToolbar(s); T().render(s.q('[data-timeline]'), s.timelineOptions); s.preview.seek(s.frame);
        P.retryArtwork(s);
    }
    // The pre-edit snapshot lives on the state, so an inspector re-render cannot lose it.
    function liveText(s, input) {
        const found = selectedClip(s);
        if (!found || found.track.locked) return;
        if (!s.textBefore || s.textBefore.clipId !== found.clip.id) { P.flushTextBefore(s); s.textBefore = { clipId: found.clip.id, snapshot: snapshot(s) }; }
        clearTimeout(s.autosaveTimer);
        if (input.matches('[data-text-field="text"]')) found.clip.text = input.value;
        else {
            const style = found.clip.text_style || (found.clip.text_style = {}), name = input.dataset.textStyle;
            style[name] = ['font_size', 'background_opacity', 'outline_width'].includes(name) ? Number(input.value) : input.value;
            if (name === 'background_opacity') updateOutput(input, percentText(Number(input.value) * 100));
            else if (name === 'outline_width') { updateOutput(input, Math.round(Number(input.value)) + ' px'); if (Number(input.value) > 0 && !style.outline_color) style.outline_color = '#000000'; }
        }
        s.dirty = true; s.revision++;
        renderToolbar(s);
        P.markTextStale(s, found.clip.id);
    }
    function commitText(s) {
        P.flushTextBefore(s);
        s.dirty = JSON.stringify(canonicalProject(s.project)) !== JSON.stringify(s.savedProject);
        if (s.dirty) { persistDraft(s); scheduleSave(s); } else clearDraft(s);
        renderToolbar(s);
        T().render(s.q('[data-timeline]'), s.timelineOptions);
    }
    function mutateSelected(s, label, fn) {
        const found = selectedClip(s);
        if (!found || found.track.locked || s.readonly) return false;
        return mutate(s, label, project => fn(T().clipFor(project, found.clip.id).clip, project));
    }

    (P.regions = P.regions || {}).inspector = { markup: inspectorMarkup };
    Object.assign(P, { focusKey, restoreFocus, applyTransition, percentText, updateOutput, boxAt, touchedBox, liveValues, liveField, commitField, liveText, commitText, mutateSelected });
})();

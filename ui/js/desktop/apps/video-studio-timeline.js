(function () {
    'use strict';

    const MIN_ZOOM = 0.005;
    const MAX_ZOOM = 2.8;
    const BASE_PX_PER_SECOND = 52;
    const MAX_TRACKS_PER_KIND = 8;
    const MAX_CLIPS = 2000;
    // Go's MaxLinkClips: one link group holds at most this many clips.
    const MAX_LINK_CLIPS = 16;
    // Colour labels in Go's LabelColors order (videostudio.LabelColors). This is the one JS palette: the core
    // re-exports it as P.LABEL_COLORS, and the timeline and inspector draw from it.
    const LABEL_COLORS = Object.freeze(['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink']);
    // The root that render is writing. Chrome fires focusout when a focused control is moved or removed; that is not the
    // user leaving it (a render while a track is renamed must not commit the name).
    let rendering = null;
    const Time = () => window.VideoStudioTime;
    const Nav = () => window.VideoStudioNavigation;
    const Ruler = () => window.VideoStudioRuler;
    // The drawing side: frame and clips in -clip-canvas, heads and rows in -tracks, handles and feedback in -clip-handles.
    const TLof = () => window.VideoStudioParts.TL;
    const fpsOf = project => Time().rate(project);
    const maxOf = project => Time().maxFrames(project);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clone = value => JSON.parse(JSON.stringify(value));

    function newId(prefix) {
        return prefix + '-' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
    }

    function frameToClock(frame, project) {
        const fps = fpsOf(project), total = Math.max(0, frame);
        const seconds = Math.floor(total / fps + 1e-9);
        const frames = Math.floor(total - seconds * fps + 1e-9);
        const minutes = Math.floor(seconds / 60);
        return String(minutes).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0') + ':' + String(frames).padStart(2, '0');
    }

    function shortClock(frame, project) { return Time().shortClock(frame, project); }

    function trackCapacity(project, kind) {
        return (project.tracks || []).filter(track => track.kind === kind).length < MAX_TRACKS_PER_KIND;
    }

    function trackFor(project, id) {
        return (project.tracks || []).find(track => track.id === id);
    }

    function clipFor(project, id) {
        for (const track of project.tracks || []) {
            const clip = (track.clips || []).find(item => item.id === id);
            if (clip) return { track, clip };
        }
        return null;
    }

    function makeClip(asset, start, id, project) {
        const max = maxOf(project);
        start = clamp(Math.round(start || 0), 0, max - 1);
        return {
            id: id || newId('clip'), asset_id: asset.id, start, offset: 0,
            duration: Math.max(1, Math.min(Number(asset.duration_frames || Math.round(fpsOf(project) * 5)), max - start)),
            x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1, volume: 1,
            fade_in: 0, fade_out: 0, fit: 'contain', text: '', text_style: null, transition: null
        };
    }

    // Video tracks take video and images (a still plays for the clip's duration); overlays take images only.
    function accepts(track, asset) {
        return !!asset && (track.kind === 'video' ? asset.kind === 'video' || asset.kind === 'image' : track.kind === 'overlay' ? asset.kind === 'image' : asset.kind === 'audio' || asset.kind === 'video' && asset.has_audio);
    }

    function projectEnd(project) {
        return Math.max(0, ...(project.tracks || []).flatMap(track => (track.clips || []).map(clip => clip.start + clip.duration)));
    }

    // Mirror of validateMarkers in internal/videostudio/validate.go: markers and the in/out points.
    function validMarkers(project) {
        const max = maxOf(project), markers = project.markers || [], ids = new Set();
        if (!Array.isArray(markers) || markers.length > 500) return false;
        for (const marker of markers) {
            if (!marker || typeof marker.id !== 'string' || !marker.id || marker.id.length > 128 || ids.has(marker.id)) return false;
            ids.add(marker.id);
            const duration = marker.duration || 0;
            if (!Number.isSafeInteger(marker.frame) || marker.frame < 0 || marker.frame > max) return false;
            if (!Number.isSafeInteger(duration) || duration < 0 || marker.frame + duration > max) return false;
            if (Array.from(marker.name || '').length > 120 || Array.from(marker.note || '').length > 2000) return false;
            if (marker.color && !LABEL_COLORS.includes(marker.color)) return false;
        }
        const hasIn = project.in_point != null, hasOut = project.out_point != null;
        if (hasIn && (!Number.isSafeInteger(project.in_point) || project.in_point < 0 || project.in_point >= max)) return false;
        if (hasOut && (!Number.isSafeInteger(project.out_point) || project.out_point < 1 || project.out_point > max)) return false;
        return !(hasIn && hasOut && project.in_point >= project.out_point);
    }

    // Mirror timing rules for immediate feedback; the server remains authoritative.
    function validTimeline(project) {
        if (!project || !Array.isArray(project.tracks) || !Array.isArray(project.assets)) return false;
        if (!validMarkers(project)) return false;
        const max = maxOf(project);
        const assets = new Map(project.assets.map(asset => [asset.id, asset]));
        const ids = new Set(), tracks = new Set(), links = new Map();
        const counts = { video: 0, audio: 0, overlay: 0 };
        for (const track of project.tracks) {
            if (!Object.hasOwn(counts, track.kind) || ++counts[track.kind] > MAX_TRACKS_PER_KIND || tracks.has(track.id) || !Array.isArray(track.clips)) return false;
            tracks.add(track.id);
            const clips = track.clips.slice().sort((a, b) => a.start - b.start);
            for (let i = 0; i < clips.length; i++) {
                const clip = clips[i], asset = assets.get(clip.asset_id), next = clips[i + 1];
                if (!accepts(track, asset) || ids.has(clip.id)) return false;
                ids.add(clip.id);
                if (ids.size > MAX_CLIPS) return false;
                if (clip.link) {
                    links.set(clip.link, (links.get(clip.link) || 0) + 1);
                    if (links.get(clip.link) > MAX_LINK_CLIPS) return false;
                }
                if (![clip.start, clip.offset, clip.duration, clip.fade_in, clip.fade_out].every(Number.isSafeInteger) ||
                    clip.start < 0 || clip.duration <= 0 || clip.duration > max - clip.start || clip.offset < 0 ||
                    clip.fade_in < 0 || clip.fade_out < 0 || clip.fade_in > clip.duration || clip.fade_out > clip.duration) return false;
                if (!window.VideoStudioEffects.validAnimation(clip, track, asset, max)) return false;
                if (!window.VideoStudioEffects.validPicture(clip, track, project)) return false;
                // Speed (absent = 1) and the source extent rule: offset + S(duration - 1) <= duration_frames - 1 (index §4.18).
                const speed = clip.speed == null ? 1 : Number(clip.speed);
                if (!(speed >= 0.25 && speed <= 16) || asset.kind === 'image' && speed !== 1) return false;
                if (asset.kind !== 'image' && clip.offset + window.VideoStudioEffects.sourceExtent(clip) > asset.duration_frames - 1 + 1e-9) return false;
                if (clip.audio_detached && (track.kind !== 'video' || asset.kind !== 'video' || !asset.has_audio)) return false;
                if (!Number.isFinite(clip.volume) || clip.volume < 0 || clip.volume > 4) return false;
                if (track.kind !== 'audio' && (![clip.x, clip.y, clip.width, clip.height, clip.rotation, clip.opacity].every(Number.isFinite) ||
                    clip.x < 0 || clip.y < 0 || clip.width <= 0 || clip.height <= 0 || clip.x + clip.width > 1 || clip.y + clip.height > 1 ||
                    Math.abs(clip.rotation) > 360 || clip.opacity < 0 || clip.opacity > 1 || !['contain', 'cover'].includes(clip.fit))) return false;
                if (clip.transition) {
                    const duration = clip.transition.duration;
                    if (track.kind === 'audio' || !next || !window.VideoStudioEffects.isTransition(clip.transition.type) ||
                        !Number.isSafeInteger(duration) || duration <= 0 || duration >= Math.min(clip.duration, next.duration) ||
                        next.start <= clip.start || clip.start + clip.duration - next.start !== duration) return false;
                } else if (next && clip.start + clip.duration > next.start) return false;
                if (clips[i + 2] && clip.start + clip.duration > clips[i + 2].start) return false;
            }
        }
        return true;
    }

    // A transition is the overlap with the next clip. After an edit it follows that overlap, or
    // disappears when the clips no longer overlap (deleted, moved apart or trimmed away).
    function repairTransitions(project) {
        (project.tracks || []).forEach(track => {
            const clips = (track.clips || []).slice().sort((a, b) => a.start - b.start);
            clips.forEach((clip, index) => {
                if (!clip.transition) return;
                const next = clips[index + 1];
                const overlap = next ? clip.start + clip.duration - next.start : 0;
                if (track.kind === 'audio' || !next || overlap <= 0) clip.transition = null;
                else if (overlap < Math.min(clip.duration, next.duration)) clip.transition = Object.assign({}, clip.transition, { duration: overlap });
            });
        });
        return project;
    }

    // Sets, changes or removes the transition after a clip. The following clip and every later clip on
    // the track move together, so a shorter or removed transition never pushes into the next clip.
    function setTransition(project, trackId, clipId, type, duration) {
        const track = trackFor(project, trackId);
        if (!track || track.kind === 'audio') return false;
        const ordered = track.clips.slice().sort((a, b) => a.start - b.start);
        const index = ordered.findIndex(clip => clip.id === clipId), clip = ordered[index], following = ordered[index + 1];
        if (!clip || !following) return type === 'none' && !!clip && !!clip.transition && (clip.transition = null, true);
        if (type === 'none' && !clip.transition) return false;
        const target = type === 'none' ? 0 : Math.max(1, Math.round(Number(duration) || 0));
        const shift = clip.start + clip.duration - target - following.start;
        ordered.slice(index + 1).forEach(item => { item.start += shift; });
        clip.transition = type === 'none' ? null : { type, duration: target };
        return true;
    }

    // Front-most visual track on top (it paints last), audio tracks below.
    function displayOrder(tracks) {
        const list = tracks || [];
        return list.filter(track => track.kind !== 'audio').reverse().concat(list.filter(track => track.kind === 'audio'));
    }

    function transitionName(options, clip) {
        return options.label((window.VideoStudioEffects.transition(clip.transition.type) || { label_key: clip.transition.type }).label_key, clip.transition.type);
    }

    /* ---------------------------------------------------------------- drawing */
    // Rows and clips stay the same elements, but one that moves to another place in the document loses the keyboard focus,
    // and flags are drawn anew: the way back to the focused control.
    function focusSelector(el) {
        const q = value => `"${CSS.escape(value)}"`, data = el.dataset || {};
        if (data.trackAction) return `[data-track-row=${q(el.closest('[data-track-row]').dataset.trackRow)}] [data-track-action=${q(data.trackAction)}]`;
        return data.clipId ? `[data-clip-id=${q(data.clipId)}]` : data.markerId ? `[data-marker-id=${q(data.markerId)}]` : '';
    }

    // Draws the timeline of options.state into root. Only what changed is written, so a drag may call it on every move.
    function render(root, options) {
        const s = options.state, project = s.project, TL = TLof();
        if (!project) { TL.close(root); root.replaceChildren(); return; }
        // Without a layout there is no visible time window, and every clip would be drawn. The edit workspace draws it on entry.
        if (options.visible && !options.visible()) { s.timelineStale = true; return; }
        s.timelineStale = false;
        rendering = root;
        const view = TL.open(root, options), active = document.activeElement, held = active && root.contains(active) ? active : null, selector = held ? focusSelector(held) : '';
        TL.measure(view);
        // A zoom or overview gesture asks for a scroll position before the render; otherwise the current one stays.
        const hint = s.scrollHint, pps = BASE_PX_PER_SECOND * (s.zoom || 1), fps = fpsOf(project);
        s.scrollHint = null;
        view.fps = fps; view.k = pps / fps;
        // Whole steps of 5 seconds, so that a drag at the end does not change the lanes with every frame.
        const step = fps * 5, totalFrames = Math.ceil(Math.max(fps * 20, projectEnd(project) + fps * 6, s.frame + fps * 4) / step) * step, width = totalFrames * view.k + TL.LANE_END;
        // The lanes never get shorter under a pointer that holds something.
        view.laneWidth = s.timelineDragging && hint == null ? Math.max(view.laneWidth, width) : width;
        view.laneFrames = view.laneWidth > width ? (view.laneWidth - TL.LANE_END) / view.k : totalFrames;
        TL.put(view, 'content', `${(view.headW + view.laneWidth).toFixed(2)}px`, value => { view.content.style.width = value; });
        TL.syncRows(view);
        if (hint != null) view.scroll.scrollLeft = hint;
        view.scrollLeft = view.drawnLeft = view.scroll.scrollLeft;
        Ruler().sync(view);
        TL.syncClips(view, 0, hint != null);
        TL.syncToolbar(view);
        TL.paintClips(view, hint != null);
        TL.showHelp(view);
        rendering = null;
        if (view.rename) { const field = view.rename; view.rename = null; field.focus({ preventScroll: true }); field.select(); } else if (held && document.activeElement !== held) (held.isConnected ? held : selector && root.querySelector(selector) || root.closest('.vs-app'))?.focus({ preventScroll: true });
    }

    function scrollTo(view, left) {
        view.scroll.scrollLeft = Math.max(0, left);
        view.scrollLeft = view.scroll.scrollLeft;
    }
    // Moves the playhead without layout. While it plays (follow) the lanes turn a page when it reaches the right edge.
    function setPlayhead(root, state, follow) {
        const view = TLof().get(root);
        if (!view || !state.project) return;
        Ruler().placePlayhead(view, state.frame);
        if (TLof().markKeys) TLof().markKeys(view, state.frame);
        const at = view.playheadX - view.scrollLeft;
        if (follow && view.visible && (at > view.visible - 48 || at < 0)) scrollTo(view, view.playheadX - 96);
    }
    // Scrolls so that a frame is in view, with some room before it.
    function revealFrame(root, state, frame) {
        const view = TLof().get(root);
        if (!view || !view.visible) return;
        const x = frame * view.k, at = x - view.scrollLeft;
        if (at < 24 || at > view.visible - 24) scrollTo(view, x - view.visible * .35);
    }
    // The zoom that shows the whole project.
    function fitZoom(root, project) {
        const view = TLof().get(root), visible = Math.max(120, (view && view.visible || 800) - 24);
        return clamp(visible / (Math.max(5, projectEnd(project) / fpsOf(project)) * BASE_PX_PER_SECOND), MIN_ZOOM, MAX_ZOOM);
    }

    // A drag edits the clip (a move changes track and start; an edge trims the source, where the offset follows the
    // speed or ramp via headShift). linkedIds lists the partners of an edge on the same frame: each keeps its own
    // media limits and the drag stops where the first of them stops. Returns the edited copy, or null when invalid.
    function dragClip(before, clipId, mode, delta, targetTrackId, snapFrames, extraPoints, linkedIds) {
        const project = clone(before), source = clipFor(project, clipId);
        const max = maxOf(project);
        if (!source || source.track.locked) return null;
        const clip = source.clip, asset = project.assets.find(item => item.id === clip.asset_id);
        const extra = Array.isArray(extraPoints) ? extraPoints.filter(Number.isFinite) : [];
        if (mode === 'move') {
            const target = trackFor(project, targetTrackId) || source.track;
            if (target.locked || !accepts(target, asset)) return null;
            let start = clamp(clip.start + delta, 0, max - clip.duration);
            const edges = target.clips.filter(item => item.id !== clip.id).flatMap(item => [item.start, item.start + item.duration]).concat(extra);
            const positions = [0, ...edges, ...edges.map(edge => edge - clip.duration)];
            const nearby = positions.filter(point => point >= 0 && point <= max - clip.duration && Math.abs(point - start) <= snapFrames);
            nearby.sort((a, b) => Math.abs(a - start) - Math.abs(b - start));
            if (nearby.length) start = nearby[0];
            clip.start = start;
            if (target !== source.track) {
                source.track.clips = source.track.clips.filter(item => item.id !== clip.id);
                target.clips.push(clip);
            }
        } else {
            const members = [clip];
            (linkedIds || []).forEach(id => { const found = id !== clipId ? clipFor(project, id) : null; if (found && !found.track.locked) members.push(found.clip); });
            const media = item => { const a = project.assets.find(x => x.id === item.asset_id); return a && a.kind !== 'image' ? a : null; };
            const speedOf = item => (Number(item.speed) > 0 ? Number(item.speed) : 1), FX = window.VideoStudioEffects;
            const room = item => (FX.hasRamp(item) ? FX.headroom(item) : Math.floor(item.offset / speedOf(item) + 1e-9));
            let lo = -Infinity, hi = Infinity;
            if (mode === 'start') {
                members.forEach(item => {
                    const mTrack = clipFor(project, item.id)?.track;
                    const ordered = mTrack ? mTrack.clips.slice().sort((a, b) => a.start - b.start) : [];
                    const prev = ordered[ordered.indexOf(item) - 1];
                    const minStart = prev ? (prev.transition ? prev.start + prev.duration - prev.transition.duration : prev.start + prev.duration) : 0;
                    lo = Math.max(lo, minStart - item.start, media(item) ? -room(item) : -item.start);
                    hi = Math.min(hi, item.duration - 1);
                });
            } else {
                members.forEach(item => {
                    const mTrack = clipFor(project, item.id)?.track;
                    const ordered = mTrack ? mTrack.clips.slice().sort((a, b) => a.start - b.start) : [];
                    const next = ordered[ordered.indexOf(item) + 1];
                    const maxEnd = next ? (item.transition ? next.start + item.transition.duration : next.start) : max;
                    const a = media(item), speed = speedOf(item);
                    const sourceMax = !a ? max : FX.hasRamp(item) ? FX.maxDurationFor(item, Number(a.duration_frames), item.offset) : Math.floor((Number(a.duration_frames) - 1 - item.offset) / speed + 1e-9) + 1;
                    lo = Math.max(lo, 1 - item.duration);
                    hi = Math.min(hi, maxEnd - (item.start + item.duration), Math.min(sourceMax, max - item.start) - item.duration);
                });
            }
            const edge = mode === 'start' ? clip.start : clip.start + clip.duration;
            let actual = clamp(delta, lo, hi);
            if (snapFrames > 0) {
                const edges = project.tracks.flatMap(t => t.clips.filter(item => !members.includes(item)).flatMap(item => [item.start, item.start + item.duration]));
                const nearby = [0, ...edges, ...extra].filter(point => Math.abs(point - (edge + actual)) <= snapFrames);
                nearby.sort((a, b) => Math.abs(a - (edge + actual)) - Math.abs(b - (edge + actual)));
                if (nearby.length) actual = clamp(nearby[0] - edge, lo, hi);
            }
            members.forEach(item => {
                if (mode === 'start') {
                    const head = media(item) ? FX.headShift(item, actual) : { offset: 0, ramp: null };
                    item.offset = head.offset; if (head.ramp) item.ramp = head.ramp;
                    item.start += actual;
                    item.duration -= actual;
                } else item.duration += actual;
                item.fade_in = Math.min(item.fade_in, item.duration);
                item.fade_out = Math.min(item.fade_out, item.duration);
            });
        }
        clip.fade_in = Math.min(clip.fade_in, clip.duration);
        clip.fade_out = Math.min(clip.fade_out, clip.duration);
        repairTransitions(project);
        return validTimeline(project) ? project : null;
    }

    function attach(root, options) {
        let drag = null, scrub = false, band = null, grip = null, suppressClick = false, scrollFrame = 0, edgeFrame = 0, zoomFrame = 0, zoomBy = null, dragKind = '', pointer = null, lastDown = { id: '', at: -1e9 };
        const s = () => options.state, Edit = () => window.VideoStudioEdit, TL = TLof(), P = window.VideoStudioParts;
        const abort = new AbortController(), signal = abort.signal, on = (target, name, fn, more) => target.addEventListener(name, fn, Object.assign({ signal }, more));
        const look = () => TL.get(root), paint = () => render(root, options);

        function pps() { return BASE_PX_PER_SECOND * (s().zoom || 1); }
        // The frame under a pointer position.
        function frameAt(clientX) {
            const view = look();
            return clamp(Math.round((clientX - view.content.getBoundingClientRect().left - view.headW) / view.k), 0, maxOf(s().project));
        }
        function snapFrames() { return s().snap === false ? 0 : Math.max(1, Math.round(8 / pps() * fpsOf(s().project))); }
        function tool() { return s().readonly ? 'select' : s().tool || 'select'; }
        // Snap points besides clip edges and 0: the playhead, the in/out points and the markers (without the dragged one).
        function extras(markerId) { return options.snapExtras ? options.snapExtras(markerId) : [s().frame]; }

        /* ---- zoom ---- */
        function zoomed() { Ruler().storeZoom(s()); if (options.onZoom) options.onZoom(s().zoom); }
        // The point under the pointer keeps its place; without a pointer the playhead does when it is in view, or the middle.
        function setZoom(value, clientX) {
            const view = look();
            if (!view) return;
            view.scrollLeft = view.scroll.scrollLeft;
            const head = s().frame * view.k - view.scrollLeft, inView = head >= 0 && head <= view.visible;
            const x = clientX != null ? clamp(clientX - view.scroll.getBoundingClientRect().left - view.headW, 0, view.visible) : inView ? head : view.visible / 2, frame = (view.scrollLeft + x) / view.k;
            s().zoom = clamp(value, MIN_ZOOM, MAX_ZOOM);
            s().scrollHint = Math.max(0, frame * pps() / view.fps - x);
            paint();
            zoomed();
        }
        // Zoom so that `seconds` of timeline fill the lanes; the anchor time stays `anchorOffset` px into the lanes.
        function zoomToSpan(seconds, anchorSeconds, anchorOffset) {
            const view = look();
            s().zoom = Nav().zoomForSpan(seconds, Math.max(1, view && view.visible || 800), { min: MIN_ZOOM, max: MAX_ZOOM, basePx: BASE_PX_PER_SECOND });
            s().scrollHint = Math.max(0, anchorSeconds * pps() - anchorOffset);
            paint();
            zoomed();
        }

        // The blade cuts at the pointer; with snapping on it lands on the playhead, an in/out point or a marker nearby.
        function bladeFrame(clientX) {
            const frame = frameAt(clientX), range = snapFrames();
            return range ? frame + Edit().snapDelta([frame], 0, extras().filter(Number.isFinite), range) : frame;
        }
        // Dragging onto another track of the same kind moves the clips that many tracks within the kind.
        function trackShift(project, fromId, toId) {
            const from = trackFor(project, fromId), to = trackFor(project, toId);
            if (!from || !to || from.kind !== to.kind) return 0;
            const list = project.tracks.filter(track => track.kind === from.kind);
            return list.indexOf(to) - list.indexOf(from);
        }
        function endTrimMode() { s().trimMode = ''; delete root.dataset.trimMode; delete root.dataset.drag; }

        // Applies the current gesture to a copy of the project taken when it started. Returns the copy, the edit result, the
        // frame the preview should show (-1 keeps the playhead) and what the bubble and the snap line need. The snap points
        // come from the gesture's start: the trim peek moves the playhead to the edited edge while dragging.
        function applyGesture(event, delta) {
            const E = Edit(), before = drag.before, project = clone(before), range = snapFrames(), extra = drag.extra;
            const source = clipFor(before, drag.clipId), anchor = source.clip, end = anchor.start + anchor.duration, ownTrack = source.track.clips.map(clip => clip.id);
            const settled = id => clipFor(project, id)?.clip;
            const snap = (edges, skip) => { const points = E.snapPoints(before, skip, extra), d = E.snapDelta(edges, delta, points, range); return [d, TL.snapped(edges.map(edge => edge + d), points, range)]; };
            if (drag.type === 'move') {
                const [d, line] = snap([anchor.start, end], drag.ids);
                const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-track-row]');
                const mode = event.ctrlKey || event.metaKey ? 'insert' : 'overwrite';
                return { project, line, result: E.moveClips(project, drag.ids, anchor.id, d, trackShift(before, drag.trackId, row?.dataset.trackRow), mode, { magnetic: !!s().magnetic }), peek: -1 };
            }
            // Linked partners move with the edge, so their edges are no snap points.
            if (drag.op === 'ripple') {
                const [d, line] = drag.edge === 'end' ? snap([end], ownTrack.concat(drag.linked || [])) : [delta, NaN];
                const result = E.rippleTrim(project, [anchor.id].concat(drag.linked || []), drag.edge, d), clip = settled(anchor.id);
                return { project, line, result, peek: clip ? (drag.edge === 'end' ? clip.start + clip.duration - 1 : clip.start) : -1 };
            }
            if (drag.op === 'roll') {
                const pairs = drag.pairs || [drag.pair], [d, line] = snap([clipFor(before, drag.pair[1]).clip.start], pairs.flat());
                const result = E.roll(project, pairs, d), right = settled(drag.pair[1]);
                return { project, line, result, peek: right ? right.start : -1 };
            }
            if (drag.op === 'slip') return { project, line: NaN, result: E.slip(project, drag.group && drag.group.length ? drag.group : [anchor.id], delta), peek: anchor.start };
            const slideIds = drag.group && drag.group.length ? drag.group : [anchor.id], [d, line] = snap([anchor.start, end], ownTrack.concat(slideIds));
            const result = E.slide(project, slideIds, d), clip = settled(anchor.id);
            return { project, line, result, peek: clip ? clip.start : -1 };
        }
        // The value beside the pointer: the new start of a moved clip, the new length of a trimmed one, each with the change.
        function showValue(line) {
            const view = look(), project = s().project, esc = options.esc, time = frame => esc(Time().formatTime(frame, project));
            TL.snapMark(view, line);
            if (drag.type === 'marker' || drag.type === 'range') {
                const name = drag.type === 'range' ? esc(drag.edge === 'in' ? options.label('markIn', 'In') : options.label('markOut', 'Out')) + ' ' : '';
                TL.bubble(view, name + time(drag.at), view.headW + drag.at * view.k, view.scroll.scrollTop + view.rulerH + 24);
                return;
            }
            const found = clipFor(project, drag.clipId), old = clipFor(drag.before, drag.clipId).clip;
            if (!found) { TL.bubble(view, null); return; }
            const { clip, track } = found, edge = drag.type === 'edge' ? drag.mode : drag.edge, middle = Math.min(clip.duration * view.k / 2, 80), more = TL.difference;
            let html = '', x = clip.start * view.k + middle;
            if (drag.type === 'move') html = `${time(clip.start)} ${more(view, clip.start - old.start)}`;
            else if (drag.op === 'slip') html = `${esc(options.label('tlSource', 'Source'))} ${time(clip.offset)}`;
            else if (drag.op === 'slide') html = `${esc(options.label('trimSlide', 'Slide'))} ${more(view, clip.start - old.start)}`;
            else {
                html = `${TL.seconds(view, clip.duration, 2)} ${more(view, clip.duration - old.duration)}`;
                if (drag.op) html = `${esc(options.label(drag.op === 'roll' ? 'trimRoll' : 'trimRipple', drag.op))} ${html}`;
                x = (edge === 'start' ? clip.start : clip.start + clip.duration) * view.k;
            }
            TL.bubble(view, html, view.headW + x, TL.rowTop(view, track.id) - 2);
        }

        /* ---- markers and in/out points: the ruler module moves them, the timeline keeps the drag state ---- */
        function rulerHost() { return { state: s(), options, pps: pps(), snapFrames: snapFrames(), render: paint }; }
        function rulerDown(event, next) {
            if (!next) return;
            drag = Object.assign(next, { scroll: look().scrollLeft });
            s().timelineDragging = true;
            root.dataset.drag = next.type;
            capture(event);
            clearTimeout(s().autosaveTimer);
            event.preventDefault();
        }
        // A click on a flag seeks to it; until the shell provides onMarkerClick, through onFrame.
        function markerClick(id) {
            if (options.onMarkerClick) { options.onMarkerClick(id); return; }
            const marker = (s().project.markers || []).find(item => item.id === id);
            if (marker) options.onFrame(marker.frame);
        }

        /* ---- the running gesture ---- */
        function pointerMove(event) {
            if (!drag && !scrub && !band && !grip) return;
            pointer = { clientX: event.clientX, clientY: event.clientY, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey };
            follow(pointer);
            if (!edgeFrame && edgeSpeed()) edgeFrame = requestAnimationFrame(edgeScroll);
        }
        function follow(event) {
            const view = look();
            if (!view) return;
            if (grip) { grip.move(event); return; }
            if (scrub) { options.onFrame(frameAt(event.clientX)); return; }
            if (band) { moveBand(event); return; }
            if (!drag || s().readonly) return;
            if (drag.epoch !== s().projectEpoch || drag.projectId !== s().projectId) {
                drag = null; view.hold = null; s().timelineDragging = false; endTrimMode(); TL.clearFeedback(view); return;
            }
            // The way since the press, with what the lanes scrolled in between. The first pixels are not a drag yet.
            const way = event.clientX - drag.x + view.scrollLeft - drag.scroll;
            if (!drag.live && Math.hypot(way, event.clientY - (drag.y == null ? event.clientY : drag.y)) < 3) return;
            drag.live = true;
            if (drag.type === 'marker' || drag.type === 'range') {
                Ruler()[drag.type === 'marker' ? 'markerMove' : 'rangeMove'](rulerHost(), drag, { clientX: drag.x + way });
                showValue(drag.extra.includes(drag.at) ? drag.at : NaN);
                return;
            }
            const delta = Math.round(way / pps() * fpsOf(s().project));
            let line = NaN;
            if (drag.type === 'edge') {
                const next = dragClip(drag.before, drag.clipId, drag.mode, delta, '', snapFrames(), drag.extra, drag.linked);
                drag.invalid = !next; drag.reason = '';
                if (!next) return;
                s().project = next;
                const clip = clipFor(next, drag.clipId).clip, edge = drag.mode === 'start' ? clip.start : clip.start + clip.duration;
                line = TL.snapped([edge], Edit().snapPoints(drag.before, [drag.clipId].concat(drag.linked || []), drag.extra), snapFrames());
            } else {
                const { project, result, peek, line: at } = applyGesture(event, delta);
                // Reaching a limit is not an error: the edit stops there, like hitting a wall.
                const unchanged = result === 'nothing' || result === 'bounds';
                drag.invalid = result !== true && !unchanged;
                drag.reason = drag.invalid ? result : '';
                if (drag.invalid) return;
                s().project = result === true ? project : clone(drag.before);
                if (result === true) line = at;
                if (result === true && peek >= 0 && options.onPeek) options.onPeek(peek);
            }
            drag.moved = drag.moved || delta !== 0;
            options.onPreviewChange();
            paint();
            showValue(line);
        }
        // Near an edge the lanes scroll under a pointer that holds something, faster the further it is out.
        function edgeSpeed() {
            const view = look();
            if (!pointer || !view || grip || drag && !drag.live || band && !band.live) return null;
            const box = view.scroll.getBoundingClientRect(), push = (over, size) => clamp(over / size, 0, 1.5) * 16;
            const x = push(pointer.clientX - box.right + 28, 28) - push(box.left + view.headW + 20 - pointer.clientX, 28);
            const y = scrub || drag && drag.type !== 'move' ? 0 : push(pointer.clientY - box.bottom + 16, 24) - push(box.top + view.rulerH + 12 - pointer.clientY, 24);
            return x > 0 || x < 0 && view.scrollLeft > 0 || y ? { x, y } : null;
        }
        function edgeScroll() {
            edgeFrame = 0;
            const speed = drag || scrub || band ? edgeSpeed() : null, view = look();
            if (!speed) return;
            const left = view.scroll.scrollLeft, top = view.scroll.scrollTop;
            view.scroll.scrollLeft += speed.x; view.scroll.scrollTop += speed.y;
            if (view.scroll.scrollLeft === left && view.scroll.scrollTop === top) return;
            refreshView();
            follow(pointer);
            edgeFrame = requestAnimationFrame(edgeScroll);
        }

        // Rubber band on empty space: it starts after 4 px, marks the clips it touches and selects them on release
        // (Shift/Ctrl adds to the selection).
        function moveBand(event) {
            const view = look(), rect = view.content.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
            if (!band.live) {
                if (Math.hypot(x - band.x, y - band.y) < 4) return;
                band.live = true;
                view.band.hidden = false;
                capture(band);
            }
            const left = Math.max(view.headW, Math.min(band.x, x)), right = Math.max(band.x, x), top = Math.max(view.rulerH, Math.min(band.y, y)), bottom = Math.max(band.y, y), hits = [];
            view.band.style.cssText = `left:${left}px;top:${top}px;width:${Math.max(0, right - left)}px;height:${Math.max(0, bottom - top)}px`;
            view.order.forEach(track => {
                const row = view.rows.get(track.id), from = row.el.offsetTop;
                if (from < bottom && from + row.height > top) track.clips.forEach(clip => { if (view.headW + clip.start * view.k < right && view.headW + (clip.start + clip.duration) * view.k > left) hits.push(clip.id); });
            });
            band.ids = band.additive ? Array.from(new Set(band.base.concat(hits))) : hits;
            view.picked = new Set(band.ids);
            TL.syncClips(view);
        }
        function finishBand(cancelled) {
            const done = band, view = look();
            band = null;
            if (view) { view.picked = null; view.band.hidden = true; }
            if (!done.live) return; // a plain click: the click handler seeks and deselects
            suppressClick = true;
            if (!cancelled) options.onSelectMany(done.ids, done.ids[done.ids.length - 1] || '', done.altKey);
            paint();
        }

        // Gestures capture the pointer on the timeline container, so the release arrives even outside the window; a lost
        // capture or a window switch cancels the gesture.
        function capture(event) { try { root.setPointerCapture(event.pointerId); } catch (_) { /* synthetic or finished pointer */ } }
        function cancelGesture() { if (drag || scrub || band || grip) pointerUp({ type: 'pointercancel' }); }
        function pointerUp(event) {
            const view = look(), cancelled = event?.type === 'pointercancel';
            pointer = null;
            if (grip) { const done = grip; grip = null; delete root.dataset.drag; suppressClick = done.up(cancelled) || suppressClick; return; }
            if (scrub) { scrub = false; if (view) Ruler().showStamp(view, false); return; }
            if (band) { finishBand(cancelled); return; }
            if (!drag) return;
            const { before, invalid, reason, moved, type, markerId, clipId, ids, unlinked, many, toggles } = drag;
            const current = drag.epoch === s().projectEpoch && drag.projectId === s().projectId;
            drag = null;
            s().timelineDragging = false;
            endTrimMode();
            if (view) { view.hold = null; TL.clearFeedback(view); }
            if (type === 'trim' && options.onPeekEnd) options.onPeekEnd();
            if (!current) return;
            // A press on a marker that did not move seeks to it. The timeline is not re-rendered here, so the click and
            // double-click that follow still find the flag (a re-render would replace it).
            if (type === 'marker' && !moved) {
                suppressClick = true;
                if (!cancelled) markerClick(markerId);
                if (options.onDragEnd) options.onDragEnd();
                return;
            }
            if (moved) suppressClick = true;
            let changed = false;
            if (cancelled || s().readonly) {
                s().project = before;
                suppressClick = true;
                options.onPreviewChange();
            } else if (JSON.stringify(before) !== JSON.stringify(s().project)) {
                changed = true;
                options.onChange(type === 'marker' || type === 'range' ? type : 'timeline', before);
            }
            // The click after a captured press never reaches the clip, so a press without movement ends here: on a clip of a
            // multi-selection it selects only that clip (its link group unless Alt), with Shift on an edge it changes the
            // selection.
            else if (toggles && !moved && options.onToggleSelect) options.onToggleSelect(clipId);
            else if (type === 'move' && !moved && (ids.length > 1 || many)) options.onSelect(clipId, unlinked);
            if (!changed && !cancelled && invalid && options.onInvalid) options.onInvalid(reason);
            if (options.onDragEnd) options.onDragEnd();
            paint();
        }

        function click(event) {
            // A drag or rubber band ends with a click on whatever lies under the pointer; ignore it once.
            if (suppressClick) { suppressClick = false; return; }
            const markerEl = event.target.closest('[data-marker-id]');
            if (markerEl) { markerClick(markerEl.dataset.markerId); return; }
            const action = event.target.closest('[data-action]');
            if (action) {
                const id = s().selectedClipId, name = action.dataset.action;
                if (name === 'zoom-in' || name === 'zoom-out') setZoom((s().zoom || 1) * (name === 'zoom-in' ? 1.25 : 0.8));
                else if (name === 'zoom-fit') { s().zoom = fitZoom(root, s().project); s().scrollHint = 0; paint(); zoomed(); }
                else if (name === 'snap') { s().snap = s().snap === false; if (options.onSnap) options.onSnap(s().snap); paint(); }
                else if (name === 'track-menu') P.openAddTrackMenu(s(), action);
                else if (name === 'linked') { /* a choice of this viewer: the workspace keeps it */ }
                else if (options.onCommand && options.onCommand(name)) { /* tools, magnetic and selection edits */ }
                else if (id && !s().readonly) options.onAction(name, id);
                return;
            }
            // Head buttons: targets, solo and the menu are view settings and work read-only too (the project changes are
            // disabled there).
            const trackAction = event.target.closest('[data-track-action]');
            if (trackAction) {
                options.onTrackAction(trackAction.closest('[data-track-row]').dataset.trackRow, trackAction.dataset.trackAction, trackAction);
                return;
            }
            const clipEl = event.target.closest('[data-clip-id]');
            if (clipEl && event.target.closest('[data-key-rows]')) { options.onKeyRows(clipEl.dataset.clipId); return; }
            if (clipEl) {
                if (tool() === 'blade') {
                    if (options.onBlade) options.onBlade(clipEl.dataset.trackId, bladeFrame(event.clientX), event.shiftKey, event.altKey);
                    return;
                }
                if ((event.shiftKey || event.ctrlKey || event.metaKey) && options.onToggleSelect) options.onToggleSelect(clipEl.dataset.clipId);
                else options.onSelect(clipEl.dataset.clipId, event.altKey);
                paint();
                return;
            }
            if (event.target.closest('.vs-track-lane')) {
                options.onFrame(frameAt(event.clientX));
                if (s().selectedClipId) { options.onSelect(''); paint(); }
            }
        }

        // A track rename that is still open when a press begins is committed first, as its own undo step (the same path
        // as Enter). The gestures below set timelineDragging and mutate refuses edits while it is set, so a rename left to
        // the focus change that follows would be dropped. The commit repaints the timeline: the pressed element is looked
        // up again. A press inside the field itself keeps it open.
        function commitOpenRename(event) {
            const field = root.querySelector('[data-track-rename]');
            if (!field || !options.onTrackRename || field.contains(event.target)) return event.target;
            options.onTrackRename(field.dataset.trackRename, field.value);
            if (root.contains(event.target)) return event.target;
            return document.elementFromPoint(event.clientX, event.clientY) || event.target;
        }

        function pointerDown(event) {
            suppressClick = false;
            root.classList.add('is-pointing');
            if (event.button === 0) takeFocus();
            if (event.button !== 0 || !look() || !s().project) return;
            const hit = commitOpenRename(event), view = look(), readonly = s().readonly, finger = P.touchDown ? P.touchDown(s(), event) : '';
            // A finger scrolls and taps; its other gestures come from video-studio-phone.js.
            if (finger === 'taken') return;
            const edgeEl = hit.closest('[data-range-edge]'), markerEl = finger === 'ruler' ? null : hit.closest('[data-marker-id]');
            if (edgeEl && !readonly) { rulerDown(event, Ruler().rangeDrag(rulerHost(), event, edgeEl.dataset.rangeEdge)); return; }
            if (markerEl && !readonly) { rulerDown(event, Ruler().markerDrag(rulerHost(), event, markerEl.dataset.markerId)); return; }
            if (markerEl) return;
            if (hit.closest('[data-ruler]')) {
                scrub = true;
                capture(event);
                if (options.onScrubStart) options.onScrubStart();
                options.onFrame(frameAt(event.clientX));
                Ruler().showStamp(view, true);
                event.preventDefault();
                return;
            }
            const clipEl = hit.closest('[data-clip-id]');
            if (!clipEl) {
                if (hit.closest('.vs-tl-content') && !hit.closest('.vs-track-label, .vs-kf-strip, .vs-ruler') && !readonly && options.onSelectMany) {
                    const rect = view.content.getBoundingClientRect();
                    band = { x: event.clientX - rect.left, y: event.clientY - rect.top, pointerId: event.pointerId, additive: event.shiftKey || event.ctrlKey || event.metaKey, altKey: event.altKey, base: options.selectedIds ? options.selectedIds() : [], ids: [], live: false };
                }
                return;
            }
            // The diamond in the head of a clip is a button: its click opens the rows, a press moves nothing.
            if (hit.closest('[data-key-rows]')) return;
            const E = Edit(), id = clipEl.dataset.clipId, unlinked = event.altKey, target = clipFor(s().project, id), mode = tool();
            const onCut = mode === 'select' && !!hit.closest('[data-transition]');
            s().txSelected = onCut ? id : '';
            if (onCut) {
                options.onSelect(id, unlinked);
                if (P.setInspectorTab) P.setInspectorTab(s(), 'motion');
                suppressClick = true;
                paint();
                focusClip(id);
                event.preventDefault();
                return;
            }
            if (readonly || mode === 'blade' || !target || target.track.locked) return;
            // The second press on a title opens its text.
            const twice = lastDown.id === id && event.timeStamp - lastDown.at < 380 && mode === 'select';
            lastDown = { id, at: event.timeStamp };
            if (twice && target.clip.text) { openText(id, unlinked); suppressClick = true; event.preventDefault(); return; }
            const handle = hit.closest('[data-trim]')?.dataset.trim || '', selected = !!(options.isSelected && options.isSelected(id)), modifier = event.shiftKey || event.ctrlKey || event.metaKey;
            if (mode === 'select' && !event.ctrlKey && !event.metaKey && hit.closest('[data-fade], [data-volume]')) {
                if (!selected) { options.onSelect(id, unlinked); paint(); }
                grip = TL.press({ view, s: s(), options, render: paint }, event, hit, id);
                if (grip) { root.dataset.drag = hit.closest('[data-fade]') ? 'fade' : 'volume'; capture(event); focusClip(id); event.preventDefault(); return; }
            }
            // Shift/Ctrl+click changes the selection on click and never starts a move. Shift on an edge closes the gap that
            // the trim leaves; the trim tool still trims.
            const ripples = mode === 'select' && !!handle && event.shiftKey && !event.ctrlKey && !event.metaKey;
            if (mode !== 'trim' && modifier && !ripples) return;
            // An unselected clip selects its link group before the gesture is built (Alt: the clip alone). The drag below
            // then reads the selection, so a move never adds partners on top of it.
            if (!selected && !ripples) options.onSelect(id, unlinked);
            // The snap points are taken now (see applyGesture).
            const common = { clipId: id, x: event.clientX, y: event.clientY, scroll: view.scrollLeft, live: false, extra: extras(), before: clone(s().project), epoch: s().projectEpoch, projectId: s().projectId, moved: false, invalid: false, reason: '', toggles: ripples };
            if (mode === 'trim' || ripples) {
                // A cut between two clips rolls (Shift: ripple), a free edge ripples, the body slips (Alt: slides).
                // Link partners follow an edge on the same frame (Alt: they do not); a roll rolls their cuts too.
                const pair = handle && !event.shiftKey ? E.neighborAt(s().project, id, handle) : null;
                const op = handle ? (pair ? 'roll' : 'ripple') : event.altKey ? 'slide' : 'slip';
                const linked = handle && !unlinked ? E.linkedEdges(s().project, id, handle) : [];
                const pairs = pair ? [pair].concat(linked.filter(item => item !== id).map(item => E.neighborAt(s().project, item, handle)).filter(Boolean)) : null;
                const group = !handle && !unlinked ? E.linkGroup(s().project, id) : [];
                drag = Object.assign(common, { type: 'trim', op, edge: handle, pair, pairs, linked, group });
                s().trimMode = op; root.dataset.trimMode = op;
            } else if (handle) {
                drag = Object.assign(common, { type: 'edge', mode: handle, linked: unlinked ? [] : E.linkedEdges(s().project, id, handle) });
            } else {
                // Alt moves the clicked clip alone; otherwise the drag moves the selection, which holds the whole group now.
                const picked = options.selectedIds ? options.selectedIds() : [];
                drag = Object.assign(common, { type: 'move', trackId: target.track.id, ids: unlinked || !picked.includes(id) ? [id] : picked, unlinked, many: picked.length > 1 });
            }
            // Film strips keep their pictures in place while the edges move over them.
            view.hold = new Map(common.before.tracks.flatMap(track => track.clips).filter(clip => drag.type !== 'move' || !drag.ids.includes(clip.id)).map(clip => [clip.id, clip]));
            s().timelineDragging = true;
            root.dataset.drag = drag.type;
            capture(event);
            clearTimeout(s().autosaveTimer);
            if (P.tips) P.tips.hide(s());
            // preventDefault also stops the browser from focusing the pressed clip; focus it here so the clip shortcuts
            // (Delete, S, Ctrl+L, Shift+E…) reach the editor after a click.
            focusClip(id);
            event.preventDefault();
        }
        // A press here belongs to the timeline: a field elsewhere takes over its value now, before a gesture holds the project,
        // and the keys of the editor work afterwards.
        function takeFocus() {
            const app = root.closest('.vs-app'), active = document.activeElement;
            if (app && active !== app && !root.contains(active)) app.focus({ preventScroll: true });
        }
        function focusClip(id) { root.querySelector(`[data-clip-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); }
        function openText(id, unlinked) {
            options.onSelect(id, unlinked);
            if (P.setInspectorTab) P.setInspectorTab(s(), 'text');
            paint();
            const field = s().q && s().q('[data-inspector] [data-text-field="text"]');
            if (field) { field.focus(); field.select(); }
        }

        // Double-click opens a marker's popover or the text of a title, or renames a track. A marker press captures the pointer, so the
        // double-click can arrive on the timeline itself; the element under the pointer decides then.
        function dblclick(event) {
            if (s().readonly || !event.target.closest) return;
            const under = document.elementFromPoint(event.clientX, event.clientY);
            const markerEl = event.target.closest('[data-marker-id]') || (under && root.contains(under) ? under.closest('[data-marker-id]') : null);
            if (markerEl) { if (options.onMarkerEdit) options.onMarkerEdit(markerEl.dataset.markerId, markerEl); return; }
            const name = event.target.closest('[data-track-name]');
            if (name) { options.onTrackAction(name.dataset.trackName, 'rename', name); return; }
            const title = under && root.contains(under) && !event.ctrlKey && !event.metaKey ? under.closest('.vs-clip-text') : null;
            if (title && s().selectedClipId === title.dataset.clipId && tool() === 'select') TL.openText(s());
        }

        /* ---- drag and drop: tracks by their heads, media from the library ---- */
        function dragStart(event) {
            if (s().readonly) { event.preventDefault(); return; }
            const trackLabel = event.target.closest('[data-track-drag]');
            if (!trackLabel) return;
            dragKind = (trackFor(s().project, trackLabel.dataset.trackDrag) || {}).kind || '';
            event.dataTransfer.setData('application/x-video-studio-track', trackLabel.dataset.trackDrag);
            event.dataTransfer.effectAllowed = 'move';
        }
        function clearMarker() {
            const view = look();
            if (view) TL.clearDrop(view);
            root.querySelectorAll('.vs-track-label.is-drop-above, .vs-track-label.is-drop-below').forEach(el => el.classList.remove('is-drop-above', 'is-drop-below'));
        }
        const dropHost = () => ({ view: look(), s: s(), options, snapFrames: snapFrames() });
        function dragOver(event) {
            const types = Array.from(event.dataTransfer && event.dataTransfer.types || []), labelEl = event.target.closest('.vs-track-label');
            // A track head can be dropped on a head: the upper or lower half decides above or below.
            if (labelEl && !s().readonly && types.includes('application/x-video-studio-track')) {
                // Tracks reorder within their kind only: a head of another kind shows no drop line and takes no drop.
                const overTrack = trackFor(s().project, labelEl.closest('[data-track-row]').dataset.trackRow), rect = labelEl.getBoundingClientRect(), above = event.clientY < rect.top + rect.height / 2;
                clearMarker();
                if (dragKind && overTrack && overTrack.kind !== dragKind) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                labelEl.classList.add(above ? 'is-drop-above' : 'is-drop-below');
                return;
            }
            const lane = event.target.closest('.vs-track-lane');
            if (s().readonly || !lane) { clearMarker(); return; }
            event.preventDefault();
            if (!types.includes('application/x-video-studio-asset')) { event.dataTransfer.dropEffect = types.includes('Files') ? 'copy' : 'move'; return; }
            const spot = TL.dragMedia(dropHost(), lane.dataset.trackId, frameAt(event.clientX), event.ctrlKey || event.metaKey);
            event.dataTransfer.dropEffect = spot && spot.refused && trackFor(s().project, lane.dataset.trackId)?.locked ? 'none' : 'copy';
        }
        function drop(event) {
            const labelEl = event.target.closest('.vs-track-label'), reorderFrom = event.dataTransfer.getData('application/x-video-studio-track');
            if (labelEl && reorderFrom && !s().readonly) {
                event.preventDefault();
                clearMarker();
                const rowId = labelEl.closest('[data-track-row]').dataset.trackRow, rect = labelEl.getBoundingClientRect();
                if (reorderFrom !== rowId) options.onReorderTrack(reorderFrom, rowId, event.clientY < rect.top + rect.height / 2 ? 'above' : 'below');
                return;
            }
            const lane = event.target.closest('.vs-track-lane');
            if (!lane || s().readonly) { clearMarker(); return; }
            event.preventDefault();
            const project = s().project, track = trackFor(project, lane.dataset.trackId), assetId = event.dataTransfer.getData('application/x-video-studio-asset'), insert = event.ctrlKey || event.metaKey;
            const pointed = clamp(frameAt(event.clientX), 0, maxOf(project) - 1), spot = assetId ? TL.dragMedia(dropHost(), lane.dataset.trackId, pointed, insert) : null;
            clearMarker();
            if (!track || track.locked) return;
            // Dropping media overwrites at the drop point; Ctrl inserts and moves later clips. It lands where the ghost was.
            // A head dropped on a lane goes above that track.
            if (assetId) options.onDropAsset(assetId, track.id, spot && !spot.refused && !spot.lut && spot.trackId === track.id ? clamp(spot.start, 0, maxOf(project) - 1) : pointed, insert ? 'insert' : 'overwrite', event.dataTransfer.getData('application/x-video-studio-part'));
            else if (reorderFrom && reorderFrom !== track.id) options.onReorderTrack(reorderFrom, track.id, 'above');
        }

        // Leaving the rename field commits it (Enter commits, Escape cancels; see keyDown).
        function focusOut(event) {
            const rename = event.target.matches && event.target.matches('[data-track-rename]') ? event.target : null;
            if (rename && rendering !== root && options.onTrackRename) options.onTrackRename(rename.dataset.trackRename, rename.value);
        }
        // Ctrl/Cmd+wheel zooms at the pointer; Shift+wheel, and the plain wheel when all tracks are in view, scrolls the lanes
        // sideways.
        function wheel(event) {
            const view = look();
            if (!view || !event.target.closest || !event.target.closest('.vs-timeline-scroll')) return;
            if (event.ctrlKey || event.metaKey) {
                event.preventDefault();
                zoomBy = { factor: (zoomBy ? zoomBy.factor : 1) * Math.exp(-event.deltaY * (event.deltaMode ? 25 : 1) * .0016), x: event.clientX };
                if (!zoomFrame) zoomFrame = requestAnimationFrame(() => { const { factor, x } = zoomBy; zoomFrame = 0; zoomBy = null; if (!s().disposed && s().project) setZoom((s().zoom || 1) * factor, x); });
                return;
            }
            const tall = view.scroll.scrollHeight > view.scroll.clientHeight + 1;
            if (event.shiftKey || !tall && !event.deltaX) { event.preventDefault(); view.scroll.scrollLeft += event.deltaY || event.deltaX; }
        }
        function keyDown(event) {
            suppressClick = false;
            const rename = event.target.closest && event.target.closest('[data-track-rename]');
            if (rename) {
                if (!options.onTrackRename) return;
                if (event.key === 'Enter') { event.preventDefault(); options.onTrackRename(rename.dataset.trackRename, rename.value); }
                else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); options.onTrackRename(rename.dataset.trackRename, null); }
                return;
            }
            const label = event.target.closest('.vs-track-label');
            if (label && event.key === 'F2' && !s().readonly) { event.preventDefault(); event.stopPropagation(); options.onTrackAction(label.dataset.trackDrag, 'rename', label); return; }
            const clip = event.target.closest('[data-clip-id]');
            if (clip && (event.key === 'Enter' || event.key === ' ') && !event.target.closest('button')) {
                event.preventDefault(); event.stopPropagation();
                options.onSelect(clip.dataset.clipId, event.altKey);
                paint();
                focusClip(clip.dataset.clipId);
            }
        }
        // Escape puts back what the running drag changed.
        function escape(event) {
            if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) root.classList.remove('is-pointing');
            if (event.key !== 'Escape' || !(drag || band || grip)) return;
            event.preventDefault(); event.stopImmediatePropagation();
            cancelGesture();
        }
        // The blade tool shows where it would cut, with Shift over all tracks.
        function hover(event) {
            const view = look();
            if (!view) return;
            const lane = tool() === 'blade' && !drag && !band && !scrub ? event.target.closest('.vs-track-lane') : null, row = lane && view.rows.get(lane.dataset.trackId);
            if (view.blade.hidden !== !row) view.blade.hidden = !row;
            if (!row) return;
            const top = event.shiftKey ? view.rulerH : row.el.offsetTop;
            view.blade.style.cssText = `top:${top}px;height:${event.shiftKey ? view.rowsHost.offsetHeight : row.height - 1}px;transform:translateX(${(view.headW + bladeFrame(event.clientX) * view.k).toFixed(1)}px)`;
        }
        function over(event) { const view = look(); if (view && !drag && !grip) TL.showHelp(view, event.target); }
        function leave() { const view = look(); if (view) view.blade.hidden = true; }
        // Right-click, the context-menu key and Shift+F10 open the marker, track, transition, clip or lane menu. A
        // keyboard-opened menu has no pointer position inside the target, so it anchors below the target.
        function contextMenu(event) {
            if (!event.target.closest || !s().project) return;
            const markerEl = event.target.closest('[data-marker-id]'), labelEl = event.target.closest('.vs-track-label'), cutEl = event.target.closest('[data-transition]');
            const clipEl = event.target.closest('[data-clip-id]'), lane = event.target.closest('.vs-track-lane');
            if (!markerEl && !labelEl && !clipEl && !lane) return;
            const anchor = markerEl || labelEl || cutEl || clipEl || lane, rect = anchor.getBoundingClientRect();
            const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
            const x = inside ? event.clientX : rect.left + Math.min(24, rect.width / 2), y = inside ? event.clientY : rect.bottom;
            const stop = () => { event.preventDefault(); event.stopPropagation(); };
            if (markerEl && options.onMarkerMenu) { stop(); options.onMarkerMenu(markerEl.dataset.markerId, x, y); return; }
            if (labelEl && options.onTrackMenu) { stop(); options.onTrackMenu(labelEl.closest('[data-track-row]').dataset.trackRow, x, y); return; }
            if (cutEl) { stop(); TL.transitionMenu(s(), options, clipEl.dataset.clipId, x, y); return; }
            if (!options.onContextMenu || (!clipEl && !lane)) return;
            stop();
            options.onContextMenu({ clipId: clipEl ? clipEl.dataset.clipId : '', trackId: anchor.dataset.trackId, frame: frameAt(x), x, y, invoker: clipEl });
        }
        // Scrolling draws the clips and the parts of the pictures that came into view and places the overview window.
        function refreshView() {
            const view = look();
            if (!view || !s().project || s().disposed) return;
            view.scrollLeft = view.scroll.scrollLeft;
            Ruler().placeBar(view);
            // A render that scrolled (a zoom) has drawn this place already.
            const { painted, scrollLeft } = view, keep = TL.keepOf(view), moved = view.drawnLeft !== scrollLeft;
            if (!moved && (view.quick || view.keep && !view.late)) return;
            view.drawnLeft = scrollLeft;
            if (moved) Ruler().follow(view);
            if (!view.keep || keep.from !== view.keep.from || keep.to !== view.keep.to) {
                TL.syncClips(view, 2);
                // New clips and new pictures take turns as long as everything in view has its picture.
                view.late = !!painted && painted.from <= scrollLeft && painted.to >= scrollLeft + view.visible;
                if (view.late || !view.keep) scheduleView();
                if (view.late) return;
            }
            view.late = false;
            TL.paintClips(view);
        }
        function scheduleView() { if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; refreshView(); }); }
        function onScroll(event) {
            if (event.target.classList && event.target.classList.contains('vs-timeline-scroll')) scheduleView();
        }
        // Another size of the panel changes the heights of the rows.
        const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (s().project && !s().disposed && root.clientWidth) paint(); }) : null;
        if (resize) resize.observe(root);
        on(root, 'click', click);
        on(root, 'pointerdown', pointerDown);
        on(root, 'pointermove', hover);
        on(root, 'pointerover', over);
        on(root, 'pointerleave', leave);
        on(root, 'contextmenu', contextMenu);
        on(root, 'dblclick', dblclick);
        on(root, 'dragstart', dragStart);
        on(root, 'dragover', dragOver);
        on(root, 'dragleave', event => { if (!root.contains(event.relatedTarget)) clearMarker(); });
        on(root, 'drop', drop);
        on(root, 'input', event => { if (event.target.matches('[data-zoom]')) setZoom(Ruler().zoomAt(Number(event.target.value))); });
        on(root, 'keydown', keyDown);
        on(root, 'focusout', focusOut);
        on(root, 'wheel', wheel, { passive: false });
        on(root, 'scroll', onScroll, { capture: true, passive: true });
        on(root, 'lostpointercapture', cancelGesture);
        on(window, 'pointermove', pointerMove);
        on(window, 'pointerup', pointerUp);
        on(window, 'pointercancel', pointerUp);
        on(window, 'keydown', escape, { capture: true });
        on(window, 'blur', cancelGesture);
        on(window, 'dragend', () => { dragKind = ''; clearMarker(); });
        const detachOverview = Ruler().attachOverview(root, { state: options.state, zoomToSpan });
        return function detach() {
            drag = null; scrub = false; band = null; grip = null; clearMarker(); s().timelineDragging = false; endTrimMode();
            [scrollFrame, edgeFrame, zoomFrame].forEach(cancelAnimationFrame);
            if (resize) resize.disconnect();
            detachOverview();
            abort.abort();
            TL.close(root);
        };
    }

    window.VideoStudioTimeline = { MIN_ZOOM, MAX_ZOOM, BASE_PX_PER_SECOND, MAX_TRACKS_PER_KIND, MAX_CLIPS, MAX_LINK_CLIPS, LABEL_COLORS, newId, frameToClock, shortClock, makeClip, trackCapacity, clipFor, accepts, projectEnd, validTimeline, validMarkers, repairTransitions, setTransition, transitionName, dragClip, displayOrder, render, setPlayhead, revealFrame, fitZoom, attach };
})();

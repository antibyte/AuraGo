(function () {
    'use strict';

    // Everything that shows time along the tracks: the ruler with its marker flags and the in/out bar, the playhead, the
    // zoom slider and the overview strip with its gestures (spec §4.5), and the drags of markers and in/out points (spec
    // §4.1, §4.3). Clip gestures live in video-studio-timeline.js, which keeps the drag state.
    // Lane positions: the track heads stick over the left of the scroll area, so the first visible lane px is the scroll
    // area's scrollLeft. The playhead moves without layout: the measures come from the last render (P.TL.measure).
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const TL = P.TL = P.TL || {};
    const Time = () => window.VideoStudioTime;
    const Nav = () => window.VideoStudioNavigation;
    const Timeline = () => window.VideoStudioTimeline;
    const Edit = () => window.VideoStudioEdit;
    const clone = value => JSON.parse(JSON.stringify(value));
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    const STEPS = [.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600], ZOOM_PREFIX = 'aurago.videoStudio.zoom.', PHONE_SECONDS = 24;
    // Markers stay sorted by frame, then id (the marker commands use the same order).
    const byFrame = (a, b) => a.frame - b.frame || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

    function inOutOf(project) {
        return { in: Number.isFinite(project.in_point) ? project.in_point : null, out: Number.isFinite(project.out_point) ? project.out_point : null };
    }
    // The frames between in and out; a missing point stands at the start or the end of the project. Null without both.
    function rangeOf(project) {
        const io = inOutOf(project);
        if (io.in == null && io.out == null) return null;
        const from = io.in == null ? 0 : io.in;
        return { from, to: io.out == null ? Math.max(from, Timeline().projectEnd(project)) : io.out, in: io.in != null, out: io.out != null };
    }
    function colorOf(marker) { return Timeline().LABEL_COLORS.includes(marker.color) ? marker.color : ''; }
    function colorStyle(marker) { const color = colorOf(marker); return color ? `;--vs-marker-color:var(--vs-label-${color})` : ''; }

    /* ---------------------------------------------------------------- ruler */
    // In/out bar, marker flags and ranges for `pps` px per second; `width` is the lane width in px. A flag shows its name as
    // far as there is room before the next one; the whole button takes the press, the flag inside is only drawn.
    function markup(options, project, pps, width) {
        const fps = Time().rate(project), esc = options.esc, range = rangeOf(project), x = frame => frame / fps * pps, px = value => value.toFixed(1) + 'px';
        let html = '';
        if (range) {
            const edge = (name, key, fallback) => `<b class="vs-range-edge" data-range-edge="${name}" title="${esc(options.label(key, fallback))}"><i></i></b>`;
            html += `<span class="vs-range-shade" style="left:${px(x(range.from))};width:${px(Math.max(2, Math.min(width, x(range.to)) - x(range.from)))}" aria-hidden="true">${range.in ? edge('in', 'markIn', 'In') : ''}${range.out ? edge('out', 'markOut', 'Out') : ''}</span>`;
        }
        const list = (project.markers || []).slice().sort(byFrame);
        list.forEach((marker, i) => {
            const own = marker.name || '', name = own || options.label('marker', 'Marker'), title = `${name} · ${Time().shortClock(marker.frame, project)}`, at = x(marker.frame);
            const room = (i < list.length - 1 ? x(list[i + 1].frame) - at : 1e5) - 3, before = i ? at - x(list[i - 1].frame) : at, bare = !own || room < 34;
            // The press area reaches a little to the left where no other flag ends.
            const lead = before > 150 || !i ? Math.min(9, before) : 0;
            const span = marker.duration > 0 ? `<span class="vs-marker-span" style="width:${px(Math.max(2, x(marker.duration)))}"></span>` : '';
            html += `<button type="button" class="vs-marker${marker.duration > 0 ? ' is-range' : ''}${bare ? ' is-bare' : ''}" data-marker-id="${esc(marker.id)}" style="left:${px(at - lead)};padding-left:${px(lead)};max-width:${px(lead + clamp(room, 9, 140))}${colorStyle(marker)}" title="${esc(title)}" aria-label="${esc(title)}">${span}<span class="vs-marker-flag">${bare ? '' : `<span>${esc(own)}</span>`}</span></button>`;
        });
        return html;
    }
    // Draws the scale for the part of the lanes that is in view and a margin; the canvas scrolls with the lanes.
    function paintRuler(view) {
        const range = TL.windowOf(view, 300, 200), from = Math.max(0, range.from), to = Math.min(view.laneWidth, range.to), w = to - from, h = view.rulerH - 1;
        const sig = [from, w, h, view.k, view.dpr, view.tintRev].join('|');
        if (view.rulerSig === sig || w < 10 || h < 10) return;
        view.rulerSig = sig;
        const ctx = TL.surface(view.face, w, h, Math.min(view.dpr, 4096 / w)), k = view.k * view.fps, project = view.s.project, low = view.rulerH < 34;
        const major = STEPS.find(step => step * k >= 74) || 600, minor = major >= 60 ? major / 6 : major === 15 ? 5 : major === 2 ? .5 : major / 5, fine = minor * k / 5 >= 5 && major <= 10 ? minor / 5 : minor;
        const is = (time, step) => Math.abs(time / step - Math.round(time / step)) < 1e-4;
        ctx.font = `500 11.5px ${view.tints.font}`; ctx.textBaseline = 'middle'; ctx.lineWidth = 1; ctx.strokeStyle = view.tints.track; ctx.fillStyle = view.tints.label;
        ctx.beginPath();
        for (let i = Math.max(0, Math.floor(from / k / fine) - 1), end = Math.ceil(to / k / fine) + 1; i <= end; i++) {
            const time = i * fine, x = Math.round(time * k - from) + .5, big = is(time, major);
            ctx.moveTo(x, big ? (low ? 4 : 9) : h - (is(time, minor) ? 6 : 3)); ctx.lineTo(x, h);
            if (big) ctx.fillText(major < 1 ? Time().formatTime(Math.round(time * view.fps), project) : Time().shortClock(Math.round(time * view.fps), project), x + (i ? 4.5 : 8), low ? 9.5 : 15);
        }
        ctx.stroke();
        // Setting the font asks for the style of the page, so what changes the page comes after the drawing.
        view.face.style.cssText = `left:${from}px;width:${w}px;height:${h}px`;
    }
    // Everything of the ruler that follows the project: flags, in/out bar, the field at the left and the tint of the lanes.
    function sync(view) {
        const { s, options, k, fps, headW } = view, project = s.project, range = rangeOf(project), T = Time();
        view.span = Math.max(Timeline().projectEnd(project) + fps, fps * 10);
        view.end = Timeline().projectEnd(project);
        paint(view);
        TL.put(view, 'marks', markup(options, project, k * fps, view.laneWidth), html => { view.marks.innerHTML = html; });
        TL.put(view, 'name', range ? options.label('inToOut', 'In to out') : options.label('length', 'Length'), text => { view.rulerName.textContent = text; });
        TL.put(view, 'value', range ? TL.seconds(view, range.to - range.from, 1) : T.formatTime(view.end, project), text => { view.rulerValue.textContent = text; });
        TL.put(view, 'shade', range ? `left:${(headW + range.from * k).toFixed(1)}px;width:${((range.to - range.from) * k).toFixed(1)}px` : '', css => { view.shade.hidden = !css; view.shade.style.cssText = css; });
        view.overview.dataset.laneWidth = String(view.span * k);
        TL.put(view, 'strip', overviewInner(options, project, k * fps, view.span * k), html => { view.overviewMarks.innerHTML = html; });
        placeWindow(view);
        placePlayhead(view, s.frame);
    }
    function paint(view) { paintRuler(view); paintOverview(view); }
    // The parts that follow the scroll position.
    function follow(view) { paintRuler(view); placeWindow(view); }

    /* ---------------------------------------------------------------- playhead */
    function placePlayhead(view, frame) {
        const x = frame * view.k;
        view.playheadX = x;
        view.head.style.transform = `translateX(${x.toFixed(2)}px)`;
        view.line.style.transform = `translateX(${(view.headW + x).toFixed(2)}px)`;
        view.needle.style.transform = `translateX(${clamp(frame / view.span * view.stripWidth, 0, Math.max(0, view.stripWidth - 1.5)).toFixed(2)}px)`;
        if (!view.stamp.hidden) view.stamp.textContent = Time().formatTime(frame, view.s.project);
    }
    // Shows the time at the playhead while it is dragged.
    function showStamp(view, on) {
        view.stamp.hidden = !on;
        if (on) view.stamp.textContent = Time().formatTime(view.s.frame, view.s.project);
    }

    /* ---------------------------------------------------------------- overview strip */
    // Overview marks in percent of the lane width.
    function overviewInner(options, project, pps, width) {
        const fps = Time().rate(project), range = rangeOf(project), pct = frame => (width > 0 ? clamp(frame / fps * pps / width * 100, 0, 100) : 0).toFixed(2) + '%';
        let html = range ? `<span class="vs-overview-shade" style="left:${pct(range.from)};width:${pct(Math.max(0, range.to - range.from))}"></span>` : '';
        (project.markers || []).forEach(marker => { html += `<span class="vs-overview-mark" style="left:${pct(marker.frame)}${colorStyle(marker)}"></span>`; });
        return html;
    }
    // One line per track with its clips, the whole project in the width of the strip.
    function paintOverview(view) {
        const w = view.stripWidth, h = view.stripHeight, { order, tints, s } = view;
        if (w < 10 || h < 4 || !order.length) return;
        const ctx = TL.surface(view.overviewFace, w, h, view.dpr), scale = w / view.span, step = h / order.length, bar = Math.max(1, step - .7);
        ctx.fillStyle = tints.control; ctx.beginPath(); ctx.roundRect(0, 0, w, h, 2); ctx.fill();
        order.forEach((track, i) => {
            const quiet = track.hidden || track.muted || track.kind === 'audio' && s.soloIds && s.soloIds.size && !s.soloIds.has(track.id);
            track.clips.forEach(clip => {
                ctx.globalAlpha = quiet || clip.disabled ? .35 : .95;
                ctx.fillStyle = clip.text ? tints.text : tints[track.kind];
                ctx.fillRect(clip.start * scale, i * step + .35, Math.max(1, clip.duration * scale - .6), bar);
            });
        });
        ctx.globalAlpha = 1;
    }
    // Places the window of the visible part and the words beside it.
    function placeWindow(view) {
        const { options, k, fps, visible, end } = view, project = view.s.project, lane = view.span * k;
        const box = Nav().overviewBox(lane, view.scrollLeft, Math.max(1, visible), view.stripWidth), shown = Math.min(end, visible / k), T = Time();
        TL.put(view, 'window', `${box.left.toFixed(1)}|${box.width.toFixed(1)}`, () => { view.overviewWindow.style.left = box.left.toFixed(1) + 'px'; view.overviewWindow.style.width = box.width.toFixed(1) + 'px'; });
        const words = shown >= end - 1 ? options.label('overviewAll', 'Whole project, {{time}}') : options.label('overviewPart', '{{seconds}} s of {{time}} in view').replace('{{seconds}}', String(Math.max(1, Math.round(shown / fps))));
        TL.put(view, 'info', words.replace('{{time}}', T.shortClock(end, project)), text => { view.overviewInfo.textContent = text; });
    }
    // The mark of the vertical scroll position. It measures, so it runs before a scroll changes anything and when the rows get
    // another size.
    function placeBar(view) {
        const { scroll } = view, height = scroll.clientHeight, over = scroll.scrollHeight - height, bar = view.vscroll;
        if (bar.hidden !== over < 2) bar.hidden = over < 2;
        if (over >= 2) {
            const track = height - view.rulerH - 4, length = Math.max(24, view.room / (view.room + over) * track);
            bar.firstElementChild.style.cssText = `height:${length.toFixed(1)}px;transform:translateY(${(scroll.scrollTop / over * (track - length)).toFixed(1)}px)`;
        }
    }
    // Places the window of the visible part from the live scroll position.
    function syncOverview(root) {
        const view = TL.get && TL.get(root);
        if (!view || !view.s.project) return;
        view.scrollLeft = view.scroll.scrollLeft;
        placeWindow(view);
    }
    // Overview gestures: a drag on the window or beside it scrolls, a drag on an edge zooms with the opposite edge fixed; a
    // press beside the window centres it there. options.zoomToSpan(seconds, anchorSeconds, anchorOffset) is the timeline's
    // zoom. Returns a detach function.
    function attachOverview(root, options) {
        const abort = new AbortController(), signal = abort.signal;
        let gesture = null;
        const scrollTo = (view, left) => { view.scroll.scrollLeft = Math.max(0, left); syncOverview(root); };
        function down(event) {
            const strip = event.button === 0 && event.target.closest && event.target.closest('[data-overview]'), view = strip && TL.get(root);
            if (!view || !view.stripWidth || !view.s.project) return;
            const edge = event.target.closest('[data-overview-edge]'), left = view.overview.getBoundingClientRect().left, perPx = view.span / view.stripWidth;
            if (!edge && !event.target.closest('.vs-overview-window')) scrollTo(view, (event.clientX - left) * perPx * view.k - view.visible / 2);
            gesture = {
                edge: edge ? edge.dataset.overviewEdge : '', left, perPx, x: event.clientX, scroll: view.scroll.scrollLeft, span: view.span,
                from: view.scroll.scrollLeft / view.k, to: Math.min(view.span, (view.scroll.scrollLeft + view.visible) / view.k)
            };
            event.preventDefault();
            try { root.setPointerCapture(event.pointerId); } catch (_) { /* synthetic pointer */ }
        }
        function move(event) {
            const view = gesture && TL.get(root);
            if (!view) return;
            const g = gesture;
            if (!g.edge) { scrollTo(view, g.scroll + (event.clientX - g.x) * g.perPx * view.k); return; }
            const at = clamp((event.clientX - g.left) * g.perPx, 0, g.span), fps = view.fps;
            if (g.edge === 'end') options.zoomToSpan((Math.max(at, g.from + fps) - g.from) / fps, g.from / fps, 0);
            else options.zoomToSpan((g.to - Math.min(at, g.to - fps)) / fps, g.to / fps, view.visible);
        }
        function up() { gesture = null; }
        root.addEventListener('pointerdown', down, { signal });
        root.addEventListener('lostpointercapture', up, { signal });
        window.addEventListener('pointermove', move, { signal });
        ['pointerup', 'pointercancel', 'blur'].forEach(name => window.addEventListener(name, up, { signal }));
        return function detach() { gesture = null; abort.abort(); };
    }

    /* ---------------------------------------------------------------- zoom */
    // The slider runs from 0 to 100 over the whole range of the zoom, in equal ratios.
    function zoomValue(zoom) { const T = Timeline(); return clamp(Math.log(zoom / T.MIN_ZOOM) / Math.log(T.MAX_ZOOM / T.MIN_ZOOM) * 100, 0, 100); }
    function zoomAt(value) { const T = Timeline(); return T.MIN_ZOOM * Math.pow(T.MAX_ZOOM / T.MIN_ZOOM, clamp(value, 0, 100) / 100); }
    // A zoom the viewer chose is kept per project; every project opens with its own.
    function storeZoom(s) {
        clearTimeout(s.zoomTimer);
        const { projectId } = s;
        s.zoomTimer = window.setTimeout(() => { if (projectId && s.projectId === projectId) P.writePref(ZOOM_PREFIX + projectId, (s.zoom || 1).toFixed(4)); }, 300);
    }
    function restoreZoom(s) {
        const T = Timeline(), root = s.q && s.q('[data-timeline]'), view = root && TL.get(root), stored = Number(P.readPref(ZOOM_PREFIX + s.projectId));
        const zoom = stored > 0 ? clamp(stored, T.MIN_ZOOM, T.MAX_ZOOM) : view && view.phone && view.visible ? view.visible / PHONE_SECONDS / T.BASE_PX_PER_SECOND : 1;
        if (Math.abs(zoom - (s.zoom || 1)) < 1e-4) return;
        s.zoom = zoom;
        s.scrollHint = 0;
        if (view) P.renderTimeline(s);
    }

    /* ---------------------------------------------------------------- drags on the ruler */
    // markerDrag starts the drag from a flag; markerMove moves the flag to the pointer's frame, snapping its start (and its
    // end for a range) to clip edges, in/out, the playhead and the other markers (host.options.snapExtras leaves the
    // dragged marker out; the points are taken when the drag starts). host = { state, options, pps, snapFrames, render }.
    function dragOf(host, event, more) {
        const s = host.state;
        return Object.assign({ clipId: '', x: event.clientX, before: clone(s.project), epoch: s.projectEpoch, projectId: s.projectId, moved: false, invalid: false, reason: '' }, more);
    }
    function markerDrag(host, event, markerId) {
        const marker = (host.state.project.markers || []).find(item => item.id === markerId);
        if (!marker) return null;
        const extra = host.options.snapExtras ? host.options.snapExtras(markerId) : [host.state.frame];
        return dragOf(host, event, { type: 'marker', markerId, extra, frame0: marker.frame, duration: marker.duration || 0 });
    }
    function markerMove(host, drag, event) {
        const s = host.state, fps = Time().rate(s.project), max = Time().maxFrames(s.project);
        const delta = Math.round((event.clientX - drag.x) / host.pps * fps);
        const points = Edit().snapPoints(drag.before, [], drag.extra);
        const edges = drag.duration > 0 ? [drag.frame0, drag.frame0 + drag.duration] : [drag.frame0];
        const adjusted = Math.round(Edit().snapDelta(edges, delta, points, host.snapFrames));
        const frame = clamp(drag.frame0 + adjusted, 0, max - drag.duration);
        const next = clone(drag.before);
        next.markers.find(item => item.id === drag.markerId).frame = frame;
        next.markers.sort(byFrame);
        s.project = next;
        drag.at = frame;
        drag.moved = drag.moved || frame !== drag.frame0;
        host.render();
    }
    // The same for the in point or the out point, which stay at least one frame apart.
    function rangeDrag(host, event, edge) {
        const key = edge === 'in' ? 'in_point' : 'out_point', at = host.state.project[key];
        if (!Number.isFinite(at)) return null;
        const extra = (host.options.snapExtras ? host.options.snapExtras('') : [host.state.frame]).filter(point => point !== at);
        return dragOf(host, event, { type: 'range', edge, key, extra, frame0: at });
    }
    function rangeMove(host, drag, event) {
        const s = host.state, io = inOutOf(drag.before), delta = Math.round((event.clientX - drag.x) / host.pps * Time().rate(s.project));
        const at = drag.frame0 + Math.round(Edit().snapDelta([drag.frame0], delta, Edit().snapPoints(drag.before, [], drag.extra), host.snapFrames)), max = Time().maxFrames(s.project);
        const next = clone(drag.before);
        next[drag.key] = drag.at = drag.edge === 'in' ? clamp(at, 0, (io.out == null ? max : io.out) - 1) : clamp(at, (io.in == null ? 0 : io.in) + 1, max);
        s.project = next;
        drag.moved = drag.moved || drag.at !== drag.frame0;
        host.render();
    }

    (P.onProject = P.onProject || []).push(restoreZoom);
    window.VideoStudioRuler = { markup, overviewInner, sync, follow, paint, placeBar, placePlayhead, showStamp, syncOverview, attachOverview, zoomValue, zoomAt, storeZoom, markerDrag, markerMove, rangeDrag, rangeMove };
})();

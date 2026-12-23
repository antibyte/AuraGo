(function () {
    'use strict';

    // What the hand meets on the timeline: the fade grips and the volume line of a clip, the value beside the pointer, the
    // line where an edge snaps, the ghost of a dragged medium, and the line of help in the toolbar.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const TL = P.TL = P.TL || {};
    const T = () => window.VideoStudioTimeline;
    const E = () => window.VideoStudioEdit;
    const Time = () => window.VideoStudioTime;
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    const GRIP = 28, TRIM = 8, FADE_SECONDS = 5, SNAP_PERCENT = 4;
    const number = (value, digits) => new Intl.NumberFormat(P.uiLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);

    /* ---------------------------------------------------------------- values */
    // The length of a fade after a drag: at most 5 s (or what it had) and never into the other fade.
    function fadeLength(clip, side, frames, fps) {
        const own = side === 'in' ? clip.fade_in : clip.fade_out, other = side === 'in' ? clip.fade_out : clip.fade_in;
        return clamp(Math.round(frames), 0, Math.max(0, Math.min(Math.max(Math.round(fps * FADE_SECONDS), own || 0), clip.duration - (other || 0))));
    }
    // The volume in percent for a place on the line (0 to 1 over the body of the clip); it holds at 100 %.
    function volumeFor(position, fine) {
        const value = TL.volumeAt(position);
        return Math.round(!fine && Math.abs(value - 100) < SNAP_PERCENT ? 100 : value);
    }
    function decibels(percent) {
        if (!(percent > 0)) return '−∞ dB';
        const db = 20 * Math.log10(percent / 100);
        return (db < -.05 ? '−' : db > .05 ? '+' : '') + number(Math.abs(db), 1) + ' dB';
    }

    /* ---------------------------------------------------------------- elements on the clip */
    // A clip with a sound of its own has two fade grips, a sound clip also its volume line. None on a locked track, in a
    // project that may not be changed, and on clips that are too narrow. The press area of a grip lies inside the clip, so
    // that the edges stay free for trimming.
    function placeHandles(view, entry) {
        const { clip, track, asset, w, h, k } = entry, audio = track.kind === 'audio', reach = Math.floor(Math.min(GRIP, (w - 2 * TRIM - 4) / 2));
        if (view.s.readonly || track.locked || w < 34 || reach < 8 || !TL.sounds(track, clip, asset)) {
            if (entry.handles) { entry.handles.forEach(node => node.remove()); entry.handles = null; entry.text['grip-left'] = entry.text['grip-right'] = entry.text.line = undefined; }
            return;
        }
        if (!entry.handles) {
            const make = (cls, key, value) => { const node = document.createElement('span'); node.className = cls; node.dataset[key] = value; if (key === 'fade') node.append(document.createElement('i')); return node; };
            entry.handles = [make('vs-fade-grip', 'fade', 'in'), make('vs-fade-grip', 'fade', 'out')].concat(audio ? [make('vs-volume-hit', 'volume', '')] : []);
            entry.face.append(...entry.handles);
        }
        const y = audio ? TL.volumeY(clip, h) : TL.BAND + 9, inside = 5;
        // A transition at an end takes that end: the grip stands beside its mark.
        const from = TRIM + (entry.lead > 0 ? Math.min(entry.lead * k + 2, w / 3) : 0), to = w - TRIM - (entry.tail > 0 ? Math.min(entry.tail * k + 2, w / 3) : 0);
        const a = clamp(((clip.fade_in || 0) - entry.lead) * k, from + inside, to - inside), b = clamp(w - ((clip.fade_out || 0) - entry.tail) * k, from + inside, to - inside);
        // Tall enough to catch; in low rows a little higher, so that the middle of the clip stays free for moving it.
        const band = Math.min(GRIP, h), top = clamp(y - band / 2, 0, h - band), left = clamp(a - reach / 2, from, w / 2 - reach), right = clamp(b - reach / 2, w / 2, to - reach);
        // Each grip hangs on its own end of the clip, so a zoom leaves the grips of clips without fades alone.
        const [first, second, line] = entry.handles, head = clip.fade_in ? clamp(a - reach / 2, from, to - reach) : left, tail = clip.fade_out ? clamp(b - reach / 2, from, to - reach) : right;
        const place = (node, side, x, dot) => TL.put(entry, 'grip-' + side, `${side}:${x.toFixed(1)}px;top:${top.toFixed(1)}px;width:${reach}px;height:${band}px|left:${dot.toFixed(1)}px;top:${(y - top).toFixed(1)}px`, value => {
            [node.style.cssText, node.firstChild.style.cssText] = value.split('|');
        });
        place(first, 'left', head, a - head);
        place(second, 'right', w - tail - reach, b - tail);
        if (line) TL.put(entry, 'line', (entry.low ? Math.max(0, y - 9) : y - 7).toFixed(1) + 'px', value => { line.style.top = value; });
    }

    /* ---------------------------------------------------------------- feedback while dragging */
    const rowOf = (view, trackId) => view.rows.get(trackId);
    const rowTop = (view, trackId) => { const row = rowOf(view, trackId); return row ? row.el.offsetTop : view.rulerH; };
    // The value of the current drag; x and y in px of the scrolled content, the bubble stands above that point.
    function bubble(view, html, x, y) {
        const el = view.bubble;
        el.hidden = html == null;
        if (html == null) return;
        if (el.innerHTML !== html) el.innerHTML = html;
        const half = el.offsetWidth / 2 + 4, from = view.scrollLeft + view.headW, to = view.scrollLeft + view.headW + view.visible;
        el.style.left = clamp(x, from + half, Math.max(from + half, to - half)).toFixed(1) + 'px';
        el.style.top = Math.max(y, view.scroll.scrollTop + 26).toFixed(1) + 'px';
    }
    // "+1,25 s" with a real minus sign, small beside the main value.
    function difference(view, frames) { return `<small>${frames < 0 ? '−' : '+'}${number(Math.abs(frames) / view.fps, 2)} s</small>`; }
    function snapMark(view, frame) {
        const on = Number.isFinite(frame);
        view.snapMark.hidden = !on;
        if (on) view.snapMark.style.transform = `translateX(${(view.headW + frame * view.k).toFixed(2)}px)`;
    }
    function clearFeedback(view) { bubble(view, null); snapMark(view, NaN); }

    /* ---------------------------------------------------------------- fades and volume */
    // Starts the drag of a grip or of the line. Returns { move(event), up(cancelled) }, or null when the press is not on
    // one. All changes of one drag are one undo step (P.gesture), and the inspector shows them while they happen.
    // host = { view, s, options, render }.
    const lastPress = { id: '', at: -1e9 };
    function press(host, event, hit, clipId) {
        const { view, s, options } = host, grip = hit.closest('[data-fade]'), line = hit.closest('[data-volume]'), entry = view.clips.get(clipId);
        if (!grip && !line || !entry || s.readonly) return null;
        const side = grip ? grip.dataset.fade : '', key = side === 'in' ? 'fade_in' : 'fade_out', start = Object.assign({}, entry.clip), gesture = P.gesture(s);
        const again = !!line && lastPress.id === clipId && event.timeStamp - lastPress.at < 380, body = entry.h - TL.waveTop(entry.h);
        lastPress.id = line ? clipId : ''; lastPress.at = event.timeStamp;
        const current = () => (T().clipFor(s.project, clipId) || {}).clip || start;
        const set = (name, value) => { if (current()[name] === value) return; gesture.live(project => { T().clipFor(project, clipId).clip[name] = value; return true; }); host.render(); inspector(); };
        const show = event => {
            const clip = current(), top = rowTop(view, entry.track.id), y = top + (entry.track.kind === 'audio' ? TL.volumeY(clip, entry.h) : TL.BAND + 9);
            if (grip) bubble(view, `${options.esc(side === 'in' ? options.label('fadeInShort', 'Fade in') : options.label('fadeOutShort', 'Fade out'))} ${TL.seconds(view, clip[key] || 0, 2)}`, view.headW + (side === 'in' ? clip.start + clip.fade_in : clip.start + clip.duration - clip.fade_out) * view.k, y - 8);
            else { const percent = Math.round((clip.volume == null ? 1 : clip.volume) * 100); bubble(view, `${number(percent, 0)} % <small>${decibels(percent)}</small>`, event.clientX - view.content.getBoundingClientRect().left, y - 8); }
        };
        let timer = 0, moved = false, place = TL.volumePos((start.volume == null ? 1 : start.volume) * 100), y = event.clientY;
        const inspector = () => { if (!timer) timer = window.setTimeout(() => { timer = 0; if (s.fieldGesture && !s.disposed && P.renderInspector) P.renderInspector(s); }, 60); };
        if (again) { lastPress.id = ''; set('volume', 1); }
        show(event);
        return {
            move(ev) {
                if (again) return;
                if (!moved && Math.hypot(ev.clientX - event.clientX, ev.clientY - event.clientY) < 2) return;
                moved = true;
                lastPress.id = '';
                if (grip) set(key, fadeLength(start, side, (start[key] || 0) + (side === 'in' ? 1 : -1) * (ev.clientX - event.clientX) / view.k, view.fps));
                else { place = clamp(place - (ev.clientY - y) / body * (ev.shiftKey ? .25 : 1), 0, 1); y = ev.clientY; set('volume', volumeFor(place, ev.shiftKey) / 100); }
                show(ev);
            },
            up(cancelled) {
                clearTimeout(timer);
                clearFeedback(view);
                if (cancelled) gesture.cancel(); else gesture.commit();
                host.render();
                return moved || again;
            }
        };
    }

    /* ---------------------------------------------------------------- media dragged from the library or the source */
    // What is being dragged: the data of a drag can be read at its start only, not while it moves over the timeline.
    let dragged = null;
    window.addEventListener('dragstart', event => {
        const data = event.dataTransfer, id = data && data.getData('application/x-video-studio-asset');
        dragged = id ? { assetId: id, part: data.getData('application/x-video-studio-part') || '' } : null;
    });
    window.addEventListener('dragend', () => { dragged = null; });
    // Where the medium would go, by the rules of addAssetToTrack and dropSourcePart: the lane under the pointer when it takes
    // it, otherwise the first free place on the first track that does. Null when that cannot be told here.
    function placement(host, trackId, at, insert) {
        const { s, options, view } = host, project = s.project, asset = dragged && project.assets.find(item => item.id === dragged.assetId);
        if (!asset || !asset.kind) return null;
        const over = project.tracks.find(item => item.id === trackId), name = options.assetName ? options.assetName(asset) : asset.name;
        if (asset.kind === 'lut') { const clip = over && over.clips.find(item => at >= item.start && at < item.start + item.duration); return { lut: true, clipId: clip ? clip.id : '' }; }
        const part = dragged.part === 'picture' || dragged.part === 'sound' ? dragged.part : '', marks = part && s.sourceAssetId === asset.id ? { in: s.sourceIn, out: s.sourceOut } : {};
        const duration = Math.max(1, part ? window.VideoStudioSourceEdit.sourceRange(project, asset, marks).duration : asset.kind === 'image' ? Math.round(view.fps * 5) : Number(asset.duration_frames) || Math.round(view.fps * 5));
        const takes = !over.locked && T().accepts(over, asset) && (!part || (part === 'sound') === (over.kind === 'audio')), result = { name, duration, trackId, start: at, snap: NaN, mode: insert ? 'insert' : 'overwrite', refused: false };
        if (takes) {
            const points = E().snapPoints(project, [], options.snapExtras ? options.snapExtras() : [s.frame]);
            result.start = Math.max(0, at + E().snapDelta([at, at + duration], 0, points, host.snapFrames));
            result.snap = snapped([result.start, result.start + duration], points, host.snapFrames);
            // The edit itself, tried on a copy of the tracks, says what it refuses and which clips it moves.
            const next = Object.assign({}, project, { tracks: JSON.parse(JSON.stringify(project.tracks)) }), clip = Object.assign(T().makeClip(asset, result.start, undefined, project), { duration });
            const place = [{ trackId, clips: [clip] }], done = insert ? E().insertClips(next, result.start, place) : E().overwrite(next, place);
            if (done === true) result.next = next; else Object.assign(result, { refused: true, reason: done });
            return result;
        }
        if (part || over.locked) return Object.assign(result, { refused: true, reason: over.locked ? 'locked' : '' });
        const kind = asset.kind === 'image' ? 'overlay' : asset.kind === 'audio' ? 'audio' : 'video', other = project.tracks.find(item => item.kind === kind && !item.locked);
        return other ? Object.assign(result, { trackId: other.id, start: P.freeStart(other, at, duration), mode: 'free' }) : null;
    }
    // The point that one of the edges lies on, or NaN.
    function snapped(edges, points, range) {
        if (!(range > 0)) return NaN;
        const hit = edges.find(edge => points.includes(edge));
        return hit === undefined ? NaN : hit;
    }
    // Shows the ghost for a drag over a lane; returns the placement (its start is where the drop goes).
    function dragMedia(host, trackId, at, insert) {
        const { view, options, s } = host, spot = placement(host, trackId, at, insert), key = spot ? [spot.trackId, spot.start, spot.mode, spot.refused, spot.clipId, view.k].join('|') : '';
        if (view.dropKey === key) return spot;
        clearDrop(view);
        view.dropKey = key;
        if (!spot) return null;
        if (spot.lut) { const entry = view.clips.get(spot.clipId); if (entry) { entry.el.classList.add('is-effect-drop'); view.dropMarks = [entry.el]; } return spot; }
        const row = rowOf(view, spot.trackId), top = rowTop(view, spot.trackId), x = view.headW + spot.start * view.k, width = Math.max(4, spot.duration * view.k - 1);
        view.drop.className = 'vs-drop' + (spot.refused ? ' is-refused' : spot.mode === 'insert' ? ' is-insert' : '');
        view.drop.style.cssText = `left:${x.toFixed(1)}px;top:${top + 1}px;width:${width.toFixed(1)}px;height:${row.height - 3}px`;
        view.drop.innerHTML = `<span>${options.esc(spot.name)}</span>`;
        view.drop.hidden = false;
        const marks = view.dropMarks = [], mark = (entry, cls) => { entry.el.classList.add(cls); marks.push(entry.el); };
        let replaces = false;
        if (spot.next) view.clips.forEach((entry, id) => {
            const after = T().clipFor(spot.next, id), change = !after ? NaN : after.clip.start - entry.clip.start;
            if (!after) mark(entry, 'is-covered');
            else if (spot.mode === 'insert' && change) { mark(entry, 'is-pushed'); entry.el.style.translate = (change * view.k).toFixed(1) + 'px'; }
            replaces = replaces || !after || after.clip.duration !== entry.clip.duration;
        });
        const refusal = { locked: ['trackLockedShort', 'Track locked'], transition: ['dropInTransition', 'Not inside a transition'] }[spot.reason] || ['dropRefused', 'Not possible here'];
        const words = spot.mode === 'insert' ? options.label('tlInserts', 'inserts') : replaces ? options.label('tlOverwrites', 'overwrites') : '';
        bubble(view, spot.refused ? options.esc(options.label(...refusal)) : `${options.esc(Time().formatTime(spot.start, s.project))} <small>${TL.seconds(view, spot.duration, 1)}${words ? ', ' + options.esc(words) : ''}</small>`, x + Math.min(width / 2, 80), top - 2);
        snapMark(view, spot.snap);
        return spot;
    }
    function clearDrop(view) {
        if (!view.dropKey && !view.dropMarks) return;
        view.dropKey = '';
        view.drop.hidden = true;
        (view.dropMarks || []).forEach(el => { el.classList.remove('is-pushed', 'is-covered', 'is-effect-drop'); el.style.translate = ''; });
        view.dropMarks = null;
        clearFeedback(view);
    }

    /* ---------------------------------------------------------------- help in the toolbar */
    // What the mouse and the modifier keys do right now: [what to do, what happens], or a key first ('^' marks it).
    const DRAG = ['tlDrag', 'Drag'], CLICK = ['tlClick', 'Click'], DOUBLE = ['tlDouble', 'Double-click'], CTRL = ['^keyCtrl', 'Ctrl'], SHIFT = ['^keyShift', 'Shift'], ALT = ['^keyAlt', 'Alt'];
    const ALONE = [ALT, ['tlAlone', 'without linked sound']], INSERTS = [CTRL, ['tlInserts', 'inserts']], TRIMS = ['tlTrims', 'shortens or extends'], SLIPS = ['tlSlips', 'slips the content'];
    const HERE = [CLICK, ['tlSplitsHere', 'splits here']], ALL = [SHIFT, ['tlSplitsAll', 'splits all tracks']], SCROLL = [SHIFT, ['tlWheelScroll', 'mouse wheel scrolls sideways']];
    const HELP = {
        select: {
            lane: [[['tlAcross', 'Drag across'], ['tlSelectsMany', 'selects several clips']], [CTRL, ['tlWheelZoom', 'mouse wheel zooms']], SCROLL],
            clip: [[DRAG, ['tlOverwrites', 'overwrites']], INSERTS, ALONE], title: [[DRAG, ['tlMoves', 'moves']], [DOUBLE, ['tlOpensText', 'opens the text']], INSERTS],
            trim: [[DRAG, TRIMS], [SHIFT, ['tlCloses', 'closes the gap']], ALONE], volume: [[DRAG, ['tlVolume', 'changes the volume']], [SHIFT, ['tlFine', 'finely']], [DOUBLE, ['tlVolumeReset', 'sets it to 100 %']]]
        },
        trim: {
            lane: [[['tlCutDrag', 'Drag a cut'], ['tlRolls', 'rolls both clips']], [['tlClipDrag', 'Drag a clip'], SLIPS]], clip: [[DRAG, SLIPS], [ALT, ['tlSlides', 'slides the clip between its neighbours']]],
            title: [[['tlEdgeDrag', 'Drag an edge'], TRIMS]], trim: [[DRAG, ['tlRollCut', 'rolls the cut']], [SHIFT, ['tlRippleOne', 'this clip only, the rest follows']]]
        },
        blade: { lane: [[CLICK, ['tlSplitsUnder', 'splits the clip under the pointer']], ALL], clip: [HERE, ALL, ALONE], title: [HERE, ALL], trim: [HERE, ALL] },
        any: {
            ruler: [[['tlClickDrag', 'Click or drag'], ['tlSetsHead', 'moves the playhead']], [['^', 'I'], ['markIn', 'In']], [['^', 'O'], ['markOut', 'Out']], [['^', 'M'], ['marker', 'Marker']]],
            range: [[DRAG, ['tlMovesPoint', 'moves the point']], [['^', 'Alt X'], ['tlClearsRange', 'clears in and out']]], marker: [[CLICK, ['tlJumps', 'jumps here']], [DRAG, ['tlMoves', 'moves']], [DOUBLE, ['tlMarkerEdit', 'name, colour, note']]],
            transition: [[CLICK, ['tlShowsTransition', 'shows the transition in the inspector']], [['^keyDel', 'Del'], ['tlRemoves', 'removes it']]], fade: [[DRAG, ['tlFade', 'changes the length of the fade']]],
            label: [[['tlIconClick', 'Click the icon'], ['tlTarget', 'chooses the target track']], [DRAG, ['tlReorder', 'changes the order']], [['tlRight', 'Right-click'], ['trackActions', 'Track actions']]],
            overview: [[DRAG, ['tlScrolls', 'scrolls']], [['tlEdgesDrag', 'Drag the edges'], ['tlZooms', 'zooms']]], locked: [[null, ['trackLockedShort', 'Track locked']]]
        }
    };
    // Read-only projects: what looking around can do.
    HELP.look = { lane: [HELP.select.lane[1], SCROLL], clip: [[CLICK, ['tlSelects', 'selects the clip']], HELP.select.lane[1]], ruler: [HELP.any.ruler[0]], marker: [HELP.any.marker[0]], transition: [HELP.any.transition[0]], overview: HELP.any.overview };
    HELP.look.range = HELP.look.ruler;
    // The place under the pointer, as the help tells them apart.
    function placeOf(view, target) {
        const is = selector => target.closest && target.closest(selector);
        if (is('[data-range-edge]')) return 'range';
        if (is('[data-marker-id]')) return 'marker';
        if (is('[data-ruler]')) return 'ruler';
        if (is('.vs-track-label')) return 'label';
        if (is('[data-overview]')) return 'overview';
        const clip = is('[data-clip-id]');
        if (!clip) return 'lane';
        if (clip.closest('.is-locked')) return 'locked';
        if (is('[data-transition]') && view.root.dataset.tool === 'select') return 'transition';
        if (is('[data-fade]')) return 'fade';
        if (is('[data-volume]')) return 'volume';
        return is('[data-trim]') ? 'trim' : clip.classList.contains('vs-clip-text') ? 'title' : 'clip';
    }
    function showHelp(view, target) {
        if (target) view.place = placeOf(view, target);
        const { options, place } = view, tool = HELP[view.root.dataset.tool] || HELP.select;
        const list = view.s.readonly ? HELP.look[place] || HELP.look[place === 'label' ? 'lane' : 'clip'] : HELP.any[place] || tool[place] || tool.lane;
        const word = ([key, fallback]) => options.esc(key === '^' ? fallback : options.label(key.replace('^', ''), fallback));
        const html = view.phone ? '' : list.map(([lead, text]) => `<span>${!lead ? '' : lead[0][0] === '^' ? word(lead).split(' ').map(key => `<kbd>${key}</kbd>`).join('') : `<b>${word(lead)}</b> `}${word(text)}</span>`).join('');
        TL.put(view, 'help', html, value => { view.help.innerHTML = value; });
    }

    // A double-click on a title puts the cursor into its text in the inspector.
    function openText(s) {
        const panel = s.q('.vs-inspector');
        if (P.setInspectorOpen && panel && !panel.offsetWidth) P.setInspectorOpen(s, true, false);
        if (P.setInspectorTab) P.setInspectorTab(s, 'text');
        const field = s.q('[data-text-field="text"]');
        if (field && !field.disabled) { field.focus(); field.select(); }
    }

    /* ---------------------------------------------------------------- transitions */
    function removeTransition(s, clipId) {
        const found = s.project && T().clipFor(s.project, clipId);
        if (!found || !found.clip.transition || P.refuse(s)) return false;
        if (found.track.locked) { P.showReason(s, 'locked'); return false; }
        s.txSelected = '';
        return P.mutate(s, 'transition', project => T().setTransition(project, found.track.id, clipId, 'none', 0));
    }
    function transitionMenu(s, options, clipId, x, y) {
        const found = T().clipFor(s.project, clipId), edit = () => { s.txSelected = clipId; options.onSelect(clipId, true); if (P.setInspectorTab) P.setInspectorTab(s, 'motion'); T().render(s.q('[data-timeline]'), options); };
        if (!found || !found.clip.transition) return null;
        return P.openMenu(s, x, y, [
            { title: T().transitionName(options, found.clip) },
            { label: P.tr(s, 'transitionEdit', 'Edit transition'), icon: 'transitions', run: edit },
            { label: P.tr(s, 'transitionRemove', 'Remove transition'), icon: 'trash', shortcut: P.tr(s, 'keyDel', 'Del'), disabled: !!s.readonly || !!found.track.locked, run: () => removeTransition(s, clipId) }
        ], P.tr(s, 'transition', 'Transition'), () => s.q(`[data-timeline] [data-clip-id="${CSS.escape(clipId)}"]`));
    }
    // Delete removes the chosen transition, not its clip.
    (P.onKeyFirst = P.onKeyFirst || []).push((s, event) => {
        if (event.key !== 'Delete' && event.key !== 'Backspace' || !s.txSelected || s.txSelected !== s.selectedClipId || s.stageMode === 'source' || event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.target.closest && event.target.closest('input, textarea, select, [contenteditable="true"], .vs-kf-strip') || P.inWorkspace && !P.inWorkspace(s, 'edit')) return false;
        event.preventDefault();
        removeTransition(s, s.txSelected);
        return true;
    });

    // The two switches of this region for the command search.
    const press2 = action => s => { const button = s.q(`[data-timeline] [data-action="${action}"], [data-region="timeline"] [data-action="${action}"]`); if (button) button.click(); };
    (P.commands = P.commands || []).push(
        { id: 'linked', group: 'edit', icon: 'link', label: ['linkedTip', 'Select picture and sound together'], ws: 'edit', enabled: s => !!s.project, run: press2('linked'), words: 'link verknüpfen auswahl' },
        { id: 'monitor-mute', group: 'play', icon: 'speakerOff', label: ['monitorMute', 'Playback sound on or off'], ws: 'edit', enabled: s => !!s.project, run: press2('monitor-mute'), words: 'mute stumm ton lautsprecher' }
    );

    Object.assign(TL, { fadeLength, volumeFor, decibels, placeHandles, bubble, difference, snapMark, snapped, clearFeedback, rowTop, press, dragMedia, clearDrop, showHelp, openText, transitionMenu });
})();

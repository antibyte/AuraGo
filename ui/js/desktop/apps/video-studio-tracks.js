(function () {
    'use strict';

    // Track management (spec §4.6): rename, add above or below, delete, reorder within a kind, heights (S, M, L), solo on
    // audio (preview only), paste targets and the track menu. Heights and targets are per viewer per project in
    // localStorage (try/catch); solo is session state. The rows of the timeline with their heads are drawn here too.
    const P = window.VideoStudioParts;
    const TL = P.TL = P.TL || {};
    const T = (...args) => P.T(...args);
    const mutate = (...args) => P.mutate(...args);
    const tr = (...args) => P.tr(...args);
    const trCount = (...args) => P.trCount(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const renderTimeline = (...args) => P.renderTimeline(...args);
    const updateTransform = (...args) => P.updateTransform(...args);
    const Nav = () => window.VideoStudioNavigation;
    const HEIGHT_PREFIX = 'aurago.videoStudio.trackHeights.', TARGET_PREFIX = 'aurago.videoStudio.targets.';
    const HEIGHT_NAMES = { s: 'heightSmall', m: 'heightMedium', l: 'heightLarge' };
    const HEIGHT_FALLBACK = { s: 'Small', m: 'Medium', l: 'Large' };
    const KIND_ICON = { video: 'video', audio: 'wave', overlay: 'overlay' };
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

    function readJSON(key) {
        try {
            const value = JSON.parse(window.localStorage.getItem(key) || 'null');
            return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        } catch (_) { return {}; }
    }
    function writeJSON(key, value) {
        try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* per-viewer convenience only */ }
    }
    const heightKey = s => HEIGHT_PREFIX + s.projectId;
    const targetKey = s => TARGET_PREFIX + s.projectId;
    function trackOf(s, id) { return (s.project && s.project.tracks || []).find(track => track.id === id) || null; }
    const menuButton = (s, trackId) => s.q(`[data-timeline] [data-track-row="${CSS.escape(trackId)}"] [data-track-action="menu"]`);

    // Height of a track in this viewer: 's', 'm' (the kind's default) or 'l'.
    function trackHeight(s, trackId) {
        const value = readJSON(heightKey(s))[trackId];
        return value === 's' || value === 'l' ? value : 'm';
    }
    function setTrackHeight(s, trackId, key) {
        const map = readJSON(heightKey(s));
        if (key === 's' || key === 'l') map[trackId] = key; else delete map[trackId];
        writeJSON(heightKey(s), map);
        renderTimeline(s);
    }

    // One paste target per kind; '' means none. Without a stored choice the first track of the kind is the target
    // (overlay: none). A stored track that no longer exists falls back to that default.
    function targetTracks(s) {
        const stored = readJSON(targetKey(s)), tracks = (s.project && s.project.tracks) || [];
        const pick = kind => {
            const list = tracks.filter(track => track.kind === kind), fallback = kind === 'overlay' || !list.length ? '' : list[0].id;
            if (!Object.hasOwn(stored, kind)) return fallback;
            const id = stored[kind];
            if (!id) return '';
            return list.some(track => track.id === id) ? id : fallback;
        };
        return { video: pick('video'), audio: pick('audio'), overlay: pick('overlay') };
    }
    // The targets that paste uses (only the kinds that have one).
    function pasteTargets(s) {
        return Object.fromEntries(Object.entries(targetTracks(s)).filter(([, id]) => id));
    }
    // View changes repaint the timeline and hand the solo set to the preview; they never touch the project or history.
    function afterView(s) {
        if (s.preview) { P.syncTransport(s); if (!s.preview.isPlaying()) s.preview.seek(s.frame); }
        renderTimeline(s);
    }
    function toggleTarget(s, trackId) {
        const track = trackOf(s, trackId);
        if (!track) return;
        const stored = readJSON(targetKey(s)), current = targetTracks(s)[track.kind];
        stored[track.kind] = current === trackId ? '' : trackId;
        writeJSON(targetKey(s), stored);
        afterView(s);
    }
    // Solo on an audio track: while any track is soloed, only soloed audio sounds in the preview. Never saved.
    function toggleSolo(s, trackId) {
        const track = trackOf(s, trackId);
        if (!track || track.kind !== 'audio') return;
        const solo = new Set(s.soloIds || []);
        if (solo.has(trackId)) solo.delete(trackId); else solo.add(trackId);
        s.soloIds = solo;
        afterView(s);
    }
    function trackState(s, track) {
        return {
            height: trackHeight(s, track.id), target: targetTracks(s)[track.kind] === track.id,
            solo: !!(s.soloIds && s.soloIds.has(track.id)), renaming: s.renamingTrackId === track.id
        };
    }

    // Starts the rename (runTrackAction 'rename') or finishes it: value null cancels; an empty or unchanged name is dropped.
    // Enter and Escape hand the focus to the track's menu button; a blur leaves it where the user put it.
    function renameTrack(s, trackId, value) {
        if (s.renamingTrackId !== trackId) return;
        const active = document.activeElement, keyboard = !!(active && active.dataset && active.dataset.trackRename === trackId);
        s.renamingTrackId = '';
        const track = trackOf(s, trackId), name = value == null ? '' : Array.from(String(value).trim()).slice(0, 120).join('');
        if (!track || !name || name === track.name || !mutate(s, 'rename track', project => {
            const target = (project.tracks || []).find(item => item.id === trackId);
            if (!target) return false;
            target.name = name;
        })) renderTimeline(s);
        if (keyboard) (menuButton(s, trackId) || s.app).focus({ preventScroll: true });
    }
    // Adds a track of the reference's kind above or below it (displaySide).
    function addTrackBeside(s, trackId, displaySide) {
        const reference = trackOf(s, trackId);
        if (!reference || s.readonly) return false;
        if (!T().trackCapacity(s.project, reference.kind)) { showNotice(s, 'trackFull', 'This kind of track is full (8 tracks).', true); return false; }
        return mutate(s, 'add track', project => {
            const track = P.makeTrack(s, project.tracks, reference.kind);
            project.tracks.splice(Nav().trackInsertIndex(project.tracks, trackId, displaySide), 0, track);
        });
    }
    // Deletes a track. An empty track goes at once; otherwise the clips go too, after a confirmation. A locked track stays.
    async function deleteTrack(s, trackId) {
        const track = trackOf(s, trackId);
        if (!track || s.readonly) return false;
        if (track.locked) { showNotice(s, 'trackLockedDelete', 'Unlock the track before deleting it.', true); return false; }
        if (track.clips.length) {
            const copy = trCount(s, 'deleteTrackCopy', track.clips.length, 'The track holds 1 clip. It is removed too; you can undo this.', 'The track holds {{count}} clips. They are removed too; you can undo this.');
            const projectId = s.projectId, epoch = s.projectEpoch, confirmed = await s.ctx.confirmDialog(tr(s, 'deleteTrackTitle', 'Delete this track?'), copy, tr(s, 'delete', 'Delete'));
            // The answer only counts for the project, epoch and track it was asked about.
            if (!confirmed || s.disposed || s.projectId !== projectId || epoch !== s.projectEpoch || !trackOf(s, trackId)) return false;
            if (trackOf(s, trackId).locked) { showNotice(s, 'trackLockedDelete', 'Unlock the track before deleting it.', true); return false; }
        }
        const removed = mutate(s, 'remove track', project => {
            project.tracks = project.tracks.filter(item => item.id !== trackId);
            const counts = new Map();
            project.tracks.forEach(t => t.clips.forEach(c => { if (c.link) counts.set(c.link, (counts.get(c.link) || 0) + 1); }));
            project.tracks.forEach(t => { if (!t.locked) t.clips.forEach(c => { if (c.link && counts.get(c.link) < 2) delete c.link; }); });
        });
        if (removed && s.selectedClipId && !T().clipFor(s.project, s.selectedClipId)) P.setSelection(s, [], '');
        return removed;
    }
    // Moves a track next to another track of the same kind (drag and drop of headers). displaySide is 'above' or 'below'.
    function moveTrack(s, fromId, toId, displaySide) {
        if (s.readonly) return false;
        const reference = trackOf(s, toId);
        if (!reference) return false;
        const side = Nav().arraySideFor(reference.kind, displaySide || 'below');
        // A drop where the track already is (or onto another kind) changes nothing: no undo step, not dirty, no save.
        if (!Nav().moveWithinKind(s.project.tracks, fromId, toId, side)) return false;
        return mutate(s, 'reorder tracks', project => {
            const next = Nav().moveWithinKind(project.tracks, fromId, toId, side);
            if (!next) return false;
            project.tracks = next;
        });
    }
    function setMuteHideLock(s, trackId, action) {
        mutate(s, 'track', project => {
            const target = (project.tracks || []).find(item => item.id === trackId);
            if (!target) return false;
            if (action === 'mute') target.muted = !target.muted;
            if (action === 'hide') target.hidden = !target.hidden;
            if (action === 'lock') target.locked = !target.locked;
        });
        updateTransform(s);
    }
    // Header buttons and menu items. Targets, solo, heights, the menu and starting a rename are view settings (no undo
    // step, the project stays clean); the rest changes the project.
    function runTrackAction(s, trackId, action, element) {
        const track = trackOf(s, trackId);
        if (!track) return;
        if (action === 'target') return toggleTarget(s, trackId);
        if (action === 'solo') return toggleSolo(s, trackId);
        if (action === 'menu') {
            const rect = element ? element.getBoundingClientRect() : { left: 0, bottom: 0 };
            return openTrackMenu(s, trackId, rect.left, rect.bottom, element);
        }
        if (action === 'rename') { if (!s.readonly) { s.renamingTrackId = trackId; renderTimeline(s); } return; }
        if (s.readonly) return;
        if (action === 'remove') return deleteTrack(s, trackId);
        if (action === 'mute' || action === 'hide' || action === 'lock') setMuteHideLock(s, trackId, action);
    }
    // The track menu (header "…" button or right-click on a header).
    function openTrackMenu(s, trackId, x, y, anchor) {
        const track = trackOf(s, trackId);
        if (!track) return null;
        const ro = !!s.readonly, full = !T().trackCapacity(s.project, track.kind), height = trackHeight(s, trackId);
        // The neighbour of the same kind in display order: -1 above, 1 below.
        const beside = step => { const list = T().displayOrder(s.project.tracks).filter(item => item.kind === track.kind); return list[list.findIndex(item => item.id === trackId) + step] || null; };
        const items = [
            { title: track.name },
            { label: tr(s, 'targetTrack', 'Target track'), icon: KIND_ICON[track.kind], checked: () => trackState(s, trackOf(s, trackId)).target, run: () => toggleTarget(s, trackId) },
            ...(track.kind === 'audio' ? [{ label: tr(s, 'solo', 'Solo'), icon: 'solo', checked: () => !!(s.soloIds && s.soloIds.has(trackId)), run: () => toggleSolo(s, trackId) }] : []),
            ...(track.kind !== 'overlay' ? [{ label: tr(s, track.muted ? 'unmute' : 'mute', track.muted ? 'Unmute track' : 'Mute track'), icon: track.muted ? 'speaker' : 'speakerOff', disabled: ro, run: () => runTrackAction(s, trackId, 'mute') }] : []),
            ...(track.kind !== 'audio' ? [{ label: tr(s, track.hidden ? 'show' : 'hide', track.hidden ? 'Show track' : 'Hide track'), icon: track.hidden ? 'view' : 'eyeOff', disabled: ro, run: () => runTrackAction(s, trackId, 'hide') }] : []),
            { label: tr(s, track.locked ? 'unlock' : 'lock', track.locked ? 'Unlock track' : 'Lock track'), icon: track.locked ? 'unlock' : 'lock', disabled: ro, run: () => runTrackAction(s, trackId, 'lock') },
            { separator: true },
            { title: tr(s, 'trackHeight', 'Height') },
            ...['s', 'm', 'l'].map(key => ({ label: tr(s, HEIGHT_NAMES[key], HEIGHT_FALLBACK[key]), checked: key === height, radio: true, run: () => setTrackHeight(s, trackId, key) })),
            { separator: true },
            { label: tr(s, 'renameTrack', 'Rename track'), disabled: ro, run: () => runTrackAction(s, trackId, 'rename') },
            { label: tr(s, 'trackMoveUp', 'Move up'), disabled: ro || !beside(-1), run: () => moveTrack(s, trackId, beside(-1).id, 'above') },
            { label: tr(s, 'trackMoveDown', 'Move down'), disabled: ro || !beside(1), run: () => moveTrack(s, trackId, beside(1).id, 'below') },
            { label: tr(s, 'addTrackAbove', 'Add track above'), icon: 'addTrack', disabled: ro || full, run: () => addTrackBeside(s, trackId, 'above') },
            { label: tr(s, 'addTrackBelow', 'Add track below'), disabled: ro || full, run: () => addTrackBeside(s, trackId, 'below') },
            { separator: true },
            { label: tr(s, 'deleteTrack', 'Delete track'), icon: 'trash', disabled: ro, run: () => deleteTrack(s, trackId) }
        ];
        const focus = () => (anchor && anchor.isConnected ? anchor : menuButton(s, trackId));
        return P.openMenu(s, x, y, items, tr(s, 'trackActions', 'Track actions'), focus);
    }
    // The menu of the "add track" button in the timeline's toolbar.
    function openAddTrackMenu(s, button) {
        const rect = button.getBoundingClientRect(), names = { video: ['videoTrack', 'Video track'], audio: ['audioTrack', 'Audio track'], overlay: ['overlayTrack', 'Overlay track'] };
        const items = Object.keys(names).map(kind => ({
            label: tr(s, ...names[kind]), icon: KIND_ICON[kind], attrs: `data-add-track="${kind}"`, disabled: !!s.readonly || !T().trackCapacity(s.project, kind),
            reason: tr(s, 'trackFull', 'This kind of track is full (8 tracks).'), run: () => s.timelineOptions.onAddTrack(kind)
        }));
        return P.openMenu(s, rect.left, rect.bottom, items, tr(s, 'addTrackHint', 'Add track'), () => button, { anchor: button });
    }

    /* ---------------------------------------------------------------- the rows of the timeline */
    // Rows of medium height share the panel: from the least height (six tracks stay in sight in a window of 717 px) over the
    // compact one up to a comfortable one. Small and large rows are fixed. On phones a head has to be 40 px high.
    const LEAST = { overlay: 25, video: 36, audio: 28 }, LOW = { overlay: 26, video: 40, audio: 32 }, HIGH = { overlay: 50, video: 80, audio: 70 };
    const SMALL = { overlay: 25, video: 30, audio: 26 }, LARGE = { overlay: 56, video: 96, audio: 88 }, TOUCH = 41, TALL = 58;
    // Heights in px for the tracks in display order; sizes[i] is 's', 'm' or 'l', room the height below the ruler.
    function rowHeights(tracks, sizes, room, phone) {
        const least = kind => (phone ? TOUCH : LEAST[kind]), low = kind => (phone ? TOUCH : LOW[kind]), fixed = { s: phone ? { overlay: TOUCH, video: TOUCH, audio: TOUCH } : SMALL, l: LARGE };
        const free = tracks.filter((track, i) => sizes[i] === 'm'), total = of => free.reduce((sum, track) => sum + of(track.kind), 0);
        const left = room - tracks.reduce((sum, track, i) => sum + (sizes[i] === 'm' ? 0 : fixed[sizes[i]][track.kind]), 0);
        const share = (from, to) => (to > from ? clamp((left - from) / (to - from), 0, 1) : left >= to ? 1 : 0);
        const a = share(total(least), total(low)), b = share(total(low), total(kind => HIGH[kind]));
        const heights = tracks.map((track, i) => (sizes[i] === 'm' ? Math.floor(least(track.kind) + (low(track.kind) - least(track.kind)) * a + (HIGH[track.kind] - low(track.kind)) * b) : fixed[sizes[i]][track.kind]));
        // The last pixels go to the picture tracks, so that no strip remains below the last row.
        const rest = Math.floor(room - heights.reduce((sum, height) => sum + height, 0)), videos = tracks.map((track, i) => i).filter(i => tracks[i].kind === 'video' && sizes[i] === 'm');
        if (rest > 0 && rest < 12) videos.forEach((i, n) => { heights[i] += Math.floor(rest / videos.length) + (n < rest % videos.length ? 1 : 0); });
        return heights;
    }
    // The head of a track: what it is (and whether it is the target of new media), its name and the states that count. The
    // buttons keep their columns over all tracks. A phone shows one button: the state, or the kind, and the menu behind it.
    function headMarkup(options, track, state, readonly, phone) {
        const { kind } = track, name = options.esc(track.name), text = (key, fallback) => options.esc(options.label(key, fallback));
        const button = (action, icon, key, fallback, attrs, cls, size) => `<button type="button"${cls ? ` class="${cls}"` : ''} data-track-action="${action}" ${attrs} title="${text(key, fallback)}" aria-label="${text(key, fallback)} – ${name}">${options.icon(icon, size || 16)}</button>`;
        const toggle = (action, on, icons, keys, fallbacks) => button(action, icons[+on], keys[+on], fallbacks[+on], `aria-pressed="${on}"${readonly ? ' disabled' : ''}`);
        const menu = 'aria-haspopup="menu"', glyph = track.locked ? 'lock' : track.muted ? 'speakerOff' : track.hidden ? 'eyeOff' : state.solo ? 'solo' : KIND_ICON[kind] + (state.target ? 'Fill' : '');
        if (phone && !state.renaming) return button('menu', glyph, 'trackActions', 'Track actions', menu, 'vs-track-target', 20);
        const target = button('target', KIND_ICON[kind] + (state.target ? 'Fill' : ''), 'targetTrack', 'Target track', `aria-pressed="${!!state.target}"`, 'vs-track-target', 18);
        // While renaming, the field takes the room of the buttons.
        if (state.renaming) return `${phone ? '' : target}<input type="text" class="vs-track-rename" data-track-rename="${options.esc(track.id)}" maxlength="120" value="${name}" aria-label="${text('renameTrack', 'Rename track')}">`;
        const gap = '<span class="vs-track-gap"></span>';
        return `${target}<span class="vs-track-name" data-track-name="${options.esc(track.id)}" title="${name}">${name}</span><span class="vs-track-tools">`
            + (kind === 'overlay' ? gap : toggle('mute', !!track.muted, ['speaker', 'speakerOff'], ['mute', 'unmute'], ['Mute track', 'Unmute track']))
            + (kind === 'audio' ? button('solo', 'solo', 'soloHint', 'Hear only soloed audio in the preview (not saved).', `aria-pressed="${!!state.solo}"`) : toggle('hide', !!track.hidden, ['view', 'eyeOff'], ['hide', 'show'], ['Hide track', 'Show track']))
            + toggle('lock', !!track.locked, ['unlock', 'lock'], ['lock', 'unlock'], ['Lock track', 'Unlock track'])
            + button('menu', 'more', 'trackActions', 'Track actions', menu, 'vs-track-more') + '</span>';
    }
    function createRow(track) {
        const el = document.createElement('div'), label = document.createElement('div'), lane = document.createElement('div');
        el.dataset.trackRow = lane.dataset.trackId = label.dataset.trackDrag = track.id;
        label.className = 'vs-track-label';
        lane.className = 'vs-track-lane';
        el.append(label, lane);
        return { el, label, lane, hint: null, strip: [], text: {}, track, height: 0 };
    }
    // Draws the rows in display order. A row stays the same element as long as its track exists.
    function syncRows(view) {
        const { s, options, rows, rowsHost, phone } = view, project = s.project, readonly = !!s.readonly, order = view.order = T().displayOrder(project.tracks);
        const states = order.map(track => (options.trackState ? options.trackState(track) : {})), heights = rowHeights(order, states.map(state => (state.height === 's' || state.height === 'l' ? state.height : 'm')), view.room, phone);
        const tall = !phone && order.every((track, i) => track.kind === 'overlay' || heights[i] >= TALL), soloed = !!(s.soloIds && order.some(track => s.soloIds.has(track.id)));
        const hint = project.tracks.some(track => track.clips.length) ? null : order.find(track => track.kind === 'video') || order[0], known = new Set(order.map(track => track.id));
        rows.forEach((row, id) => { if (!known.has(id)) { row.strip.forEach(node => node.remove()); row.el.remove(); rows.delete(id); } });
        let before = null;
        order.forEach((track, i) => {
            const state = states[i], isTall = !phone && (tall || heights[i] >= 88) && track.kind !== 'overlay' && heights[i] >= TALL;
            let row = rows.get(track.id);
            if (!row) { row = createRow(track); rows.set(track.id, row); }
            row.track = track; row.height = heights[i];
            TL.put(row, 'class', `vs-track-row vs-row-${track.kind}${isTall ? ' is-tall' : ''}${track.locked ? ' is-locked' : ''}${track.muted ? ' is-muted' : ''}${track.hidden ? ' is-hidden' : ''}${state.solo ? ' is-solo' : ''}${track.kind === 'audio' && soloed && !state.solo ? ' is-quiet' : ''}`, value => { row.el.className = value; });
            TL.put(row, 'height', heights[i], value => row.el.style.setProperty('--vs-row-h', value + 'px'));
            TL.put(row, 'head', headMarkup(options, track, state, readonly, phone), value => {
                const active = document.activeElement, focused = active && row.label.contains(active) ? active.dataset.trackAction : '';
                row.label.innerHTML = value;
                row.label.draggable = !state.renaming && !readonly;
                const field = row.label.querySelector('[data-track-rename]'), again = focused && row.label.querySelector(`[data-track-action="${focused}"]`);
                if (field) { view.rename = field; } else if (again) again.focus({ preventScroll: true });
            });
            if ((hint === track) !== !!row.hint) {
                if (row.hint) { row.hint.remove(); row.hint = null; } else { row.hint = document.createElement('span'); row.hint.className = 'vs-lane-hint'; row.hint.innerHTML = options.icon('plus', 16) + `<span>${options.esc(options.label('laneHint', 'Drag media here or use + in the library'))}</span>`; row.lane.append(row.hint); }
            }
            const next = before ? before.nextSibling : rowsHost.firstChild;
            if (row.el !== next) rowsHost.insertBefore(row.el, next);
            before = row.el;
            // The keyframe strip changes its own elements while it is used: it is always drawn anew.
            row.strip.forEach(node => node.remove());
            const html = options.stripAfter ? options.stripAfter(track, view.k * view.fps, view.laneWidth) : '', template = document.createElement('template');
            template.innerHTML = html;
            row.strip = Array.from(template.content.childNodes);
            if (row.strip.length) { row.el.after(template.content); before = row.strip[row.strip.length - 1]; }
        });
        if (!!view.empty !== !order.length) {
            if (view.empty) { view.empty.remove(); view.empty = null; } else { view.empty = document.createElement('div'); view.empty.className = 'vs-tl-empty'; view.empty.textContent = options.label('noTracks', 'This project has no tracks yet.'); rowsHost.append(view.empty); }
        }
    }

    Object.assign(P, { trackHeight, setTrackHeight, targetTracks, pasteTargets, toggleTarget, toggleSolo, trackState, renameTrack, addTrackBeside, deleteTrack, moveTrack, openTrackMenu, openAddTrackMenu, runTrackAction });
    Object.assign(TL, { rowHeights, syncRows });
})();

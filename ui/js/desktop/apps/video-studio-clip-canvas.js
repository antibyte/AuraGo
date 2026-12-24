(function () {
    'use strict';

    // What the timeline shows: its frame (toolbar, ruler, tracks, overview strip), one element for every clip in view, and
    // the film strips and waveforms on their canvases. Elements and canvases stay as long as their clip stays, so a drag on
    // one clip never touches the picture of another one and nothing goes blank in between.
    //
    // P.TL is the drawing side of video-studio-timeline.js. Heads and row heights come from video-studio-tracks.js, the
    // handles from video-studio-clip-handles.js, ruler and overview from video-studio-ruler.js.
    const P = window.VideoStudioParts;
    const TL = P.TL = P.TL || {};
    const FX = () => window.VideoStudioEffects;
    const Ruler = () => window.VideoStudioRuler;
    const T = () => window.VideoStudioTimeline;
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    // BAND is the height of the name above a film strip. Clips are drawn KEEP px beyond the visible lanes and their pictures
    // MARGIN px, both in small steps, so that a scroll never draws much at once. A clip leaves the page LINGER px later.
    // LANE_END: px behind the last frame of the lanes.
    const BAND = 17, LANE_END = 120, KEEP = 500, KEEP_STEP = 100, LINGER = 600, MARGIN = 250, MARGIN_STEP = 125, MAX_DEVICE = 4096, SPARE = 160, MAX_PICTURES = 600;
    const TINTS = ['wave', 'peak', 'line', 'shade', 'label', 'off', 'track', 'control', 'video', 'overlay', 'text', 'audio'];
    const views = new WeakMap();

    /* ---------------------------------------------------------------- the frame */
    function timelineMarkup() { return '<div class="vs-timeline-body" data-timeline></div>'; }
    function toolbarMarkup(options) {
        const text = (key, fallback) => options.esc(options.label(key, fallback));
        const button = (action, icon, size, key, fallback, attrs) => {
            const label = text(key, fallback), toggle = /aria-pressed/.test(attrs || '');
            return `<button type="button" class="vs-icon-button${size < 20 ? ' is-dense' : ''}${toggle ? ' vs-toggle' : ''}" data-action="${action}" ${attrs || ''} title="${label}" aria-label="${label.replace(/\s*\([^()]*\)$/, '')}">${options.icon(icon, size)}</button>`;
        };
        const toggle = (action, icon, key, fallback) => button(action, icon, 20, key, fallback, 'aria-pressed="false"');
        return `<div class="vs-timeline-toolbar">
 <div class="vs-tool-group" role="group" aria-label="${text('tools', 'Edit tools')}">${toggle('tool-select', 'pointer', 'toolSelect', 'Selection tool (V)')}${toggle('tool-trim', 'trim', 'toolTrim', 'Trim tool (T)')}${toggle('tool-blade', 'blade', 'toolBlade', 'Blade tool (B)')}</div>
 <div class="vs-tool-row">${button('split', 'split', 20, 'splitHintShort', 'Split at the playhead (S)')}${button('delete', 'trash', 20, 'deleteHint', 'Delete (Del)')}${button('duplicate', 'duplicate', 20, 'duplicateHint', 'Duplicate (Ctrl+D)')}${button('track-menu', 'addTrack', 20, 'addTrackHint', 'Add track', 'aria-haspopup="menu" aria-expanded="false"')}</div>
 <div class="vs-context-help" data-context-help aria-hidden="true"></div>
 <div class="vs-tool-row vs-tool-toggles">${toggle('snap', 'snap', 'snapTip', 'Snapping (N)')}${toggle('magnetic', 'magnetic', 'magneticTip', 'Magnetic: close gaps')}${toggle('linked', 'link', 'linkedTip', 'Select picture and sound together')}</div>
 <div class="vs-zoom">${button('zoom-out', 'minus', 16, 'zoomOut', 'Zoom out', 'data-keys="−"')}<input type="range" class="vs-zoom-range" data-zoom min="0" max="100" step="1" aria-label="${text('timelineZoom', 'Timeline zoom')}">${button('zoom-in', 'plus', 16, 'zoomIn', 'Zoom in', 'data-keys="+"')}${button('zoom-fit', 'fit', 18, 'zoomFit', 'Show whole project', 'data-keys="Shift Z"')}</div>
</div>`;
    }
    function frameMarkup(options) {
        const text = (key, fallback) => options.esc(options.label(key, fallback));
        return `${toolbarMarkup(options)}<div class="vs-timeline-scroll"><div class="vs-tl-content">
<div class="vs-ruler"><div class="vs-ruler-label"><span data-ruler-name></span><b data-ruler-value></b></div><div class="vs-ruler-scale" data-ruler><canvas data-ruler-face aria-hidden="true"></canvas><div data-ruler-marks></div><div class="vs-playhead-head" data-playhead><svg width="13" height="18" viewBox="0 0 13 18" aria-hidden="true"><path d="M1.5 0h10a1 1 0 0 1 1 1v10.2a1 1 0 0 1-.3.7l-5.7 5.6-5.7-5.6a1 1 0 0 1-.3-.7V1a1 1 0 0 1 1-1z" fill="var(--vs-playhead)"/></svg><span class="vs-playhead-time" data-timeline-time hidden></span></div></div></div>
<div class="vs-lane-shade" data-lane-shade hidden></div><div class="vs-track-list" data-rows></div><div class="vs-playhead" data-playhead-line></div>
<div class="vs-snap-mark" data-snap-mark hidden></div><div class="vs-blade-line" data-blade-line hidden></div><div class="vs-band" data-band hidden></div><div class="vs-drop" data-drop hidden></div><div class="vs-bubble" data-bubble hidden></div>
</div></div><div class="vs-vscroll" data-vscroll aria-hidden="true" hidden><i></i></div>
<div class="vs-overview-row"><div class="vs-overview-info" data-overview-info></div><div class="vs-overview" data-overview title="${text('overviewHint', 'Drag to scroll, drag the edges to zoom.')}" aria-hidden="true"><canvas data-overview-face></canvas><div class="vs-overview-marks" data-overview-marks></div><div class="vs-overview-window"><b data-overview-edge="start"></b><b data-overview-edge="end"></b></div><i class="vs-overview-needle" data-overview-needle></i></div></div>
<span class="vs-tints" hidden>${TINTS.map(name => `<i class="vs-tint-${name}"></i>`).join('')}</span>`;
    }
    // The view of a timeline root: its elements, the measures of the last render and the clips it shows.
    function open(root, options) {
        let view = views.get(root);
        if (view && view.scroll.parentNode === root) { view.options = options; view.s = options.state; return view; }
        if (view) close(root);
        root.innerHTML = frameMarkup(options);
        const q = selector => root.querySelector(selector);
        view = {
            root, options, s: options.state, abort: new AbortController(),
            scroll: q('.vs-timeline-scroll'), content: q('.vs-tl-content'), rowsHost: q('[data-rows]'), label: q('.vs-ruler-label'), ruler: q('[data-ruler]'),
            rulerName: q('[data-ruler-name]'), rulerValue: q('[data-ruler-value]'), face: q('[data-ruler-face]'), marks: q('[data-ruler-marks]'), head: q('[data-playhead]'),
            line: q('[data-playhead-line]'), stamp: q('[data-timeline-time]'), shade: q('[data-lane-shade]'), snapMark: q('[data-snap-mark]'), blade: q('[data-blade-line]'),
            band: q('[data-band]'), drop: q('[data-drop]'), bubble: q('[data-bubble]'), vscroll: q('[data-vscroll]'), overview: q('[data-overview]'), overviewFace: q('[data-overview-face]'),
            overviewMarks: q('[data-overview-marks]'), overviewWindow: q('.vs-overview-window'), overviewInfo: q('[data-overview-info]'), needle: q('[data-overview-needle]'),
            help: q('[data-context-help]'), zoom: q('[data-zoom]'), buttons: new Map(Array.from(root.querySelectorAll('[data-action]'), button => [button.dataset.action, button])),
            text: {}, rows: new Map(), clips: new Map(), order: [], empty: null, rename: null, links: new Set(), pictures: new Map(), pictureRev: 0, tints: null, tintRev: 0, hold: null,
            headW: 208, rulerH: 36, visible: 0, room: 0, scrollLeft: 0, k: 1, fps: 30, laneWidth: 0, laneFrames: 1, stripWidth: 0, stripHeight: 0, span: 300, phone: false, dpr: 1
        };
        views.set(root, view);
        if (typeof ResizeObserver === 'function') {
            const sizes = new ResizeObserver(() => { if (views.get(root) === view && view.s.project) Ruler().placeBar(view); });
            sizes.observe(view.rowsHost); sizes.observe(view.scroll);
            view.abort.signal.addEventListener('abort', () => sizes.disconnect(), { once: true });
        }
        watchTheme(view);
        return view;
    }
    function get(root) { return views.get(root) || null; }
    function close(root) {
        const view = views.get(root);
        if (!view) return;
        view.abort.abort();
        cancelAnimationFrame(view.paintFrame || 0); window.clearTimeout(view.restTimer);
        views.delete(root);
    }
    // Reads the sizes everything is drawn with: once at the start of a render, never while only the playhead moves.
    function measure(view) {
        const { scroll, overview } = view;
        view.headW = view.label.offsetWidth;
        view.rulerH = view.ruler.parentNode.offsetHeight;
        view.visible = Math.max(0, scroll.clientWidth - view.headW);
        view.room = Math.max(0, scroll.clientHeight - view.rulerH);
        view.stripWidth = overview.clientWidth;
        view.stripHeight = overview.clientHeight;
        view.phone = view.root.clientWidth <= 650;
        view.dpr = Math.max(1, window.devicePixelRatio || 1);
        if (!view.tints) readTints(view);
    }
    function syncToolbar(view) {
        const { s, buttons, zoom } = view, readonly = !!s.readonly, idle = readonly || !s.selectedClipId, tool = readonly ? 'select' : s.tool || 'select';
        const press = (name, on) => { const button = buttons.get(name); if (button && button.getAttribute('aria-pressed') !== String(!!on)) button.setAttribute('aria-pressed', String(!!on)); };
        ['select', 'trim', 'blade'].forEach(name => press('tool-' + name, tool === name));
        press('snap', s.snap !== false); press('magnetic', s.magnetic); press('linked', !s.view || s.view.linked !== false);
        const off = { split: idle, delete: idle, duplicate: idle, 'track-menu': readonly, magnetic: readonly, 'tool-trim': readonly, 'tool-blade': readonly };
        Object.keys(off).forEach(name => { const button = buttons.get(name); if (button && button.disabled !== off[name]) button.disabled = off[name]; });
        const at = Ruler().zoomValue(s.zoom || 1), text = at.toFixed(1);
        if (zoom.dataset.at !== text) {
            zoom.dataset.at = text;
            zoom.value = text;
            zoom.style.setProperty('--b', `calc(${text}% + ${(4 - at * .08).toFixed(2)}px)`);
        }
        view.root.dataset.tool = tool;
    }

    /* ---------------------------------------------------------------- clips */
    // A transition is an overlap of two clips. The timeline shows the cut in its middle: both clips end there and the mark
    // of the transition lies over it. Returns the clips by start with the frames they are drawn from and to.
    function spans(clips) {
        const list = clips.slice().sort((a, b) => a.start - b.start).map(clip => ({ clip, from: clip.start, to: clip.start + clip.duration }));
        for (let i = 0; i < list.length - 1; i++) {
            const overlap = list[i].clip.start + list[i].clip.duration - list[i + 1].clip.start;
            if (!list[i].clip.transition || overlap <= 0) continue;
            list[i].to -= overlap / 2;
            list[i + 1].from += overlap / 2;
        }
        return list;
    }
    function windowOf(view, margin, step) {
        return { from: Math.floor((view.scrollLeft - margin) / step) * step, to: Math.ceil((view.scrollLeft + (view.visible || 1600) + margin) / step) * step };
    }
    const keepOf = view => windowOf(view, KEEP, KEEP_STEP);
    const kindOf = (track, clip) => (clip.text ? 'text' : track.kind === 'audio' ? 'audio' : track.kind === 'overlay' ? 'overlay' : 'video');
    // Whether the clip has a sound of its own: a clip on a sound track, or a video clip that still carries its sound.
    function sounds(track, clip, asset) {
        if (!asset || clip.text) return false;
        return track.kind === 'audio' || track.kind === 'video' && asset.kind === 'video' && !!asset.has_audio && !clip.audio_detached && !FX().hasRamp(clip);
    }
    function createClip(id) {
        const el = document.createElement('div');
        el.dataset.clipId = id;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.innerHTML = '<div class="vs-clip-face"><div class="vs-clip-band"><span class="vs-clip-title"><span class="vs-clip-name"></span></span><span class="vs-clip-badges"></span></div><span class="vs-trim vs-trim-start" data-trim="start"></span><span class="vs-trim vs-trim-end" data-trim="end"></span></div>';
        const face = el.firstChild, band = face.firstChild;
        return { id, el, face, name: band.firstChild.firstChild, badges: band.lastChild, canvas: null, handles: null, tx: null, text: {}, sig: '', rev: 0, missing: false };
    }
    // Writes something only when it differs from what was written last.
    function put(entry, key, value, write) { if (entry.text[key] !== value) { entry.text[key] = value; write(value); } }
    // Places an element with px values.
    function box(entry, key, el, values) { for (const name in values) put(entry, key + name, values[name].toFixed(2), value => { el.style[name] = value + 'px'; }); }
    // A reversed copy is a file of its own; its name says so (VideoStudioEdit.reversedName).
    function isReversed(options, asset, name) {
        return !!asset && asset.kind === 'video' && name.replace(/\.[A-Za-z0-9]{1,5}$/, '').endsWith(' (' + options.label('reversedSuffix', 'reversed') + ')');
    }
    // The marks at the right end of the band, the most important first; as many as leave room for the name.
    function badgesOf(options, clip, asset, name, width, rows, open) {
        const holds = holder => !!holder.keyframes && Object.keys(holder.keyframes).length > 0, keyed = holds(clip) || (clip.effects || []).some(holds);
        const mark = icon => `<span class="vs-clip-mark">${options.icon(icon, 13)}</span>`, speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1, list = [];
        if (!asset) list.push(mark('warn'));
        if (clip.disabled) list.push(mark('power'));
        if (isReversed(options, asset, name)) list.push(mark('reverse'));
        if (speed !== 1) list.push(`<span class="vs-clip-speed">${options.esc(new Intl.NumberFormat(P.uiLocale(), { maximumFractionDigits: 2 }).format(speed))}×</span>`);
        if (clip.effects && clip.effects.length || clip.mask || clip.blend && clip.blend !== 'normal') list.push(mark('effects'));
        if (clip.link) list.push(mark('link'));
        if (keyed && !rows) list.push(mark('diamond'));
        if (clip.audio_detached && !clip.link) list.push(mark('detach'));
        // The speed ramp always has its mark; the style sheet hides it where the clip is too narrow for any.
        const ramp = FX().hasRamp(clip) ? `<span class="vs-clip-ramp">${options.icon('ramp', 13)}${asset && asset.kind === 'video' && asset.has_audio && !clip.audio_detached ? options.icon('speakerOff', 13) : ''}</span>` : '';
        // On the chosen clip the diamond is a button for the rows below (the clip's menu has the same command for the keyboard).
        const says = rows ? options.esc(options.label(open ? 'keyRowsHide' : 'keyRowsShow', open ? 'Hide the keyframes below the clip' : 'Show the keyframes below the clip')) : '';
        const button = rows ? `<span class="vs-clip-rows${open ? ' is-open' : ''}" data-key-rows title="${says}">${options.icon(open ? 'diamondFilled' : 'diamond', 13)}</span>` : '';
        return ramp + list.slice(0, Math.max(0, Math.floor((width - 62) / 18) - (ramp ? 1 : 0) - (rows ? 1 : 0))).join('') + button;
    }
    // The timeline frames of all keyframes of a clip, each once.
    function keyFrames(clip) {
        const frames = new Set(), K = window.VideoStudioKeyframeEdit;
        if (K) K.keyedPaths(clip).forEach(path => K.keysOf(clip, path).forEach(key => frames.add(key.f)));
        return Array.from(frames, f => FX().timelineAt(clip, f));
    }
    // The keyframe under the playhead is filled with the accent colour.
    function markKeys(view, frame) {
        const nodes = view.keyed && view.keyed.keys ? view.keyed.keys.children : [];
        for (const node of nodes) node.classList.toggle('is-now', Number(node.dataset.at) === frame);
    }
    function placeClip(view, entry, row, item) {
        const { s, options, k } = view, { track } = row, { clip } = item, project = s.project, { el } = entry;
        const asset = project.assets.find(candidate => candidate.id === clip.asset_id) || null, kind = kindOf(track, clip);
        const x = item.from * k, w = Math.max(3, (item.to - item.from) * k - 1), h = row.height - 3, low = h < 44, still = kind === 'overlay' && h < 30, selected = view.isSelected(clip.id);
        const name = clip.text ? clip.text.split(/\r?\n/)[0] : asset ? (options.assetName ? options.assetName(asset) : asset.name) : options.label('missingMedia', 'Missing media');
        const range = `${T().shortClock(clip.start, project)}–${T().shortClock(clip.start + clip.duration, project)}`;
        const states = (clip.disabled ? `, ${options.label('disabledClip', 'Disabled')}` : '') + (FX().hasRamp(clip) ? `, ${options.label('rampBadge', 'Speed ramp')}` : '');
        const partner = !selected && !!clip.link && view.links.has(clip.link);
        Object.assign(entry, { x, w, h, k, kind, clip, track, asset, low, still, selected, lead: item.from - clip.start, tail: clip.start + clip.duration - item.to });
        put(entry, 'class', `vs-clip vs-clip-${kind}${selected ? ' is-selected' : ''}${partner ? ' is-partner' : ''}${clip.disabled ? ' is-disabled' : ''}${clip.link ? ' is-linked' : ''}${clip.audio_detached ? ' is-detached' : ''}${asset ? '' : ' is-offline'}${w < 72 ? ' is-narrow' : ''}${w < 34 ? ' is-tiny' : ''}${low ? ' is-low' : ''}${still ? ' is-still' : ''}`, value => { el.className = value; });
        put(entry, 'colour', T().LABEL_COLORS.includes(clip.label) ? `var(--vs-label-${clip.label})` : `var(--vs-clip-${kind})`, value => el.style.setProperty('--c', value));
        // As a share of the lane: a zoom changes the lane alone, and the browser needs no new style for 200 clips.
        const share = (frames, gap) => `calc(${(frames / view.laneFrames * 100).toFixed(6)}% - ${(frames / view.laneFrames * LANE_END + gap).toFixed(3)}px)`;
        put(entry, 'left', share(item.from, 0), value => { el.style.left = value; });
        put(entry, 'width', share(item.to - item.from, 1), value => { el.style.width = value; });
        put(entry, 'track', track.id, value => { el.dataset.trackId = value; });
        put(entry, 'label', clip.label || '', value => { if (value) el.dataset.label = value; else delete el.dataset.label; });
        put(entry, 'pressed', String(selected), value => el.setAttribute('aria-pressed', value));
        put(entry, 'said', `${name} ${range}${states}`, value => el.setAttribute('aria-label', value));
        // The tip says what cannot be read on the clip; over a clip that shows its whole name it would only be in the way.
        put(entry, 'title', states || !asset && !clip.text || w < name.length * 6.6 + 54 ? `${name} · ${range}${states}` : '', value => { if (value) el.title = value; else el.removeAttribute('title'); });
        put(entry, 'name', clip.text ? name : P.plainName(name), value => { entry.name.textContent = value; });
        const chosen = selected && s.selectedClipId === clip.id && track.kind !== 'audio', keys = chosen ? keyFrames(clip) : [];
        put(entry, 'badges', badgesOf(options, clip, asset, name, w, chosen && w >= 48 && (keys.length > 0 || FX().hasRamp(clip)), !!s.view && s.view.keyRows), value => { entry.badges.innerHTML = value; });
        // The keyframes of the chosen clip, as a share of it like the clip in its lane.
        put(entry, 'keys', keys.filter(frame => frame >= item.from && frame <= item.to).map(frame => `<i data-at="${Math.round(frame)}" style="left:clamp(7px,${((frame - item.from) / (item.to - item.from) * 100).toFixed(4)}%,calc(100% - 7px))"></i>`).join(''), value => {
            if (!value && !entry.keys) return;
            if (!entry.keys) { entry.keys = document.createElement('span'); entry.keys.className = 'vs-clip-keys'; entry.face.append(entry.keys); }
            entry.keys.innerHTML = value;
        });
        if (keys.length) { view.keyed = entry; markKeys(view, s.frame); }
        put(entry, 'media', asset && options.clipMedia ? options.clipMedia(asset, clip, track, k, w) : '', value => {
            if (entry.canvas) entry.canvas.remove();
            entry.face.insertAdjacentHTML('afterbegin', value);
            entry.canvas = value ? entry.face.firstChild : null;
            entry.sig = ''; ['left', 'width', 'height'].forEach(name => { entry.text['canvas-' + name] = undefined; });
        });
        placeTransition(view, entry, item);
        // While a zoom runs the grips nobody sees can wait.
        if (!view.quick || selected || el.matches(':hover')) TL.placeHandles(view, entry);
    }
    // The mark of a transition: a child of the outgoing clip that reaches over the cut to both sides.
    const BOW_TIE = '<svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true"><path d="M.5.8v8.4a.4.4 0 0 0 .6.3L7 5.7l5.9 3.8a.4.4 0 0 0 .6-.3V.8a.4.4 0 0 0-.6-.3L7 4.3 1.1.5a.4.4 0 0 0-.6.3z" fill="currentColor"/></svg>';
    function placeTransition(view, entry, item) {
        const { options, s, k } = view, { clip } = item, overlap = (clip.start + clip.duration - item.to) * 2;
        if (!clip.transition || !(overlap > 0)) {
            if (entry.tx) { entry.tx.remove(); entry.tx = null; entry.text.tx = entry.text.txStyle = undefined; }
            return;
        }
        const width = Math.max(12, overlap * k), name = T().transitionName(options, clip), chosen = s.txSelected === clip.id && s.selectedClipId === clip.id;
        const words = width >= 124 ? name : width >= 58 ? seconds(view, overlap, 1) : '';
        if (!entry.tx) { entry.tx = document.createElement('span'); entry.tx.dataset.transition = clip.id; entry.el.append(entry.tx); }
        put(entry, 'tx', name + '|' + words, () => { entry.tx.title = name; entry.tx.innerHTML = BOW_TIE + (words ? `<span>${options.esc(words)}</span>` : ''); });
        put(entry, 'txStyle', `${chosen}|${width.toFixed(2)}`, () => { entry.tx.className = 'vs-transition' + (chosen ? ' is-selected' : ''); entry.tx.style.width = width.toFixed(2) + 'px'; entry.tx.style.right = (-width / 2 - .5).toFixed(2) + 'px'; });
    }
    // Draws the clips in view (and the selected ones) and takes the others away. With `few` at most that many clips out of
    // sight are made at once; view.keep stays empty while some are left for the next frame. While a zoom runs (quick) every
    // clip changes, so only those in view stay; the others come back when it rests.
    function syncClips(view, few, quick) {
        const { s, options, k, scrollLeft, visible } = view, range = quick ? windowOf(view, 0, 1) : keepOf(view), rows = [], seen = new Set();
        const focus = document.activeElement, focused = focus && focus.dataset ? focus.dataset.clipId : '';
        view.quick = !!quick;
        view.keep = quick ? null : range;
        // While a rubber band is drawn its clips stand for the selection.
        view.isSelected = id => (view.picked ? view.picked.has(id) : options.isSelected ? options.isSelected(id) : s.selectedClipId === id);
        view.links.clear();
        view.order.forEach(track => track.clips.forEach(clip => { if (clip.link && view.isSelected(clip.id)) view.links.add(clip.link); }));
        view.order.forEach(track => {
            const list = spans(track.clips).filter(item => {
                const more = !quick && view.clips.has(item.clip.id) ? LINGER : 0;
                return (Math.max(item.from * k + 3, item.to * k) >= range.from - more && item.from * k <= range.to + more) || view.isSelected(item.clip.id) || item.clip.id === focused;
            });
            list.forEach(item => seen.add(item.clip.id));
            rows.push([view.rows.get(track.id), list]);
        });
        view.clips.forEach((entry, id) => { if (!seen.has(id)) { entry.el.remove(); view.clips.delete(id); } });
        let made = 0;
        rows.forEach(([row, list]) => {
            let before = null;
            list.forEach(item => {
                let entry = view.clips.get(item.clip.id);
                if (!entry) {
                    if (few && made >= few && (item.from * k > scrollLeft + visible || item.to * k < scrollLeft)) { view.keep = null; return; }
                    made++;
                    entry = createClip(item.clip.id); view.clips.set(item.clip.id, entry);
                }
                placeClip(view, entry, row, item);
                const next = before ? before.nextSibling : row.lane.firstChild;
                if (entry.el !== next) row.lane.insertBefore(entry.el, next);
                before = entry.el;
            });
        });
    }

    /* ---------------------------------------------------------------- pictures */
    // The empty canvas of a clip; paintClips draws on it. Titles have none.
    function clipMedia(s, asset, clip, track) {
        if (clip.text || !asset.kind) return '';
        return `<canvas data-clip-canvas="${track.kind === 'audio' || asset.kind === 'audio' ? 'wave' : 'film'}" aria-hidden="true"></canvas>`;
    }
    // Gives a canvas its size in device pixels, empties it and returns a context that counts in CSS pixels. A new size costs
    // more than the drawing: with `spare` a canvas is made that much too wide at most and kept while it fits.
    function surface(canvas, width, height, dpr, spare) {
        const need = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr)), ctx = canvas.getContext('2d');
        const w = !spare ? need : canvas.height === h && canvas.width >= need && canvas.width < need + 2 * spare ? canvas.width : Math.ceil(need / spare) * spare;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return ctx;
    }
    // While a zoom runs only what is in view is drawn; the margin follows when it rests.
    function paintClips(view, quick) {
        if (!view.visible) return;
        const range = view.painted = quick ? windowOf(view, 0, 1) : windowOf(view, MARGIN, MARGIN_STEP);
        // Drawing asks for the style of the page, so first every canvas gets its place and then all are drawn.
        const jobs = [];
        view.clips.forEach(entry => { const job = entry.canvas && prepare(view, entry, range); if (job) jobs.push(job); });
        jobs.forEach(draw => draw());
        window.clearTimeout(view.restTimer);
        // The scroll event makes the clips beside the view, a few per frame, and draws at the end.
        if (quick || !view.keep) view.restTimer = window.setTimeout(() => { view.quick = false; if (views.get(view.root) === view) view.scroll.dispatchEvent(new Event('scroll')); }, 140);
    }
    // Places the canvas over the part of a clip that lies in the range; returns the drawing when something about it changed.
    function prepare(view, entry, range) {
        const { canvas, clip, asset, x, w } = entry, wave = canvas.dataset.clipCanvas === 'wave', h = wave || entry.still ? entry.h : entry.h - BAND;
        const x0 = Math.floor(Math.max(0, range.from - x)), x1 = Math.ceil(Math.min(entry.still ? Math.min(w, h) : w, range.to - x));
        if (x1 <= x0 || h < 4) { if (!canvas.hidden) { canvas.hidden = true; entry.sig = ''; } return null; }
        const media = view.s.media, data = wave ? media.peaks(asset) : null, thumbs = wave ? null : media.thumbs(asset), phase = wave ? 0 : phaseOf(view, entry);
        const sig = [x0, x1, w.toFixed(1), h, view.dpr, view.k, asset.id, clip.offset, clip.speed, clip.ramp ? JSON.stringify(clip.ramp) : '', entry.lead, clip.duration, phase.toFixed(1)]
            .concat(wave ? [clip.volume, clip.fade_in, clip.fade_out, data ? data.peaks.length : 0, view.tintRev] : [thumbs.length, thumbs.length ? thumbs[0].url : '']).join('|');
        if (entry.sig === sig && !(entry.missing && entry.rev !== view.pictureRev)) return null;
        entry.sig = sig; entry.rev = view.pictureRev; entry.missing = false;
        if (canvas.hidden) canvas.hidden = false;
        const dpr = Math.min(view.dpr, MAX_DEVICE / (x1 - x0)), ctx = surface(canvas, x1 - x0, h, dpr, SPARE);
        box(entry, 'canvas-', canvas, { left: x0, width: canvas.width / dpr, height: h });
        return () => {
            if (!wave) paintFilm(view, entry, ctx, thumbs, x0, x1, h, phase);
            else if (data && data.peaks.length) paintWave(view, entry, ctx, data, x0, x1, h);
        };
    }
    // While an edge is dragged or the content slips, the pictures keep their place in time (view.hold has the clips as they
    // were); at rest the first picture stands at the start of the clip.
    function phaseOf(view, entry) {
        const held = view.hold && view.hold.get(entry.id), speed = Number(entry.clip.speed) > 0 ? Number(entry.clip.speed) : 1;
        if (!held) return 0;
        return (entry.asset.kind === 'image' ? held.start - entry.clip.start : (held.offset - entry.clip.offset) / speed) * view.k;
    }
    function paintFilm(view, entry, ctx, thumbs, x0, x1, h, phase) {
        const { clip, asset, lead, k, w } = entry, dpr = ctx.getTransform().a;
        const tile = entry.still ? h : Math.max(8, h * clamp((Number(asset.width) || 16) / (Number(asset.height) || 9), .45, 2.4));
        for (let i = Math.floor((x0 - phase) / tile); i * tile + phase < x1; i++) {
            const at = i * tile + phase, frame = lead + clamp(at + tile * .3, 0, w) / k, face = faceAt(view, thumbs, (clip.offset + FX().clipSource(clip, frame)) / view.fps);
            if (!face || face.partial) entry.missing = true;
            if (!face) continue;
            ctx.drawImage(tileOf(face.item, (tile + .5) * dpr, h * dpr), at - x0, 0, tile + .5, h);
            if (at > .5) { ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.fillRect(Math.round((at - x0) * dpr) / dpr, 0, 1 / dpr, h); }
        }
    }
    // A picture cut and reduced to the tile of a row, in device pixels. It is made once per size: a strip repeats it often.
    function tileOf(item, width, height) {
        const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height)), key = w + 'x' + h;
        let tile = item.tiles.get(key);
        if (!tile) {
            const { face } = item, scale = Math.max(w / face.width, h / face.height), sw = w / scale, sh = h / scale;
            tile = drawn(w, h, ctx => ctx.drawImage(face, (face.width - sw) / 2, (face.height - sh) / 2, sw, sh, 0, 0, w, h));
            if (item.tiles.size > 3) item.tiles.delete(item.tiles.keys().next().value);
            item.tiles.set(key, tile);
        }
        return tile;
    }
    // Draws into a canvas of its own and returns a picture that is quick to draw again.
    function drawn(width, height, draw) {
        const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height }), ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        draw(ctx);
        return canvas.transferToImageBitmap ? canvas.transferToImageBitmap() : canvas;
    }
    // The picture nearest to a source time. For one that is still loading stands the nearest one that is there.
    function faceAt(view, thumbs, time) {
        if (!thumbs.length) return null;
        const pick = window.VideoStudioMedia.pickThumb, item = picture(view, pick(thumbs, time).url);
        if (item.face) return { item };
        const near = pick(thumbs.filter(thumb => picture(view, thumb.url).face), time);
        return near ? { item: picture(view, near.url), partial: true } : null;
    }
    // Decoded pictures by address, reduced to what a strip needs (a still may be a 4K file).
    function picture(view, url) {
        let item = view.pictures.get(url);
        if (!item) {
            item = { face: null, tiles: new Map() };
            view.pictures.set(url, item);
            // Long sessions with much media: the oldest pictures go; one that comes back into view is loaded again.
            if (view.pictures.size > MAX_PICTURES) view.pictures.delete(view.pictures.keys().next().value);
            const image = new Image();
            image.decoding = 'async';
            image.onload = () => {
                const width = Math.max(1, image.naturalWidth), height = Math.max(1, image.naturalHeight), scale = Math.min(1, 240 / Math.max(width, height)), w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
                item.face = drawn(w, h, ctx => ctx.drawImage(image, 0, 0, w, h));
                view.pictureRev++;
                repaint(view);
            };
            image.src = url;
        }
        return item;
    }
    function repaint(view) {
        if (view.paintFrame) return;
        view.paintFrame = requestAnimationFrame(() => { view.paintFrame = 0; if (views.get(view.root) === view && view.s.project && !view.s.disposed) paintClips(view); });
    }

    /* ---------------------------------------------------------------- waveforms */
    // The height of a level: -48 to 0 dB over the whole body, a little expanded so that beats stand out of the bed.
    function shape(value) { return value <= .00398 ? 0 : Math.pow(Math.min(1, (20 * Math.log10(value) + 48) / 48), 1.1); }
    // Tall rows have a name line above the waveform; in low rows the name lies on it and the waveform has the full height.
    function waveTop(height) { return height < 44 ? 2 : 15; }
    // The volume line: 100 % stands at three quarters of the body, 200 % at its top. It only shows the level.
    function volumePos(percent) { const value = clamp(percent, 0, 200); return value <= 100 ? value * .0075 : .75 + (value - 100) * .0025; }
    function volumeAt(position) { const p = clamp(position, 0, 1); return p <= .75 ? p / .0075 : 100 + (p - .75) / .0025; }
    function volumeY(clip, height) { const top = waveTop(height); return top + (height - top) * (1 - volumePos((clip.volume == null ? 1 : Number(clip.volume)) * 100)); }
    // What the fades leave of the sound at a frame of the clip (0 to 1).
    function fadeGain(clip, frame) {
        let gain = 1;
        if (clip.fade_in > 0 && frame < clip.fade_in) gain *= clamp(frame / clip.fade_in, 0, 1);
        if (clip.fade_out > 0 && frame > clip.duration - clip.fade_out) gain *= clamp((clip.duration - frame) / clip.fade_out, 0, 1);
        return gain;
    }
    // The media module knows the peaks only; the body of the sound is their local mean, 6 dB lower.
    const bodies = new WeakMap();
    function bodyOf(peaks) {
        let body = bodies.get(peaks);
        if (body) return body;
        body = new Float32Array(peaks.length);
        for (let i = 0; i < peaks.length; i++) {
            const a = Math.max(0, i - 3), b = Math.min(peaks.length - 1, i + 3);
            let sum = 0;
            for (let j = a; j <= b; j++) sum += peaks[j];
            body[i] = sum / (b - a + 1) * .5;
        }
        bodies.set(peaks, body);
        return body;
    }
    // Highest peak and mean body between two positions in peak steps; within one step the value is interpolated.
    function levelBetween(peaks, body, from, to) {
        if (to <= 0 || from >= peaks.length) return [0, 0];
        if (to - from < 1) {
            const at = clamp((from + to) / 2 - .5, 0, peaks.length - 1), i = Math.floor(at), j = Math.min(peaks.length - 1, i + 1), t = at - i;
            return [peaks[i] * (1 - t) + peaks[j] * t, body[i] * (1 - t) + body[j] * t];
        }
        const a = Math.max(0, Math.floor(from)), b = Math.min(peaks.length, Math.ceil(to));
        let top = 0, sum = 0;
        for (let i = a; i < b; i++) { if (peaks[i] > top) top = peaks[i]; sum += body[i]; }
        return [top, sum / (b - a)];
    }
    // The waveform with volume and fades already applied, and the line that shows them.
    function paintWave(view, entry, ctx, data, x0, x1, h) {
        const { clip, lead, k } = entry, { tints, fps } = view, { peaks, perSecond } = data, body = bodyOf(peaks), dpr = ctx.getTransform().a, step = 1 / dpr;
        const count = Math.max(1, Math.round((x1 - x0) * dpr)), top = waveTop(h), H = h - top - 1, volume = clip.volume == null ? 1 : Number(clip.volume);
        const sourceAt = frame => (clip.offset + FX().clipSource(clip, frame)) / fps * perSecond, high = new Path2D(), low = new Path2D();
        let from = sourceAt(lead + x0 / k);
        for (let i = 0; i < count; i++) {
            const frame = lead + (x0 + (i + 1) * step) / k, to = sourceAt(frame), gain = volume * fadeGain(clip, frame - step / k / 2);
            const level = levelBetween(peaks, body, from, to), hp = Math.max(.75, shape(level[0] * gain) * H), hr = Math.min(hp, shape(level[1] * gain) * H);
            high.rect(i * step, h - hp, step, hp);
            if (hr > 0) low.rect(i * step, h - hr, step, hr);
            from = to;
        }
        ctx.fillStyle = tints.peak; ctx.fill(high);
        ctx.fillStyle = tints.wave; ctx.fill(low);
        // Clip frames to canvas px; a clip that ends in a transition shows only the part up to the cut.
        const at = frame => (frame - lead) * k - x0, y = Math.round(volumeY(clip, h) - .5) + .5, start = at(0), end = at(clip.duration), a = at(clip.fade_in || 0), b = at(clip.duration - (clip.fade_out || 0));
        ctx.fillStyle = tints.shade;
        if (clip.fade_in > 0) { ctx.beginPath(); ctx.moveTo(start, y); ctx.lineTo(a, y); ctx.lineTo(start, h); ctx.fill(); }
        if (clip.fade_out > 0) { ctx.beginPath(); ctx.moveTo(end, y); ctx.lineTo(b, y); ctx.lineTo(end, h); ctx.fill(); }
        ctx.strokeStyle = tints.line; ctx.lineWidth = 1; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(start, clip.fade_in > 0 ? h : y); ctx.lineTo(a, y); ctx.lineTo(b, y); ctx.lineTo(end, clip.fade_out > 0 ? h : y);
        ctx.stroke();
    }

    /* ---------------------------------------------------------------- colours of the theme */
    // A canvas knows neither custom properties nor color-mix(): hidden elements carry the colours. They are read again when
    // the desktop changes its theme; the theme's style sheet may arrive a moment after the attribute.
    function readTints(view) {
        const next = { font: getComputedStyle(view.root).fontFamily };
        TINTS.forEach(name => { next[name] = getComputedStyle(view.root.querySelector('.vs-tint-' + name)).color; });
        const key = JSON.stringify(next);
        if (view.tintKey === key) return false;
        view.tintKey = key; view.tints = next; view.tintRev++;
        return true;
    }
    function watchTheme(view) {
        if (typeof MutationObserver !== 'function') return;
        const check = () => {
            if (views.get(view.root) !== view || !view.root.isConnected || !view.visible || !view.s.project || !readTints(view)) return;
            paintClips(view);
            Ruler().paint(view);
            (TL.onTints || []).forEach(fn => fn(view.s, view.tints));
        };
        const observer = new MutationObserver(() => [0, 120, 400, 1200].forEach(ms => window.setTimeout(check, ms)));
        new Set([view.root.closest('[data-theme]'), document.body, document.documentElement]).forEach(el => { if (el) observer.observe(el, { attributes: true, attributeFilter: ['data-theme', 'data-mode', 'data-appearance', 'class', 'style'] }); });
        view.abort.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }

    // Seconds in the language of the page, with a real minus sign.
    function seconds(view, frames, digits) {
        return new Intl.NumberFormat(P.uiLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(frames / view.fps).replace(/^-/, '−') + ' s';
    }

    Object.assign(TL, {
        markKeys,
        BAND, LANE_END, open, get, close, measure, syncToolbar, syncClips, spans, windowOf, keepOf, sounds, surface, paintClips, repaint, seconds, put, box,
        shape, waveTop, volumePos, volumeAt, volumeY, fadeGain, bodyOf, levelBetween
    });
    (P.regions = P.regions || {}).timeline = { ws: 'edit', markup: timelineMarkup };
    // Another project: the addresses of the old pictures are gone.
    (P.onProject = P.onProject || []).push(s => { const root = s.q && s.q('[data-timeline]'), view = root && get(root); if (view) view.pictures.clear(); });
    Object.assign(P, { clipMedia });
})();

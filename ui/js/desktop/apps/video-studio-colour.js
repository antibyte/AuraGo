(function () {
    'use strict';

    // The colour workspace: which clip is graded, the comparison with the ungraded picture, the looks and the clip strip.
    // The wheels, sliders, the effect stack and the scopes are in video-studio-grade.js.
    // - The graded clip is the selected picture clip under the playhead, else the topmost one there; that one becomes the
    //   selection. While the project plays the display follows the picture and the selection stays.
    // - The project itself never changes for a preview: P.previewProject(s) hands the painter a shallow copy without the
    //   colour (before), with another look (pointer on a tile) or without any effect (picking the key colour).
    // - Split picture: every paint is done twice in one task, first ungraded into the canvas over the picture, then graded.
    //   So both halves are always the same frame, and the scopes read the graded one.
    // - Look tiles and the clip strip are painted by the studio of the effects library (P.studioPicture); this file only
    //   provides the pictures. The state is kept per window.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const T = () => window.VideoStudioTimeline;
    const Fx = () => window.VideoStudioEffects;
    const K = () => window.VideoStudioKeyframeEdit;
    const Media = () => window.VideoStudioMedia;
    const nothing = () => window.VideoStudioEdit.REASON.nothing;
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    const now = () => performance.now();

    const FACE_W = 256, FACE_H = 144;   // the size the studio paints
    const POSTER = 0.42;                // where in a clip its picture in the strip is taken
    const FACE_WAIT = 130, FACE_PLAY = 900; // ms after the last paint, and between two rounds while the project plays
    const SPLIT_SAMPLES = 30, SPLIT_BUDGET = 10; // ms, the median of the samples
    const HOLD = 350;                   // a longer press on "Before" is a look, not a switch
    const NO_PIXELS = { x: 0, y: 0, width: 0, height: 0 };
    const COLOUR = ['color', 'lut'];

    /* ---------------------------------------------------------------- rules without DOM */
    const assetOf = (project, clip) => (project.assets || []).find(asset => asset.id === clip.asset_id) || null;
    const inside = (clip, frame) => frame >= clip.start && frame < clip.start + clip.duration;
    function isPicture(project, track, clip) {
        if (track.kind === 'audio' || track.hidden || clip.disabled || clip.text) return false;
        const asset = assetOf(project, clip);
        return !!asset && (asset.kind === 'video' || asset.kind === 'image') && !(Media() && Media().isArtwork(asset));
    }
    // {clip, track} of the clip that is graded at a frame, or null. Tracks are painted in their order, so the last one is on
    // top; a picture on an overlay track (a logo) comes after every film track.
    function targetOf(project, selected, frame) {
        let best = null, rank = -1;
        ((project && project.tracks) || []).forEach((track, index) => track.clips.forEach(clip => {
            if (!inside(clip, frame) || !isPicture(project, track, clip)) return;
            const own = clip.id === selected ? 1e6 : (track.kind === 'video' ? 1e3 : 0) + index;
            if (own > rank) { best = { clip, track }; rank = own; }
        }));
        return best;
    }
    // A clip that shows another colour than its file.
    function isGraded(clip) {
        return (clip.effects || []).some(entry => {
            if (!entry.on || !COLOUR.includes(entry.id)) return false;
            if (entry.id === 'lut') return !!(entry.params && entry.params.lut);
            return Object.keys(entry.keyframes || {}).length > 0 || Fx().effect('color').params.some(param => entry.params && typeof entry.params[param.id] === 'number' && Math.abs(entry.params[param.id] - param.default) > 1e-6);
        });
    }
    // The film in its order: every picture on the film tracks, and pictures on overlay tracks that are graded.
    function filmsOf(project, target) {
        return ((project && project.tracks) || []).flatMap((track, index) => track.clips.filter(clip => isPicture(project, track, clip) && (track.kind === 'video' || clip.id === target || isGraded(clip))).map(clip => ({ clip, track, index })))
            .sort((a, b) => a.clip.start - b.clip.start || a.index - b.index);
    }
    const mapClips = (project, change) => Object.assign({}, project, { tracks: project.tracks.map(track => (track.kind === 'audio' ? track : Object.assign({}, track, { clips: track.clips.map(clip => change(clip, track)) }))) });
    const bare = clip => (clip.effects && clip.effects.some(entry => COLOUR.includes(entry.id)) ? Object.assign({}, clip, { effects: clip.effects.filter(entry => !COLOUR.includes(entry.id)) }) : clip);
    // The project without the colour of the graded clip. Its neighbours on the track lose theirs too (they show together in
    // a transition), and so does every clip that is not on screen: the next shot must not flash up graded.
    function ungraded(project, target, frame) {
        return mapClips(project, (clip, track) => (track.id === target.track.id || !inside(clip, frame) ? bare(clip) : clip));
    }
    const lookAt = clip => (clip.effects || []).findIndex(entry => entry.id === 'lut');
    const lookOf = clip => { const entry = clip && (clip.effects || [])[lookAt(clip)]; return String((entry && entry.on && entry.params && entry.params.lut) || ''); };
    // A clip with another look ('' for none), as a copy: what a click on its tile would show.
    function withLook(clip, ref) {
        const list = (clip.effects || []).slice(), at = lookAt(clip);
        if (!ref) return at < 0 ? clip : Object.assign({}, clip, { effects: list.filter((_, index) => index !== at) });
        const entry = at < 0 ? { id: 'lut', params: {} } : list[at], next = Object.assign({}, entry, { on: true, params: Object.assign({}, entry.params, { lut: ref }) });
        if (at < 0) list.push(next); else list[at] = next;
        return Object.assign({}, clip, { effects: list });
    }
    // The edit behind a click on a tile: exactly one LUT effect with this look, or no LUT effect. true or a reason.
    function setLook(project, clipId, ref, frame) {
        const found = T().clipFor(project, clipId), at = found ? lookAt(found.clip) : -1;
        if (!found) return nothing();
        if (!ref) return at < 0 ? nothing() : K().removeEffect(project, clipId, at);
        const index = window.VideoStudioInspectorEffects.ensureEntry(project, clipId, 'lut');
        if (typeof index !== 'number') return index;
        const off = T().clipFor(project, clipId).clip.effects[index].on !== true, on = off ? K().setEffectOn(project, clipId, index, true) : true;
        if (on !== true) return on;
        const result = K().setEffectParams(project, clipId, index, { lut: ref }, frame);
        return result === nothing() && (off || at < 0) ? true : result;
    }
    // Only the graded clip, filling the frame, without any effect: the picture the tiles are made from.
    const PLAIN = { x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1, fit: 'cover', crop: null, mask: null, blend: 'normal', anim_in: null, anim_out: null, keyframes: null, transition: null, effects: [] };
    const only = (project, id) => mapClips(project, clip => Object.assign({}, clip, PLAIN, clip.id === id ? null : { opacity: 0 }));
    // The effects of a clip at a frame for the studio, [[id, values], …]. A key would leave a hole in a small picture.
    const stackAt = (clip, frame, project) => Fx().clipState(clip, frame, project).effects.filter(state => state.id !== 'chroma_key').map(state => [state.id, state.values]);
    // As the bar over the picture writes it in the other workspaces: without the file extension.
    const plainName = (s, asset) => (asset ? String(P.assetDisplayName(s, asset) || '').replace(/\.[a-z0-9]{2,5}$/i, '') : ''), shotName = (s, clip) => plainName(s, assetOf(s.project, clip));
    const posterFrame = clip => Math.round(clip.start + clip.duration * POSTER);
    window.VideoStudioColour = { targetOf, filmsOf, isGraded, ungraded, lookOf, withLook, setLook, posterFrame };

    /* ---------------------------------------------------------------- state */
    const states = new WeakMap();
    function stateOf(s) {
        let st = states.get(s);
        if (!st) states.set(s, st = {
            phase: '', hover: null, hoverTimer: 0, pick: false, at: 0.5, back: '', peek: false, slow: false, pace: [], raf: 0, shown: '',
            hosts: new Set(), jobs: new Map(), pump: 0, faceTimer: 0, faceAt: 0, source: null, serial: 0, pictures: new Map(), films: null, seen: new Set(), chaseTimer: 0
        });
        return st;
    }
    const inColour = s => s.workspace === 'colour' && !!s.project;
    const isPlaying = s => !!s.preview && s.preview.isPlaying();
    const target = s => (inColour(s) ? targetOf(s.project, s.selectedClipId, s.frame) : null);
    const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canGrade = (s, found) => !!found && !s.readonly && !found.track.locked;
    // Says why the clip cannot be changed; true when it cannot.
    function refuse(s, found) {
        if (P.refuse(s)) return true;
        if (found && found.track.locked) { P.showReason(s, 'locked'); return true; }
        return !found;
    }
    function repaint(s) { if (s.preview && s.project && !isPlaying(s)) s.preview.seek(s.frame); }
    // Paints the frame that is on screen again, also while the project plays: its clock stays untouched.
    function paintAgain(s) { try { s.preview.capture(NO_PIXELS); } catch (_) { /* the 2D painter reads no empty area; the paint is done */ } }

    /* ---------------------------------------------------------------- what the painter gets */
    const comparing = s => s.compare === 'before' || s.compare === 'split' && !stateOf(s).slow;
    const splitting = (s, st) => s.compare === 'split' && !st.slow && !st.pick && !st.phase && inColour(s) && s.stageMode !== 'source';
    P.previewProject = function (s) {
        const project = s.project, st = states.get(s);
        if (!project || !st) return project;
        if (st.phase === 'grab') return only(project, st.grab);
        const found = target(s);
        if (found && st.pick) return mapClips(project, clip => (clip.id === found.clip.id ? Object.assign({}, clip, { effects: [] }) : clip));
        if (found && (s.compare === 'before' || splitting(s, st))) return ungraded(project, found, s.frame);
        if (!st.hover) return project;
        const id = found ? found.clip.id : st.hover.id, ref = st.hover.ref;
        return mapClips(project, clip => (clip.id === id ? withLook(clip, ref) : clip));
    };
    // The scopes and the picture of the project card never see an ungraded half or a picture taken for the tiles.
    function guard(name, skip) {
        const real = P[name];
        if (!real || real.colour) return;
        P[name] = s => { const st = states.get(s); return st && skip(s, st) ? undefined : real(s); };
        P[name].colour = true;
    }
    function guards() {
        guard('scopesAfterPaint', (s, st) => st.phase === 'grab' || st.phase === 'back' || splitting(s, st));
        guard('paintPoster', (s, st) => st.phase === 'grab' || splitting(s, st) || st.pick || !!st.hover || s.compare === 'before');
    }

    function afterPaint(s) {
        const st = states.get(s);
        if (!st || st.phase || !s.project) return;
        if (splitting(s, st) && target(s)) paintSplit(s, st);
        if (st.pick) keepPick(s, st);
        facesSoon(s, st);
    }
    (P.onPaint = P.onPaint || []).push(afterPaint);

    /* ---------------------------------------------------------------- before and after */
    function paintSplit(s, st) {
        const canvas = s.q('[data-compare]'), from = s.q('[data-preview]'), began = now();
        if (!canvas || !from) return;
        if (canvas.width !== from.width || canvas.height !== from.height) { canvas.width = from.width; canvas.height = from.height; }
        const ctx = canvas.getContext('2d');
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(from, 0, 0);
        st.phase = 'after';
        try { paintAgain(s); } finally { st.phase = ''; }
        if (!isPlaying(s)) return;
        // The first paint of the pair costs as much as the second one.
        st.pace.push((now() - began) * 2);
        if (st.pace.length < SPLIT_SAMPLES) return;
        // The middle one: a single hiccup of the machine does not end the comparison.
        const usual = st.pace.slice().sort((a, b) => a - b)[st.pace.length >> 1];
        st.pace.shift();
        if (usual > SPLIT_BUDGET) { st.slow = true; syncOverlay(s); }
    }
    function setCompare(s, value) {
        const st = stateOf(s);
        if (s.compare === value) return;
        s.compare = value;
        st.pace = [];
        syncOverlay(s);
        repaint(s);
    }
    // "Before" for as long as a key or the button is held.
    function peek(s, on) {
        const st = stateOf(s);
        if (on === st.peek) return;
        st.peek = on;
        if (on) { st.back = s.compare === 'before' ? '' : s.compare || ''; setCompare(s, 'before'); } else setCompare(s, st.back);
    }
    function toggleBefore(s) { const st = stateOf(s); if (s.compare === 'before') setCompare(s, st.back); else { st.back = s.compare || ''; setCompare(s, 'before'); } }
    function toggleSplit(s) { const st = stateOf(s); st.back = ''; setCompare(s, s.compare === 'split' ? '' : 'split'); }

    function overlayOf(s) {
        const canvas = s.q('[data-compare]');
        let el = s.q('[data-split-view]');
        if (el || !canvas) return el;
        const text = (key, fallback) => P.esc(s, P.tr(s, key, fallback)), shape = document.createElement('div');
        shape.className = 'vs-compare vs-split-view';
        shape.dataset.splitView = '';
        shape.hidden = true;
        shape.innerHTML = `<span class="vs-split-tag is-before">${text('before', 'Before')}</span><span class="vs-split-tag is-after">${text('after', 'After')}</span>`
            + `<div class="vs-split-line" data-split-line role="slider" tabindex="0" aria-orientation="horizontal" aria-label="${text('splitLine', 'Border between before and after')}" aria-valuemin="0" aria-valuemax="100"><span class="vs-split-grip"></span></div>`
            + `<p class="vs-split-note" role="status">${text('splitPaused', 'The split picture waits until playback stops: this computer cannot paint both halves in time.')}</p>`
            + `<span class="vs-pick-point" aria-hidden="true"><span></span><b></b></span>`;
        canvas.after(shape);
        el = shape;
        wireOverlay(s, el);
        return el;
    }
    function moveSplit(s, share) {
        const st = stateOf(s), el = s.q('[data-split-view]'), canvas = s.q('[data-compare]');
        st.at = clamp(share, 0, 1);
        [el, canvas].forEach(item => { if (item) item.style.setProperty('--at', (st.at * 100).toFixed(3) + '%'); });
        const line = el && el.querySelector('[data-split-line]'), percent = Math.round(st.at * 100);
        if (line) { line.setAttribute('aria-valuenow', String(percent)); line.setAttribute('aria-valuetext', percent + ' %'); }
        if (el) { el.classList.toggle('is-left', st.at < 0.12); el.classList.toggle('is-right', st.at > 0.88); }
    }
    function syncOverlay(s) {
        const st = stateOf(s), el = overlayOf(s), canvas = s.q('[data-compare]'), here = inColour(s) && s.stageMode !== 'source', split = here && s.compare === 'split' && !st.pick;
        // Without a picture clip there is nothing to compare; a comparison that is still on can be left.
        const press = (action, on) => { const button = s.q(`[data-action="${action}"]`); if (button) { button.setAttribute('aria-pressed', String(on)); button.disabled = here && !on && !target(s); } };
        press('before', s.compare === 'before');
        press('split-view', s.compare === 'split' || s.compare === 'before' && st.back === 'split');
        if (!el || !canvas) return;
        canvas.hidden = !split || st.slow || !target(s);
        el.hidden = !(split || here && (s.compare === 'before' || st.pick));
        el.dataset.show = st.pick ? 'pick' : split ? (st.slow ? 'slow' : 'split') : 'before';
        moveSplit(s, st.at);
    }
    function wireOverlay(s, el) {
        const line = el.querySelector('[data-split-line]'), signal = s.abort.signal;
        let drag = null;
        line.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            event.preventDefault();
            line.focus({ preventScroll: true });
            drag = { id: event.pointerId, x: event.clientX, at: stateOf(s).at };
            line.classList.add('is-dragging');
            try { line.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
        }, { signal });
        line.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.id) return;
            const width = el.getBoundingClientRect().width || 1;
            moveSplit(s, drag.at + (event.clientX - drag.x) / width * (event.shiftKey ? 0.2 : 1));
            if (event.shiftKey !== drag.fine) { drag = { id: drag.id, x: event.clientX, at: stateOf(s).at, fine: event.shiftKey }; }
        }, { signal });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => line.addEventListener(name, () => { drag = null; line.classList.remove('is-dragging'); }, { signal }));
        line.addEventListener('dblclick', () => moveSplit(s, 0.5), { signal });
        // After the listener of the window, which gives the focus to the app for every click on the stage.
        s.host.addEventListener('click', event => { if (line.contains(event.target)) line.focus({ preventScroll: true }); }, { signal });
        el.addEventListener('pointermove', event => { if (stateOf(s).pick) showPick(s, el, event); }, { signal });
        el.addEventListener('pointerleave', () => el.classList.remove('has-point'), { signal });
        el.addEventListener('click', event => {
            const st = stateOf(s), done = st.pick;
            if (!done) return;
            const colour = colourAt(s, el, event);
            setPick(s, null);
            if (colour) done(colour);
        }, { signal });
    }

    /* ---- a colour from the picture (the key colour) */
    // While picking, the picture is shown without the effects of the clip; what is on screen is what is taken.
    function setPick(s, done) {
        const st = stateOf(s);
        if (!!done === !!st.pick) return;
        st.pick = done || false;
        st.pixels = null;
        const mat = s.q('.vs-preview-mat');
        if (mat) mat.classList.toggle('is-picking', !!done);
        syncOverlay(s);
        repaint(s);
    }
    function keepPick(s, st) {
        const from = s.q('[data-preview]');
        if (!from) return;
        const canvas = st.pixels && st.pixels.canvas || document.createElement('canvas'), ctx = st.pixels || canvas.getContext('2d', { willReadFrequently: true });
        if (canvas.width !== from.width || canvas.height !== from.height) { canvas.width = from.width; canvas.height = from.height; }
        ctx.drawImage(from, 0, 0);
        st.pixels = ctx;
    }
    // The mean of 3 x 3 pixels under the pointer as #rrggbb, or ''.
    function colourAt(s, el, event) {
        const ctx = stateOf(s).pixels, rect = el.getBoundingClientRect();
        if (!ctx || !rect.width) return '';
        const w = ctx.canvas.width, h = ctx.canvas.height, x = Math.floor((event.clientX - rect.left) / rect.width * w), y = Math.floor((event.clientY - rect.top) / rect.height * h);
        if (x < 0 || y < 0 || x >= w || y >= h) return '';
        const data = ctx.getImageData(clamp(x - 1, 0, w - 3), clamp(y - 1, 0, h - 3), 3, 3).data, sum = [0, 0, 0];
        for (let at = 0; at < data.length; at += 4) for (let c = 0; c < 3; c++) sum[c] += data[at + c] / 9;
        return '#' + sum.map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
    }
    function showPick(s, el, event) {
        const point = el.querySelector('.vs-pick-point'), rect = el.getBoundingClientRect(), colour = colourAt(s, el, event);
        el.classList.toggle('has-point', !!colour);
        if (!colour) return;
        point.style.left = event.clientX - rect.left + 'px';
        point.style.top = event.clientY - rect.top + 'px';
        point.classList.toggle('is-flipped', event.clientX - rect.left > rect.width - 110);
        point.firstElementChild.style.background = colour;
        point.lastElementChild.textContent = colour;
    }

    /* ---------------------------------------------------------------- pictures for the tiles */
    const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    const visible = el => el.isConnected && el.getClientRects().length > 0;
    // The clip a set of tiles belongs to: the graded one, in the inspector the selected one.
    function tileClip(s, host) {
        if (!host.closest('[data-inspector]')) return target(s);
        const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null;
        return found && isPicture(s.project, Object.assign({}, found.track, { hidden: false }), Object.assign({}, found.clip, { disabled: false })) ? found : null;
    }
    function coverInto(ctx, img, w, h) {
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, scale = Math.max(w / iw, h / ih);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (w - iw * scale) / 2, (h - ih * scale) / 2, iw * scale, ih * scale);
    }
    // A picture file at the size of a face: the canvas, or null while it loads (again runs when it is there) or failed.
    function picture(s, url, again) {
        const st = stateOf(s);
        let entry = url ? st.pictures.get(url) : null;
        if (!url) return null;
        if (!entry) {
            if (st.pictures.size > 240) st.pictures.delete(st.pictures.keys().next().value);
            st.pictures.set(url, entry = { canvas: null, waiting: new Set(), state: 'loading' });
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => {
                if (s.disposed) return;
                entry.canvas = makeCanvas(FACE_W, FACE_H);
                coverInto(entry.canvas.getContext('2d'), img, FACE_W, FACE_H);
                entry.state = 'ready';
                const list = Array.from(entry.waiting);
                entry.waiting.clear();
                list.forEach(fn => fn());
            };
            img.onerror = () => { entry.state = 'failed'; entry.waiting.clear(); st.pictures.delete(url); };
            img.src = url;
        }
        if (!entry.canvas && again) entry.waiting.add(again);
        return entry.canvas;
    }
    // The stored picture of a clip nearest to a frame. exact: it is the picture of that moment and not just the poster.
    function storedURL(s, clip, frame) {
        const asset = assetOf(s.project, clip), list = asset && s.media ? s.media.thumbs(asset) : [], at = Math.max(0, Fx().sourceAt(clip, frame) / (P.rateOf ? P.rateOf(s) : 30)), thumb = Media().pickThumb(list, at);
        return { url: thumb ? thumb.url : P.posterURL(s, asset), exact: !!thumb };
    }
    const showsClip = (s, found) => !!found && !!s.preview && s.stageMode !== 'source' && inside(found.clip, s.frame) && !found.track.hidden && !found.clip.disabled && (s.workspace === 'colour' || s.workspace === 'edit');
    // Takes the clip under the playhead from the preview: one paint without anything else, and one to put the picture back.
    function grab(s, st, clip) {
        const from = s.q('[data-preview]');
        st.scratch = st.scratch || makeCanvas(FACE_W, FACE_H).getContext('2d', { willReadFrequently: true });
        st.phase = 'grab';
        st.grab = clip.id;
        try { paintAgain(s); coverInto(st.scratch, from, FACE_W, FACE_H); } finally { st.phase = ''; }
        // The same picture as before: only the paint has to go back, the scopes have read it already.
        if (splitting(s, st)) { paintAgain(s); return; }
        st.phase = 'back';
        try { paintAgain(s); } finally { st.phase = ''; }
    }
    function takeSource(s, st, found) {
        const data = new Uint32Array(st.scratch.getImageData(0, 0, FACE_W, FACE_H).data.buffer), old = st.source;
        if (old && old.id === found.clip.id && old.data && old.data.every((value, at) => value === data[at])) { old.frame = s.frame; return old; }
        const canvas = makeCanvas(FACE_W, FACE_H);
        canvas.getContext('2d').drawImage(st.scratch.canvas, 0, 0);
        return (st.source = { id: found.clip.id, frame: s.frame, canvas, data, serial: ++st.serial });
    }
    function facesSoon(s, st) {
        if (!st.hosts.size || s.disposed) return;
        // The grade changed and the picture did not: the tiles follow at once.
        if (st.source && st.source.frame === s.frame && !isPlaying(s)) queueFaces(s, st);
        if (isPlaying(s)) {
            if (st.faceTimer || s.compare === 'split' || now() - st.faceAt < FACE_PLAY) return;
            st.faceTimer = setTimeout(() => takeFaces(s, st), 0);
            return;
        }
        clearTimeout(st.faceTimer);
        st.faceTimer = setTimeout(() => takeFaces(s, st), FACE_WAIT);
    }
    function takeFaces(s, st) {
        clearTimeout(st.faceTimer);
        st.faceTimer = 0;
        st.faceAt = now();
        if (s.disposed || !s.project || st.phase || st.pick) return;
        st.hosts.forEach(host => { if (!host.isConnected) st.hosts.delete(host); });
        const host = Array.from(st.hosts).find(visible), found = host ? tileClip(s, host) : null;
        if (!host || !found) return;
        if (s.held && s.fieldGesture) { facesSoon(s, st); return; }
        // While its video still loads the preview is black: the tiles then show the stored picture of the clip.
        if (showsClip(s, found) && (!s.preview.hasPicture || s.preview.hasPicture(found.clip.id))) { grab(s, st, found.clip); takeSource(s, st, found); }
        queueFaces(s, st);
    }
    // The picture of a clip and where it was taken; null while it is on its way.
    function sourceFor(s, st, found) {
        if (st.source && st.source.id === found.clip.id && (st.source.frame === s.frame || isPlaying(s) || s.fieldGesture)) return { canvas: st.source.canvas, key: 'live' + st.source.serial, frame: st.source.frame };
        if (showsClip(s, found) && st.source && st.source.id === found.clip.id) return null; // a new one is on its way
        const frame = clamp(s.frame, found.clip.start, found.clip.start + found.clip.duration - 1), stored = storedURL(s, found.clip, frame), canvas = picture(s, stored.url, () => queueFaces(s, st));
        return canvas ? { canvas, key: stored.url, frame } : null;
    }
    function queueFaces(s, st) {
        st.hosts.forEach(host => {
            if (!visible(host)) return;
            const found = tileClip(s, host), source = found ? sourceFor(s, st, found) : null;
            if (!found) sampleFaces(s, st, host);
            if (!source) return;
            const tiles = Array.from(host.querySelectorAll('[data-look]')), first = tiles[0] && tiles[0].querySelector('canvas'), width = first ? first.clientWidth : 0;
            if (!width) return;
            const w = Math.min(FACE_W, Math.round(width * (window.devicePixelRatio || 1))), h = Math.round(w * 9 / 16), frame = Math.round(source.frame);
            const chosen = lookOf(found.clip);
            // The chosen look first: it has to agree with the picture.
            tiles.sort((a, b) => (b.dataset.look === chosen) - (a.dataset.look === chosen)).forEach(tile => {
                // Every other look at full strength, so that it can be told from its neighbours.
                const effects = stackAt(withLook(found.clip, tile.dataset.look), frame, s.project), first = tile.dataset.look === chosen ? null : effects.find(([id]) => id === 'lut');
                if (first) first[1] = Object.assign({}, first[1], { intensity: 1 });
                const key = `${source.key}|${w}|${JSON.stringify(effects)}`;
                queueFace(s, st, tile, tile.querySelector('canvas'), source.canvas, effects, key, w, h);
            });
        });
    }
    // Without a clip a tile keeps its last picture; one that never had any shows its look on the sample of the library.
    function sampleFaces(s, st, host) {
        const empty = Array.from(host.querySelectorAll('[data-look]')).filter(tile => !tile.querySelector('canvas').classList.contains('is-painted')), url = empty.length && P.samplePicture ? P.samplePicture(0) : '', from = url ? picture(s, url, () => queueFaces(s, st)) : null;
        if (!from) return;
        const w = Math.min(FACE_W, Math.round(empty[0].clientWidth * (window.devicePixelRatio || 1))), h = Math.round(w * 9 / 16);
        if (w) empty.forEach(tile => queueFace(s, st, tile, tile.querySelector('canvas'), from, tile.dataset.look ? [['lut', { lut: tile.dataset.look, intensity: 1 }]] : [], 'sample' + w + tile.dataset.look, w, h));
    }
    // One face: painted in its turn, and again only when something changed.
    function queueFace(s, st, owner, canvas, from, effects, key, w, h) {
        if (!canvas || canvas._key === key) { st.jobs.delete(owner); return; }
        st.jobs.set(owner, () => {
            const painted = effects.length ? P.studioPicture(s, from, effects, () => { queueFaces(s, st); queueFilms(s, st); }) : from;
            // Without WebGL the plain picture is still a picture of the shot; while a table loads the tile waits.
            const out = painted || (window.WebGL2RenderingContext && !st.flat ? null : from);
            if (!out) return;
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(out, 0, 0, w, h);
            canvas._key = key;
            canvas.classList.add('is-painted');
        });
        if (!st.pump) st.pump = requestAnimationFrame(() => pump(s, st));
    }
    function pump(s, st) {
        st.pump = 0;
        const until = now() + (isPlaying(s) ? 2 : s.fieldGesture ? 5 : 8);
        for (const [owner, run] of Array.from(st.jobs)) {
            st.jobs.delete(owner);
            if (owner.isConnected && !s.disposed) run();
            if (now() > until) break;
        }
        if (st.jobs.size && !s.disposed) st.pump = requestAnimationFrame(() => pump(s, st));
    }

    /* ---------------------------------------------------------------- look tiles */
    function lookItems(s, found) {
        const luts = ((s.project && s.project.assets) || []).filter(asset => asset.kind === 'lut');
        const built = Fx().looks().map(look => ({ ref: 'builtin:' + look.id, name: P.tr(s, look.label_key, look.id) }));
        const entry = found && (found.clip.effects || [])[lookAt(found.clip)], ref = String((entry && entry.params && entry.params.lut) || '');
        const known = !ref || built.some(item => item.ref === ref) || luts.some(asset => asset.id === ref);
        return { built, own: luts.map(asset => ({ ref: asset.id, name: plainName(s, asset) })), missing: known ? '' : ref };
    }
    const tileMarkup = (s, item) => `<button type="button" class="vs-look-tile" data-look="${P.esc(s, item.ref)}" aria-pressed="false" tabindex="-1"><canvas aria-hidden="true"></canvas><span>${P.esc(s, item.name).replace(/_/g, '_<wbr>')}</span></button>`;
    // Builds the tiles once per list of looks and keeps their state and pictures in step with the clip.
    P.paintLookTiles = function (s, host) {
        const st = stateOf(s), found = tileClip(s, host), inspector = !!host.closest('[data-inspector]'), items = lookItems(s, found), text = (key, fallback) => P.esc(s, P.tr(s, key, fallback));
        const signature = JSON.stringify([items, P.uiLocale()]);
        if (host._looks !== signature) {
            const focused = host.contains(document.activeElement) ? document.activeElement.dataset.look : null;
            const grid = (list, label) => `<div class="vs-look-grid" role="group" aria-label="${label}">${list.map(item => tileMarkup(s, item)).join('')}</div>`;
            host._looks = signature;
            host.classList.add('vs-look-tiles');
            host.innerHTML = grid([{ ref: '', name: P.tr(s, 'lookNone', 'No look') }].concat(items.built), text('lutLooks', 'Built-in looks'))
                + (items.own.length ? `<h3 class="vs-group-title">${text('lookOwn', 'Own LUTs')}</h3>${grid(items.own, text('lookOwn', 'Own LUTs'))}` : '')
                + (inspector ? `<button type="button" class="vs-button is-dense vs-look-load" data-look-load>${P.icon('import', 16)}<span>${text('lookLoad', 'Load LUT')}</span></button>` : '');
            const again = focused != null && host.querySelector(`[data-look="${CSS.escape(focused)}"]`);
            if (again) again.focus({ preventScroll: true });
        }
        const chosen = found ? lookOf(found.clip) : null, quiet = !canGrade(s, found), tiles = Array.from(host.querySelectorAll('[data-look]'));
        host.classList.toggle('is-quiet', quiet);
        host.classList.toggle('is-off', !found);
        tiles.forEach(tile => {
            const on = tile.dataset.look === chosen && !(chosen === '' && items.missing);
            if (tile.getAttribute('aria-pressed') !== String(on)) tile.setAttribute('aria-pressed', String(on));
            tile.disabled = !found;
            if (quiet) tile.setAttribute('aria-disabled', 'true'); else tile.removeAttribute('aria-disabled');
        });
        const load = host.querySelector('[data-look-load]');
        if (load) load.disabled = !!s.readonly;
        const stop = tiles.find(tile => tile === document.activeElement) || tiles.find(tile => tile.getAttribute('aria-pressed') === 'true') || tiles[0];
        tiles.forEach(tile => { tile.tabIndex = tile === stop ? 0 : -1; });
        if (!st.hosts.has(host)) { st.hosts.add(host); if (!isPlaying(s)) { clearTimeout(st.faceTimer); st.faceTimer = setTimeout(() => takeFaces(s, st), 30); } }
        queueFaces(s, st);
    };
    // One look on the stored picture of a clip nearest to the playhead, for lists outside of this file.
    P.lookFace = function (s, canvas, look, clip) {
        const st = stateOf(s), frame = clamp(s.frame, clip.start, clip.start + clip.duration - 1), url = storedURL(s, clip, frame).url, from = picture(s, url, () => P.lookFace(s, canvas, look, clip));
        if (from) queueFace(s, st, canvas, canvas, from, look ? [['lut', { lut: look, intensity: 1 }]] : [], `${url}|${canvas.width}|${look}`, canvas.width, canvas.height);
        return !!from;
    };
    function chooseLook(s, tile) {
        const host = tile.closest('[data-look-tiles]'), found = tileClip(s, host), ref = tile.dataset.look;
        if (refuse(s, found)) return;
        showLook(s, null);
        const entry = (found.clip.effects || [])[lookAt(found.clip)];
        if (ref ? lookOf(found.clip) === ref : !entry) return;
        claim(s, found);
        P.applyEdit(s, 'look', project => setLook(project, found.clip.id, ref, s.frame));
    }
    // The look under the pointer or with the keyboard focus is shown in the viewer; nothing is written.
    function showLook(s, tile) {
        const st = stateOf(s), found = tile ? tileClip(s, tile.closest('[data-look-tiles]')) : null;
        clearTimeout(st.hoverTimer);
        const set = next => { if (JSON.stringify(next) === JSON.stringify(st.hover)) return; st.hover = next; repaint(s); };
        if (!found) { if (tile === null || !st.hover) set(null); else st.hoverTimer = setTimeout(() => set(null), 60); return; }
        const next = { id: found.clip.id, ref: tile.dataset.look };
        // Crossing the panel on the way to somewhere else shows nothing.
        if (st.hover) set(next); else st.hoverTimer = setTimeout(() => { if (tile.isConnected && !s.disposed) set(next); }, 70);
    }
    // Makes the clip on display the selected one: the edits of the panels, keyframe buttons and undo all mean the selection.
    function claim(s, found) {
        const one = found || target(s);
        if (one && s.selectedClipId !== one.clip.id) P.setSelection(s, P.linkedIds(s, [one.clip.id], false), one.clip.id);
        return one;
    }
    // key: the LUT effect that takes the file, 'lut' for the first one (added when the clip has none).
    function loadLUT(s, clipId, key) {
        if (P.refuse(s)) return;
        let input = s.q('[data-look-file]');
        if (!input) {
            input = Object.assign(document.createElement('input'), { type: 'file', accept: '.cube', hidden: true });
            Object.assign(input.dataset, { lookFile: '', vdPicker: 'video-studio', vdPickerPath: 'Documents' });
            input.addEventListener('change', async () => {
                const file = input.files && input.files[0], id = input._clip, found = file && id && s.project ? T().clipFor(s.project, id) : null;
                input.value = '';
                if (!file) return;
                if (!/\.cube$/i.test(file.name)) { P.showNotice(s, 'lutUploadType', 'Choose a .cube file.', true); return; }
                const taken = found && !found.track.locked ? await P.uploadLUT(s, id, input._key, file) : (await P.uploadFile(s, file), false);
                if (s.disposed || !s.project) return;
                refresh(s);
                if (!taken) return;
                P.showNotice(s, 'lookLoaded', 'The LUT is loaded and lies on this clip.');
                s.app.querySelectorAll('[data-look-tiles] [aria-pressed="true"]').forEach(tile => { if (visible(tile)) tile.scrollIntoView({ block: 'nearest' }); });
            }, { signal: s.abort.signal });
            s.app.append(input);
        }
        input._clip = clipId;
        input._key = key || 'lut';
        input.click();
    }

    /* ---- the panel on the left */
    P.regions = P.regions || {};
    P.regions.looks = {
        ws: 'colour',
        markup: (s, label) => `<div class="vs-panel-head"><h2>${label('looks', 'Looks')}</h2><button type="button" class="vs-button is-dense" data-look-load title="${label('lookLoadHint', 'Load your own look from a .cube file')}">${P.icon('import', 16)}<span>${label('lookLoad', 'Load LUT')}</span></button></div>`
            + `<div class="vs-look-amount" data-look-amount data-fx-entry="lut"></div><div class="vs-panel-scroll"><div data-look-tiles></div></div>`,
        mount(s) {
            guards();
            stateOf(s);
            const host = s.q('[data-looks]');
            if (P.gradeRows) P.gradeRows.wire(s, host);
            wireLooks(s);
            wireBefore(s);
        },
        render(s) {
            const host = s.q('[data-looks]'), found = target(s), load = host.querySelector('.vs-panel-head [data-look-load]');
            load.disabled = !!s.readonly;
            syncAmount(s, host.querySelector('[data-look-amount]'), found);
            P.paintLookTiles(s, host.querySelector('[data-look-tiles]'));
        }
    };
    // The strength of the chosen look, or what to do here.
    function syncAmount(s, host, found) {
        const at = found ? lookAt(found.clip) : -1, entry = at >= 0 ? found.clip.effects[at] : null, ref = String((entry && entry.params && entry.params.lut) || ''), missing = found && lookItems(s, found).missing;
        if (entry && ref && !missing && P.gradeRows) { P.gradeRows.sync(s, host, found, [{ at, key: 'lut', param: 'intensity' }]); return; }
        const text = !found ? P.tr(s, 'colourNoClip', 'No picture clip at the playhead.') : missing ? P.tr(s, 'lookMissing', 'The LUT file of this clip is missing in the project. Choose another look or load the file again.') : P.tr(s, 'lookHint', 'Choose a look. Set its strength here afterwards.');
        if (host._text === text) return;
        host._text = text;
        host._rows = '';
        host.replaceChildren(Object.assign(document.createElement('p'), { textContent: text }));
    }
    function wireLooks(s) {
        const signal = s.abort.signal, tileOf = event => (event.target.closest ? event.target.closest('[data-look]') : null);
        // A tooltip only for a name that does not fit.
        s.app.addEventListener('pointerover', event => { const tile = tileOf(event), name = tile && tile.querySelector('span'); if (name) tile.title = name.scrollWidth > name.clientWidth + 1 ? name.textContent : ''; }, { signal, capture: true });
        s.app.addEventListener('pointerover', event => { if (event.pointerType === 'touch') return; const tile = tileOf(event); if (tile && !tile.disabled) showLook(s, tile); else if (stateOf(s).hover || stateOf(s).hoverTimer) showLook(s, undefined); }, { signal });
        s.app.addEventListener('pointerleave', () => showLook(s, null), { signal });
        s.app.addEventListener('focusin', event => { const tile = tileOf(event); if (tile && tile.matches(':focus-visible')) showLook(s, tile); }, { signal });
        s.app.addEventListener('focusout', event => { if (tileOf(event) && !(event.relatedTarget && event.relatedTarget.closest && event.relatedTarget.closest('[data-look]'))) showLook(s, null); }, { signal });
    }

    /* ---------------------------------------------------------------- the clip strip */
    P.regions.filmstrip = {
        ws: 'colour',
        markup: (s, label) => `<div class="vs-filmstrip vs-films" data-films data-region="filmstrip" data-ws="colour" role="listbox" aria-orientation="horizontal" aria-label="${label('films', 'Clips in the film')}"></div>`,
        mount: wireFilms,
        render: syncFilms
    };
    function syncFilms(s) {
        const st = stateOf(s), host = s.q('[data-films]'), found = target(s), list = filmsOf(s.project, found ? found.clip.id : ''), main = (s.project.tracks.find(track => track.kind === 'video') || {}).id;
        const films = list.map(({ clip, track }) => ({ id: clip.id, name: shotName(s, clip), badge: track.id === main ? '' : trackBadge(s.project, track), track: track.name }));
        const signature = JSON.stringify([films, P.uiLocale()]);
        host.hidden = !films.length;
        if (host._films !== signature) {
            const e = value => P.esc(s, value), focused = host.contains(document.activeElement) ? document.activeElement.dataset.film : null, left = host.scrollLeft;
            host._films = signature;
            host.style.setProperty('--n', String(Math.max(1, films.length)));
            host.innerHTML = films.map((film, index) => `<button type="button" role="option" class="vs-film" data-film="${e(film.id)}" tabindex="-1" aria-selected="false" title="${e(film.name)}"><span class="vs-film-pic"><canvas aria-hidden="true"></canvas><b>${index + 1}</b>${film.badge ? `<em title="${e(film.track)}">${e(film.badge)}</em>` : ''}<span class="vs-film-dot"></span><span class="vs-film-needle" hidden></span></span><span class="vs-film-name">${e(film.name)}</span></button>`).join('');
            host.scrollLeft = left;
            st.seen.clear();
            if (st.watch) { st.watch.disconnect(); host.querySelectorAll('[data-film]').forEach(tile => st.watch.observe(tile)); }
            const again = focused && host.querySelector(`[data-film="${CSS.escape(focused)}"]`);
            if (again) again.focus({ preventScroll: true });
        }
        const current = found ? found.clip.id : '';
        host.querySelectorAll('[data-film]').forEach((tile, index) => {
            const { clip } = list[index], graded = isGraded(clip), on = clip.id === current, name = films[index].name;
            tile.classList.toggle('is-graded', graded);
            tile.setAttribute('aria-selected', String(on));
            tile.setAttribute('aria-label', P.tr(s, graded ? 'filmLabelGraded' : 'filmLabel', graded ? 'Clip {{n}}: {{name}}, with color correction' : 'Clip {{n}}: {{name}}').split('{{n}}').join(String(index + 1)).split('{{name}}').join(name));
            tile.tabIndex = on || !current && index === 0 ? 0 : -1;
        });
        if (st.filmAt !== current) { const first = st.filmAt === undefined; st.filmAt = current; if (current) reveal(s, host, host.querySelector('[aria-selected="true"]'), first); }
        needle(s, found);
        queueFilms(s, st);
    }
    // V2, V3 … for a clip that lies above the first film track; the name of an overlay track stays a tooltip.
    function trackBadge(project, track) { const same = project.tracks.filter(item => item.kind === track.kind); return (track.kind === 'video' ? 'V' : 'T') + (same.indexOf(track) + 1); }
    function reveal(s, host, tile, atOnce) {
        if (!tile || !host.clientWidth) return;
        const left = tile.getBoundingClientRect().left - host.getBoundingClientRect().left + host.scrollLeft, right = left + tile.offsetWidth, room = tile.offsetWidth * 0.6;
        let to = host.scrollLeft;
        if (left - room < host.scrollLeft) to = left - room; else if (right + room > host.scrollLeft + host.clientWidth) to = right + room - host.clientWidth;
        if (Math.abs(to - host.scrollLeft) > 1) host.scrollTo({ left: to, behavior: atOnce || calm() ? 'auto' : 'smooth' });
    }
    function needle(s, found) {
        const host = s.q('[data-films]'), st = stateOf(s);
        if (!host) return;
        const id = found ? found.clip.id : '', old = st.needle;
        if (old && (old.id !== id || !old.el.isConnected)) { old.el.hidden = true; st.needle = null; }
        if (!found) return;
        if (!st.needle) { const el = host.querySelector(`[data-film="${CSS.escape(id)}"] .vs-film-needle`); if (!el) return; el.hidden = false; st.needle = { id, el }; }
        st.needle.el.style.left = ((s.frame - found.clip.start) / found.clip.duration * 100).toFixed(2) + '%';
    }
    // The pictures of the strip: the shot at 42 % of the clip with its effects. Only tiles near the visible part.
    function queueFilms(s, st) {
        const host = s.q('[data-films]');
        if (!host || !visible(host)) return;
        let waiting = false;
        const width = (host.querySelector('.vs-film-pic') || {}).clientWidth || 0;
        if (!width) return;
        const w = Math.min(FACE_W, Math.round(width * (window.devicePixelRatio || 1))), h = Math.round(w * 9 / 16);
        host.querySelectorAll('[data-film]').forEach(tile => {
            if (st.watch && !st.seen.has(tile)) return;
            const found = T().clipFor(s.project, tile.dataset.film);
            if (!found) return;
            const frame = posterFrame(found.clip), stored = storedURL(s, found.clip, frame), source = picture(s, stored.url, () => queueFilms(s, st));
            if (!stored.exact) waiting = true;
            if (!source) return;
            const effects = stackAt(found.clip, frame, s.project);
            queueFace(s, st, tile, tile.querySelector('canvas'), source, effects, `${stored.url}|${w}|${JSON.stringify(effects)}`, w, h);
        });
        // The pictures of a film are decoded one after the other in the background; nobody tells when the next one is there.
        clearTimeout(st.chaseTimer);
        st.chase = waiting ? (st.chase || 0) + 1 : 0;
        if (waiting && st.chase < 120) st.chaseTimer = setTimeout(() => { if (!s.disposed && inColour(s)) queueFilms(s, st); }, 500);
    }
    function goTo(s, id, frame) {
        const found = T().clipFor(s.project, id);
        if (!found) return;
        claim(s, found);
        P.seekTo(s, clamp(Math.round(frame), found.clip.start, found.clip.start + found.clip.duration - 1));
        frameSoon(s);
    }
    function wireFilms(s) {
        const st = stateOf(s), host = s.q('[data-films]'), signal = s.abort.signal;
        let drag = null, raf = 0;
        if (window.IntersectionObserver) {
            st.watch = new IntersectionObserver(entries => { entries.forEach(entry => { if (entry.isIntersecting) st.seen.add(entry.target); else st.seen.delete(entry.target); }); if (inColour(s)) queueFilms(s, st); }, { root: host, rootMargin: '0px 240px' });
            signal.addEventListener('abort', () => st.watch.disconnect(), { once: true });
        }
        const tileOf = event => (event.target.closest ? event.target.closest('[data-film]') : null);
        host.addEventListener('pointerdown', event => {
            const tile = tileOf(event);
            if (!tile || event.button !== 0 || event.pointerType === 'touch') return;
            drag = { id: event.pointerId, tile, x: event.clientX, on: false };
        }, { signal });
        // A sideways drag on a tile runs through its clip.
        host.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.id) return;
            if (!drag.on) {
                if (Math.abs(event.clientX - drag.x) < 4) return;
                drag.on = true;
                if (P.tips) P.tips.hide(s);
                try { host.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
            }
            const { tile } = drag, x = event.clientX;
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => {
                const found = tile.isConnected && T().clipFor(s.project, tile.dataset.film), rect = tile.getBoundingClientRect();
                if (found) goTo(s, found.clip.id, found.clip.start + clamp((x - rect.left) / rect.width, 0, 1) * found.clip.duration);
            });
        }, { signal });
        const end = () => { if (drag && drag.on) { st.dragged = true; setTimeout(() => { st.dragged = false; }, 0); } drag = null; };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => host.addEventListener(name, end, { signal }));
        host.addEventListener('click', event => {
            const tile = tileOf(event), found = tile && T().clipFor(s.project, tile.dataset.film);
            if (!found || st.dragged) return;
            // The shot on screen keeps its frame.
            if (!inside(found.clip, s.frame) || (target(s) || {}).clip !== found.clip) goTo(s, found.clip.id, inside(found.clip, s.frame) ? s.frame : posterFrame(found.clip));
            if (event.detail) s.app.focus({ preventScroll: true });
        }, { signal });
        host.addEventListener('wheel', event => {
            if (event.ctrlKey || event.metaKey || host.scrollWidth <= host.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
            event.preventDefault();
            host.scrollLeft += event.deltaMode === 1 ? event.deltaY * 32 : event.deltaY;
        }, { signal, passive: false });
    }

    /* ---------------------------------------------------------------- the name over the picture */
    function syncLead(s) {
        const el = s.q('[data-monitor-lead]'), found = target(s);
        if (!el || s.workspace !== 'colour') return;
        const index = found ? filmsOf(s.project, found.clip.id).findIndex(item => item.clip.id === found.clip.id) + 1 : 0, key = found ? [index, found.clip.id, found.clip.asset_id, found.track.name].join('|') : '';
        if (el._lead === key && el.dataset.lead) return;
        el._lead = key;
        el.dataset.lead = 'colour';
        const part = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
        el.replaceChildren(...(found ? [part('b', String(index)), part('span', shotName(s, found.clip)), part('small', found.track.name)] : []));
    }

    /* ---------------------------------------------------------------- keeping up */
    const PARTS = ['looks', 'filmstrip', 'scopePanel', 'deck'];
    function refresh(s) {
        if (!inColour(s) || s.disposed) return;
        PARTS.forEach(name => { const region = P.regions[name]; if (region && region.render) P.whenFree(s, name, () => { if (inColour(s)) region.render(s); }); });
        syncLead(s);
        syncOverlay(s);
    }
    function follow(s) {
        const found = target(s);
        if (found && !isPlaying(s) && !s.fieldGesture && !s.timelineDragging) claim(s, found);
        return found;
    }
    function frameSoon(s) {
        const st = stateOf(s);
        if (st.raf) return;
        st.raf = requestAnimationFrame(() => {
            st.raf = 0;
            if (s.disposed || !inColour(s)) return;
            const found = follow(s), id = found ? found.clip.id : '';
            if (st.shown !== id) {
                st.shown = id;
                st.hover = null;
                refresh(s);
                if (comparing(s)) repaint(s);
                return;
            }
            needle(s, found);
            if (P.gradeFrame) P.gradeFrame(s, found);
        });
    }
    (P.onFrame = P.onFrame || []).push(s => { const st = states.get(s); if (st && !st.phase && inColour(s)) frameSoon(s); });
    (P.onPlay = P.onPlay || []).push((s, playing) => {
        const st = states.get(s);
        if (!st || !inColour(s)) return;
        st.pace = [];
        if (!playing && st.slow) { st.slow = false; syncOverlay(s); }
        frameSoon(s);
    });
    (P.onWorkspace = P.onWorkspace || []).push((s, next) => {
        const st = stateOf(s);
        clearTimeout(st.hoverTimer);
        Object.assign(st, { hover: null, peek: false, back: '', slow: false, shown: '', filmAt: undefined });
        setPick(s, null);
        guards();
        if (next !== 'colour') { st.jobs.clear(); const lead = s.q('[data-monitor-lead]'); if (lead && lead.dataset.lead === 'colour') { lead.replaceChildren(); delete lead.dataset.lead; } } else if (s.project) { follow(s); st.shown = (target(s) || { clip: {} }).clip.id || ''; syncLead(s); }
        syncOverlay(s);
    });
    (P.onProject = P.onProject || []).push(s => { const st = stateOf(s); st.pictures.clear(); st.jobs.clear(); Object.assign(st, { source: null, hover: null, shown: '', filmAt: undefined, needle: null }); });
    (P.onSelection = P.onSelection || []).push(s => { if (states.get(s) && inColour(s)) frameSoon(s); });
    (P.onLayout = P.onLayout || []).push(s => { const st = states.get(s); if (!st || !inColour(s)) return; queueFaces(s, st); queueFilms(s, st); const host = s.q('[data-films]'); if (host) reveal(s, host, host.querySelector('[aria-selected="true"]'), true); });
    (P.onDispose = P.onDispose || []).push(s => { const st = states.get(s); if (!st) return; [st.faceTimer, st.hoverTimer, st.chaseTimer].forEach(clearTimeout); cancelAnimationFrame(st.pump); cancelAnimationFrame(st.raf); st.jobs.clear(); });

    /* ---------------------------------------------------------------- buttons and keys */
    (P.onClick = P.onClick || []).push((s, event) => {
        const hit = event.target.closest ? event.target.closest('[data-look],[data-look-load],[data-action="before"],[data-action="split-view"]') : null;
        if (!hit || !s.app.contains(hit)) return false;
        if (hit.disabled) return true;
        if (hit.dataset.look != null) {
            // The second click of a double-click means the same look.
            if (event.detail <= 1) chooseLook(s, hit);
            if (event.detail) s.app.focus({ preventScroll: true });
        } else if (hit.dataset.lookLoad != null) { const found = hit.closest('[data-inspector]') ? tileClip(s, hit.closest('[data-look-tiles]')) : claim(s); loadLUT(s, found ? found.clip.id : ''); }
        else if (!inColour(s)) return false;
        else if (hit.dataset.action === 'split-view') toggleSplit(s);
        else if (!stateOf(s).pressed) toggleBefore(s);
        return true;
    });
    // Holding the button shows the ungraded picture until it is released; a click switches it.
    function wireBefore(s) {
        const button = s.q('[data-action="before"]'), signal = s.abort.signal, st = stateOf(s);
        let timer = 0;
        if (!button || button._colour) return;
        button._colour = true;
        button.addEventListener('pointerdown', event => { if (event.button !== 0 || s.compare === 'before') return; st.pressed = false; timer = setTimeout(() => { timer = 0; st.pressed = true; peek(s, true); }, HOLD); try { button.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ } }, { signal });
        const up = () => { clearTimeout(timer); if (st.pressed) { peek(s, false); setTimeout(() => { st.pressed = false; }, 0); } };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => button.addEventListener(name, up, { signal }));
    }
    const isText = el => el.matches('input:not([type="range"],[type="checkbox"],[type="color"]),textarea,select,[contenteditable="true"]');
    (P.onKeyFirst = P.onKeyFirst || []).push((s, event) => {
        const el = event.target, key = event.key, st = states.get(s);
        if (!st || !s.project || !el.closest || event.isComposing || s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal')) return false;
        const done = () => { event.preventDefault(); event.stopPropagation(); return true; }, plain = !event.ctrlKey && !event.metaKey && !event.altKey;
        const tile = el.closest('[data-look]');
        if (tile && plain && (/^Arrow/.test(key) || key === 'Home' || key === 'End')) { stepTiles(tile, key); return done(); }
        if (!inColour(s)) return false;
        if (st.pick && key === 'Escape') { setPick(s, null); if (P.regions.deck) P.regions.deck.render(s); return done(); }
        // On a German keyboard the backslash comes with AltGr, which reports Ctrl and Alt.
        if ((key === '#' || key === '\\') && (plain || event.ctrlKey && event.altKey || event.getModifierState('AltGraph')) && !isText(el)) {
            if (!event.repeat && !st.peek) {
                const over = new AbortController(), code = event.code, stop = up => { if (up.type === 'keyup' && up.code !== code) return; over.abort(); if (!s.disposed) peek(s, false); };
                peek(s, true);
                window.addEventListener('keyup', stop, { signal: over.signal, capture: true });
                window.addEventListener('blur', stop, { signal: over.signal });
                s.abort.signal.addEventListener('abort', () => over.abort(), { signal: over.signal });
            }
            return done();
        }
        const line = el.closest('[data-split-line]');
        if (line && plain) {
            const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[key];
            if (by) { moveSplit(s, st.at + by * (event.shiftKey ? 0.1 : 0.01)); return done(); }
            if (key === 'Home' || key === 'End') { moveSplit(s, key === 'Home' ? 0 : 1); return done(); }
            if (key === 'Delete' || key === 'Backspace') { moveSplit(s, 0.5); return done(); }
        }
        const film = el.closest('[data-film]');
        if (film && plain) {
            const list = Array.from(film.parentElement.querySelectorAll('[data-film]')), at = list.indexOf(film), next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[key];
            if (next != null) {
                const to = list[clamp(next, 0, list.length - 1)], found = T().clipFor(s.project, to.dataset.film);
                if (found && to !== film) { goTo(s, found.clip.id, posterFrame(found.clip)); to.focus({ preventScroll: true }); }
                return done();
            }
            if (key === ' ') { P.togglePlay(s); return done(); }
        }
        return false;
    });
    // Arrow keys move through the tiles as they stand on screen, across both groups.
    function stepTiles(tile, key) {
        const list = Array.from(tile.closest('[data-look-tiles]').querySelectorAll('[data-look]')), at = list.indexOf(tile);
        let next = { ArrowRight: list[at + 1], ArrowLeft: list[at - 1], Home: list[0], End: list[list.length - 1] }[key];
        if (key === 'ArrowUp' || key === 'ArrowDown') {
            const own = tile.getBoundingClientRect(), down = key === 'ArrowDown';
            const others = list.map(item => [item, item.getBoundingClientRect()]).filter(([, rect]) => (down ? rect.top > own.top + 4 : rect.top < own.top - 4));
            const row = others.length ? (down ? Math.min : Math.max)(...others.map(([, rect]) => rect.top)) : 0;
            const best = others.filter(([, rect]) => Math.abs(rect.top - row) < 4).sort((a, b) => Math.abs(a[1].left - own.left) - Math.abs(b[1].left - own.left))[0];
            next = best && best[0];
        }
        if (!next) return;
        list.forEach(item => { item.tabIndex = item === next ? 0 : -1; });
        next.focus();
    }

    P.colour = { state: stateOf, target, claim, follow, refuse, canGrade, refresh, repaint, setPick, picking: s => !!stateOf(s).pick, loadLUT, syncAmount: (s, found) => { const host = s.q('[data-look-amount]'); if (host) syncAmount(s, host, found); } };
})();

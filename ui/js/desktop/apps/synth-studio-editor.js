(function () {
    'use strict';
    const BAR = 1920, PPQ = 480;
    const uid = () => window.SynthStudioModel.newID('note');
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const drums = () => window.SynthStudioPresets.drums;
    const isDrum = t => t && (t.instrument === 'drums-kit' || t.instrument === 'gm-drums' || t.instrument.startsWith('drum-'));
    const isAudioTrack = t => !!t && t.instrument === 'audio';
    const audioLabel = c => 'RB-338 \u00b7 ' + Math.max(1, Math.round(c.length / BAR));

    const isSpeechTrack = t => !!t && t.instrument === 'speech';
    const speechLabel = c => String(c.speech?.text || '').replace(/\s+/g, ' ').trim().slice(0, 40) || c.name;

    // Arrangement zoom in px per beat (the slider of the ruler row); the piano roll scales along with it.
    const ZOOM = { min: 6, max: 96, def: 16 }, ZOOM_KEY = 'aurago:synth-studio:arrange:1';

    // The icon of a track, from its instrument (General MIDI programs by their family).
    const GM_FAMILY = ['piano', 'piano', 'piano', 'guitar', 'bass', 'strings', 'strings', 'brass', 'brass', 'brass', 'lead', 'pad', 'pad', 'strings', 'drums', 'sound'];
    function trackIcon(track) {
        if (isAudioTrack(track)) return 'rb338';
        if (isSpeechTrack(track)) return 'speech';
        if (isDrum(track)) return 'drums';
        const item = window.SynthStudioPresets?.get?.(track.instrument);
        if (item?.category === 'gm') return GM_FAMILY[Math.floor((item.program || 0) / 8)] || 'sound';
        return { bass: 'bass', leads: 'lead', pads: 'pad', keys: 'piano', user: 'wave-saw' }[item?.category] || 'sound';
    }

    // Peak outline of a rendered audio clip, kept per buffer.
    const waves = new WeakMap();
    function wavePath(buffer) {
        let path = waves.get(buffer);
        if (path !== undefined) return path;
        const data = buffer.getChannelData(0), count = Math.min(480, data.length), step = data.length / count;
        const top = [], bottom = [];
        for (let i = 0; i < count; i++) {
            let peak = 0;
            const end = Math.min(data.length, Math.floor((i + 1) * step));
            for (let k = Math.floor(i * step); k < end; k += 4) peak = Math.max(peak, Math.abs(data[k]));
            const h = Math.max(0.4, Math.min(1, peak) * 19);
            top.push(i + ' ' + (20 - h).toFixed(1));
            bottom.push(i + ' ' + (20 + h).toFixed(1));
        }
        path = { d: 'M' + top.join('L') + 'L' + bottom.reverse().join('L') + 'Z', width: count };
        waves.set(buffer, path);
        return path;
    }

    // The notes of a clip as one vector path: crisp at every zoom and pixel ratio, coloured by CSS.
    function clipMiniature(track, clip) {
        if (!clip.notes.length) return '';
        let rows, rowOf;
        if (isDrum(track)) {
            const pitches = [...new Set(clip.notes.map(n => n.pitch))].sort((a, b) => b - a);
            rows = Math.max(5, pitches.length);
            const offset = Math.floor((rows - pitches.length) / 2);
            rowOf = n => offset + pitches.indexOf(n.pitch);
        } else {
            let low = 127, high = 0;
            for (const n of clip.notes) { low = Math.min(low, n.pitch); high = Math.max(high, n.pitch); }
            rows = Math.max(14, high - low + 1);
            const top = high + Math.floor((rows - (high - low + 1)) / 2);
            rowOf = n => top - n.pitch;
        }
        const tall = Math.max(isDrum(track) ? 0.55 : 1, rows * 2.6 / 38), least = clip.length / 500, gap = clip.length / 700;
        let d = '';
        for (const n of clip.notes) {
            const w = Math.max(least, Math.min(n.duration, clip.length - n.start) - gap);
            d += 'M' + n.start + ' ' + rowOf(n).toFixed(2) + 'h' + w.toFixed(1) + 'v' + tall.toFixed(2) + 'h-' + w.toFixed(1) + 'z';
        }
        return '<svg class="ss-clip-notes" viewBox="0 0 ' + clip.length + ' ' + (rows - 1 + tall).toFixed(2) + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '"/></svg>';
    }

    function create(host, options) {
        const life = new AbortController(), signal = life.signal, tr = options.tr;
        const icon = (name, size) => window.SynthStudioIcons?.svg(name, size) || '';
        host.tabIndex = 0;
        // Shared with the piano roll (synth-studio-roll.js).
        const state = { trackId: '', clipId: '', selected: new Set(), tool: 'draw', snap: 120, tick: 0, clipboard: null, scaleFold: false, zoom: ZOOM.def };
        try {
            const saved = Number(JSON.parse(localStorage.getItem(ZOOM_KEY))?.zoom);
            if (saved >= ZOOM.min && saved <= ZOOM.max) state.zoom = saved;
        } catch (_) { /* private mode */ }
        let gesture = null, previousClip = '', trackMenu = null, renaming = null, pending = false;
        const view = { left: 0, width: 0, height: 0, bars: 8, listeners: new Set() };
        let revealed = '';

        host.innerHTML = '<div class="ss-ruler-row" data-ruler-row>' +
            '<div class="ss-ruler-corner"><button type="button" class="ss-key is-small" data-add-track title="' + esc(tr('add_track')) + '" aria-label="' + esc(tr('add_track')) + '">' + icon('plus', 14) + '<span>' + esc(tr('track')) + '</span></button>' +
            '<span class="ss-arrange-count ss-eng" data-arrange-count></span></div>' +
            '<div class="ss-ruler-view"><div class="ss-ruler-grid" data-seek></div></div>' +
            '<div class="ss-arrange-tools" data-ruler-tools></div></div>' +
            '<div class="ss-arrangement" data-arrangement><div class="ss-arrange-inner"></div></div>' +
            '<div class="ss-overview" data-overview hidden></div>' +
            '<section class="ss-note-editor" data-note-editor></section>';
        const arrangement = host.querySelector('[data-arrangement]'), inner = arrangement.firstElementChild, editor = host.querySelector('[data-note-editor]');
        const rulerRow = host.querySelector('[data-ruler-row]'), ruler = host.querySelector('[data-seek]'), count = host.querySelector('[data-arrange-count]');

        const get = () => { const project = options.getProject(); const track = project.tracks.find(t => t.id === state.trackId); return { project, track, clip: track?.clips.find(c => c.id === state.clipId) }; };
        const px = tick => tick / PPQ * state.zoom;
        const ticks = pixels => pixels / state.zoom * PPQ;
        const quantize = value => Math.max(0, Math.round(value / state.snap) * state.snap);
        const emit = () => options.onSelect?.({ trackId: state.trackId, clipId: state.clipId, notes: [...state.selected] });
        function select(tid, cid = '') { state.trackId = tid; state.clipId = cid; state.selected.clear(); emit(); render(); }
        function change(fn, kind) { if (options.readonly()) return false; options.mutate(fn, kind); return true; }
        const viewChanged = () => view.listeners.forEach(fn => fn());
        const readonlyAttr = () => options.readonly() ? ' disabled' : '';

        const roll = window.SynthStudioRoll.create({ state, get, change, emit, render, flush: () => flush(), setZoom: value => setZoom(value), options, tr, esc, icon, host, editor, signal, isDrum, uid, drums });

        // ------------------------------------------------------------------ rendering

        // What had the focus, as a selector that survives the rebuild.
        function focusKey() {
            const el = document.activeElement;
            if (!el || el === host || !(host.contains(el))) return '';
            for (const name of ['data-clip', 'data-note', 'data-select-track', 'data-track-instrument', 'data-open-track-fx', 'data-track-menu', 'data-track-volume', 'data-loop-handle', 'data-key', 'data-tool', 'data-velocity', 'data-scale-fold', 'data-copy-notes', 'data-paste-notes', 'data-delete-notes', 'data-editor-expand', 'data-close-editor', 'data-tools-more', 'data-vel-toggle', 'data-velocity-lane', 'data-add-track']) {
                if (!el.hasAttribute(name)) continue;
                const value = el.getAttribute(name);
                return '[' + name + (value ? '="' + CSS.escape(value) + '"' : '') + ']';
            }
            const action = el.dataset.trackAction;
            return action ? '[data-track-action="' + action + '"][data-id="' + CSS.escape(el.dataset.id) + '"]' : '';
        }

        function render() {
            // A running drag or an open name field keeps its elements; the picture follows when it ends.
            if (gesture || renaming || roll.busy()) { pending = true; return; }
            pending = false;
            const focused = focusKey();
            closeTrackMenu();
            const { project, track, clip } = get();
            // The piano roll carries the track colour of the arrangement so the two views read as one.
            const colorIndex = Math.max(0, project.tracks.findIndex(t => t.id === track?.id)) % 6;
            editor.style.setProperty('--ss-track-color', 'var(--ss-color-' + colorIndex + ')');
            renderArrangement(project);
            renderEditor(project, track, clip);
            if (focused) host.querySelector(focused)?.focus({ preventScroll: true });
            viewChanged();
        }
        const flush = () => { if (pending) render(); };

        function laneBars(project) {
            const end = Math.max(
                BAR * 8,
                project.loop.end + BAR,
                ...project.tracks.flatMap(t => t.clips.map(c => c.start + c.length + BAR))
            );
            const head = inner.querySelector('.ss-track-head')?.offsetWidth || rulerRow.firstElementChild.offsetWidth;
            view.width = Math.max(0, arrangement.clientWidth - head);
            // The grid always reaches the edge of the view.
            return Math.max(Math.ceil(end / BAR), Math.ceil(view.width / px(BAR)));
        }

        function renderRuler(project) {
            const bars = view.bars, width = px(bars * BAR), every = px(BAR) >= 30 ? 1 : px(BAR) >= 15 ? 4 : 8;
            let numbers = '';
            for (let i = 0; i < bars; i += every) numbers += '<span class="ss-ruler-bar" style="left:' + px(i * BAR) + 'px;width:' + px(every * BAR) + 'px">' + (i + 1) + '</span>';
            const loop = project.loop;
            ruler.style.width = width + 'px';
            ruler.style.setProperty('--ss-beat', state.zoom + 'px');
            ruler.innerHTML = numbers +
                '<div class="ss-loop-brace' + (loop.enabled ? '' : ' is-off') + '" data-loop-brace style="left:' + px(loop.start) + 'px;width:' + px(loop.end - loop.start) + 'px"></div>' +
                ['start', 'end'].map(edge => '<button type="button" class="ss-loop-handle is-' + edge + '" data-loop-handle="' + edge + '" style="left:' + px(loop[edge]) + 'px" aria-label="' + esc(tr('loop_' + edge)) + '" title="' + esc(tr('loop_' + edge) + ': ' + (Math.round(loop[edge] / BAR) + 1)) + '"' + readonlyAttr() + '></button>').join('') +
                '<i class="ss-ruler-head" aria-hidden="true"></i>';
        }

        function trackHead(t, index) {
            const fxCount = Array.isArray(t.fx?.inserts) ? t.fx.inserts.length : 0;
            const instrument = options.instLabel?.(t) || t.instrument, chosen = t.id === state.trackId;
            const toggle = (action, label, pressed, tone = '') => '<button type="button" class="ss-key is-mini is-icon"' + tone + ' data-track-action="' + action + '" data-id="' + t.id + '" aria-label="' + esc(tr(action)) + '" title="' + esc(tr(action)) + '" aria-pressed="' + pressed + '"' + (action === 'arm' ? '' : readonlyAttr()) + '>' + label + '</button>';
            return '<div class="ss-track-head" data-head="' + t.id + '">' +
                '<span class="ss-track-badge" aria-hidden="true">' + icon(trackIcon(t), 18) + '</span>' +
                '<div class="ss-track-who">' +
                '<button type="button" class="ss-track-name" data-select-track="' + t.id + '" title="' + esc(t.name) + '" data-truncate>' + esc(t.name) + '</button>' +
                '<button type="button" class="ss-track-inst" data-track-instrument="' + t.id + '" title="' + esc(instrument + ' – ' + tr('open_library')) + '" data-truncate>' + esc(instrument) + '</button>' +
                '</div>' +
                '<div class="ss-track-buttons">' +
                toggle('mute', 'M', !!t.mute, ' data-tone="amber"') + toggle('solo', 'S', !!t.solo) +
                toggle('arm', '<i class="ss-arm-dot" aria-hidden="true"></i>', chosen, ' data-tone="red"') +
                '</div>' +
                '<div class="ss-track-mix">' +
                '<span class="ss-track-fader"><i class="ss-track-level" data-level="' + t.id + '" aria-hidden="true"></i>' +
                '<input type="range" min="0" max="1" step=".01" value="' + t.volume + '" data-track-volume="' + t.id + '" data-ss-kind="hfader" aria-label="' + esc(tr('volume') + ': ' + t.name) + '" title="' + esc(tr('volume') + ' ' + Math.round(t.volume * 100) + ' %') + '"' + readonlyAttr() + '></span>' +
                '<button type="button" class="ss-track-fx-badge' + (fxCount ? ' has-fx' : '') + '" data-open-track-fx="' + t.id + '" title="' + esc(tr('mode_sound') + ': ' + t.name) + '" aria-label="' + esc(tr('mode_sound') + ': ' + t.name) + '">' + (fxCount ? 'FX ' + fxCount : 'FX') + '</button>' +
                '<button type="button" class="ss-track-menu-button" data-track-menu="' + t.id + '" aria-label="' + esc(tr('track_menu') + ': ' + t.name) + '" title="' + esc(tr('track_menu')) + '" aria-haspopup="menu" aria-expanded="false">' + icon('more', 16) + '</button>' +
                '</div></div>';
        }

        function clipMarkup(t, c) {
            const buffer = c.audio ? options.clipBuffer?.(c) : null;
            let body = '';
            if (buffer) {
                const wave = wavePath(buffer);
                body = '<svg class="ss-clip-wave" viewBox="0 0 ' + wave.width + ' 40" preserveAspectRatio="none" aria-hidden="true"><path d="' + wave.d + '"/></svg>';
            } else if (!c.audio) body = clipMiniature(t, c);
            return '<div role="button" tabindex="0" class="ss-clip ' + (c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '') + (c.id === state.clipId ? 'is-selected' : '') + '" data-clip="' + c.id + '" data-track-id="' + t.id + '" aria-label="' + esc(isSpeechTrack(t) ? speechLabel(c) : c.name) + '" aria-pressed="' + (c.id === state.clipId) + '" style="left:' + px(c.start) + 'px;width:' + Math.max(12, px(c.length) - 1) + 'px"><span>' + esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name) + '</span>' + body + '<b class="ss-clip-resize" data-resize aria-hidden="true" title="' + esc(tr('resize')) + '"></b></div>';
        }

        // Recorded parameter automation as a thin line over its lane.
        function automationMarkup(t) {
            if (!t.automation?.length) return '';
            const total = view.bars * BAR, lines = new Map();
            for (const p of t.automation) (lines.get(p.parameter) || lines.set(p.parameter, []).get(p.parameter)).push(p);
            let paths = '';
            for (const points of lines.values()) {
                let d = 'M0 ' + (1 - points[0].value).toFixed(3);
                for (const p of points) d += 'L' + p.tick + ' ' + (1 - p.value).toFixed(3);
                paths += '<path d="' + d + 'H' + total + '" vector-effect="non-scaling-stroke"/>';
            }
            return '<svg class="ss-automation-line" viewBox="0 0 ' + total + ' 1" preserveAspectRatio="none" aria-hidden="true">' + paths + '</svg>';
        }

        function renderArrangement(project) {
            const oldX = arrangement.scrollLeft, oldY = arrangement.scrollTop;
            view.bars = laneBars(project);
            const width = px(view.bars * BAR), solo = project.tracks.some(t => t.solo);
            const headWidth = inner.querySelector('.ss-track-head')?.offsetWidth || rulerRow.firstElementChild.offsetWidth;
            count.textContent = project.tracks.length + ' ' + tr(project.tracks.length === 1 ? 'track' : 'tracks');
            host.querySelector('.ss-ruler-corner [data-add-track]').disabled = options.readonly();
            // An empty song has no track lane to establish horizontal scroll width.
            // Keep the ruler's loop handles reachable beyond the visible window.
            inner.style.minWidth = (headWidth + width) + 'px';
            inner.style.setProperty('--ss-beat', state.zoom + 'px');
            inner.classList.toggle('has-beats', state.zoom >= 9);
            inner.classList.toggle('is-empty', !project.tracks.length);
            inner.innerHTML = project.tracks.map((t, i) =>
                '<div class="ss-track' + (t.id === state.trackId ? ' is-selected' : '') + (t.mute || (solo && !t.solo) ? ' is-muted' : '') + '" data-track="' + t.id + '" style="--ss-track-color:var(--ss-color-' + (i % 6) + ')">' +
                trackHead(t, i) +
                '<div class="ss-lane" data-lane="' + t.id + '" style="width:' + width + 'px">' + t.clips.map(c => clipMarkup(t, c)).join('') + automationMarkup(t) + '</div></div>').join('') +
                '<div class="ss-add-lane" data-empty-drop><span>' + esc(tr('drop_hint')) + '</span></div><div class="ss-playhead" aria-hidden="true"></div>';
            inner.classList.toggle('is-tall', project.tracks.length * (inner.querySelector('.ss-track')?.offsetHeight || 64) + 1 > arrangement.clientHeight);
            renderRuler(project);
            arrangement.scrollLeft = oldX;
            arrangement.scrollTop = oldY;
            view.left = arrangement.scrollLeft;
            syncRuler();
            levels.clear();
            revealTrack();
        }

        // A newly selected or added track is brought into view; scrolling by hand is left alone.
        function revealTrack() {
            if (revealed === state.trackId || !arrangement.clientHeight) return;
            revealed = state.trackId;
            const row = inner.querySelector('.ss-track.is-selected');
            if (!row) return;
            const top = row.offsetTop, bottom = top + row.offsetHeight;
            // Where little more than one track fits, that track fills the view.
            if (top < arrangement.scrollTop || arrangement.clientHeight < (bottom - top) * 2) arrangement.scrollTop = top;
            else if (bottom > arrangement.scrollTop + arrangement.clientHeight) arrangement.scrollTop = bottom - arrangement.clientHeight;
        }

        // A loop handle reached by keyboard outside the view scrolls the tracks to it.
        ruler.addEventListener('focusin', e => {
            const handle = e.target.closest('[data-loop-handle]'), visible = ruler.parentElement.clientWidth;
            if (!handle || !visible) return;
            const x = parseFloat(handle.style.left);
            if (x >= view.left + 24 && x <= view.left + visible - 24) return;
            if (x === 0 && !view.left) return;
            arrangement.scrollLeft = Math.max(0, x - visible / 2);
            view.left = arrangement.scrollLeft;
            syncRuler();
            viewChanged();
        }, { signal });

        // Bar numbers that the view would cut in half are left out, their bar lines stay.
        function syncRuler() {
            ruler.style.transform = 'translateX(' + -view.left + 'px)';
            const visible = ruler.parentElement.clientWidth;
            if (!visible) return;
            for (const bar of ruler.querySelectorAll('.ss-ruler-bar')) {
                const x = parseFloat(bar.style.left) - view.left;
                bar.classList.toggle('is-cut', x < -2 || x + 26 > visible);
            }
        }

        // The tool row of the note editor; it lives in the dock head when the dock is there.
        function toolMarkup(track) {
            const velocity = get().clip?.notes.find(n => state.selected.has(n.id))?.velocity ?? 0.8;
            const none = !state.selected.size || options.readonly() ? ' disabled' : '';
            const key = (attributes, name, label, shortcut = '') => '<button type="button" class="ss-key is-small" ' + attributes + ' title="' + esc(label + (shortcut ? ' (' + (window.SynthStudioCurves?.keys?.(shortcut) ?? shortcut) + ')' : '')) + '" aria-label="' + esc(label) + '">' + icon(name, 14) + '<span>' + esc(label) + '</span></button>';
            return '<div class="ss-tool-group" role="group">' +
                key('data-tool="select" aria-pressed="' + (state.tool === 'select') + '"', 'pointer', tr('select_tool'), 'V') +
                key('data-tool="draw" aria-pressed="' + (state.tool === 'draw') + '"', 'pencil', tr('draw_tool'), 'B') +
                '</div><div class="ss-tool-group" role="group">' +
                key('data-copy-notes' + (state.selected.size ? '' : ' disabled'), 'copy', tr('copy'), 'Ctrl+C') +
                key('data-paste-notes' + (!state.clipboard || options.readonly() ? ' disabled' : ''), 'paste', tr('paste'), 'Ctrl+V') +
                key('data-delete-notes' + none, 'trash', tr('delete'), 'Del') +
                '</div>' +
                '<button type="button" class="ss-key is-small is-icon" data-tools-more aria-expanded="false" title="' + esc(tr('more_tools')) + '" aria-label="' + esc(tr('more_tools')) + '">' + icon('more', 16) + '</button>' +
                '<div class="ss-tool-more">' +
                (isDrum(track) ? '' : key('data-scale-fold aria-pressed="' + state.scaleFold + '"', 'fold', tr('scale_fold'))) +
                '<label class="ss-velocity-set"><span class="ss-eng" title="' + esc(tr('velocity')) + '">' + esc(tr('velocity_short')) + '</span><span><input type="range" data-velocity data-ss-kind="hfader" min=".01" max="1" step=".01" value="' + velocity + '" aria-label="' + esc(tr('velocity')) + '"' + none + '></span><output class="ss-val">' + Math.round(velocity * 127) + '</output></label>' +
                '</div>' +
                '<div class="ss-tool-group is-end" role="group">' +
                '<button type="button" class="ss-key is-small is-icon" data-editor-expand aria-pressed="' + !!options.isExpanded?.() + '" title="' + esc(tr('expand_editor')) + '" aria-label="' + esc(tr('expand_editor')) + '">' + icon('expand', 14) + '</button>' +
                '<button type="button" class="ss-key is-small is-icon" data-close-editor title="' + esc(tr('close_editor')) + '" aria-label="' + esc(tr('close_editor')) + '">' + icon('close', 14) + '</button>' +
                '</div>';
        }

        function renderEditor(project, track, clip) {
            roll.keepScroll(previousClip);
            const toolHost = options.toolHost?.();
            if (toolHost) toolHost.innerHTML = clip && !clip.audio ? toolMarkup(track) : '';
            if (!clip) {
                editor.innerHTML = '<div class="ss-editor-empty ss-empty">' + icon('pencil', 24) + '<strong>' + esc(tr('select_clip')) + '</strong><p>' + esc(tr('note_hint')) + '</p></div>';
                previousClip = '';
                roll.clear();
                setPlayhead(state.tick);
                return;
            }
            if (clip.audio) {
                editor.innerHTML = '<div class="ss-audio-panel" data-audio-panel data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"><strong>' + esc(clip.name) + '</strong><span>' + esc(audioLabel(clip)) + '</span></div>';
                previousClip = state.clipId;
                roll.clear();
                options.onAudioClip?.({ host: editor.firstElementChild, trackId: track.id, clipId: clip.id, track, clip });
                setPlayhead(state.tick);
                return;
            }
            editor.innerHTML = (isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '') +
                (toolHost ? '' : '<header class="ss-editor-header">' + toolMarkup(track) + '</header>') +
                '<div class="ss-roll-area"></div>';
            if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });
            roll.render(editor.querySelector('.ss-roll-area'), previousClip === state.clipId);
            previousClip = state.clipId;
            setPlayhead(state.tick);
        }

        // ------------------------------------------------------------------ playhead, levels, view

        let followed = false;
        function setPlayhead(tick) {
            state.tick = tick;
            const playing = !!options.playing?.();
            const x = px(tick);
            const line = inner.lastElementChild;
            if (line) line.style.transform = 'translateX(' + x + 'px)';
            const head = ruler.lastElementChild;
            if (head) head.style.transform = 'translateX(' + x + 'px)';
            // While playing the view turns its page with the playhead.
            if (playing && !gesture && view.width > 80 && (x > view.left + view.width - 12 || x < view.left)) arrangement.scrollLeft = view.left = Math.max(0, x - 24);
            else if (!playing && followed) followed = false;
            followed = playing;
            roll.setPlayhead(tick, playing);
            viewChanged();
        }

        // The level of every track behind its volume fader.
        const levels = new Map();
        function meters({ time, dt }) {
            const T = window.SynthStudioTicker;
            const elements = inner.getElementsByClassName('ss-track-level'), row = elements[0]?.closest('.ss-track').offsetHeight || 64;
            // only the rows on screen, in steps of a few pixels, so sixteen tracks cost no more than five
            const first = Math.floor(arrangement.scrollTop / row), last = Math.min(elements.length, first + Math.ceil(view.height / row) + 1);
            for (let i = first; i < last; i++) {
                const element = elements[i], id = element.dataset.level;
                let entry = levels.get(id);
                if (!entry) levels.set(id, entry = { follow: T.ballistics(), written: 0 });
                const reading = options.level?.(id);
                const value = Math.round(entry.follow(T.level(reading?.peak ?? reading?.level ?? 0), time, dt)[0] * 32) / 32;
                if (value === entry.written) continue;
                entry.written = value;
                element.style.clipPath = 'inset(0 ' + (100 - value * 100) + '% 0 0 round 3px)';
            }
        }
        options.ticker?.add(meters, { root: arrangement });

        function setZoom(value, anchor) {
            const next = Math.round(Math.max(ZOOM.min, Math.min(ZOOM.max, Number(value) || ZOOM.def)));
            if (next === state.zoom) return;
            // The tick under the anchor (px from the left edge of the lanes) stays where it is.
            const at = anchor ?? 0, tick = ticks(view.left + at);
            state.zoom = next;
            try { localStorage.setItem(ZOOM_KEY, JSON.stringify({ zoom: next })); } catch (_) { /* private mode */ }
            render();
            arrangement.scrollLeft = view.left = Math.max(0, px(tick) - at);
            syncRuler();
            viewChanged();
        }

        arrangement.addEventListener('scroll', () => { view.left = arrangement.scrollLeft; syncRuler(); if (trackMenu && (trackMenu.left !== arrangement.scrollLeft || trackMenu.top !== arrangement.scrollTop)) closeTrackMenu(); viewChanged(); }, { signal, passive: true });
        arrangement.addEventListener('wheel', e => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const head = inner.querySelector('.ss-track-head')?.offsetWidth || 0;
            setZoom(state.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2) + (e.deltaY < 0 ? 0.6 : -0.6), Math.max(0, e.clientX - arrangement.getBoundingClientRect().left - head));
        }, { signal, passive: false });

        if (typeof ResizeObserver === 'function') {
            let width = 0, height = 0;
            const sizes = new ResizeObserver(entries => {
                const box = entries[entries.length - 1].contentRect;
                view.height = box.height;
                if (Math.abs(box.width - width) < 1 && Math.abs(box.height - height) < 1) return;
                const wider = Math.abs(box.width - width) >= 1;
                width = box.width; height = box.height;
                if (wider && width) requestAnimationFrame(() => {
                    if (signal.aborted || !inner.childElementCount) return;
                    // a menu opened right after a view change outlives the redraw for the new width
                    const menu = trackMenu;
                    trackMenu = null;
                    render();
                    if (menu) { trackMenu = menu; menu.button = inner.querySelector('[data-track-menu="' + menu.id + '"]'); menu.button?.setAttribute('aria-expanded', 'true'); }
                });
                else if (inner.childElementCount) {
                    inner.classList.toggle('is-tall', inner.querySelectorAll('.ss-track').length * (inner.querySelector('.ss-track')?.offsetHeight || 64) + 1 > height);
                    // a smaller arrangement (bigger dock) keeps the selected track in sight
                    revealed = '';
                    revealTrack();
                    viewChanged();
                }
            });
            sizes.observe(arrangement);
            // the ruler also changes width on its own, when the tool column beside it does
            const rulerSizes = new ResizeObserver(syncRuler);
            rulerSizes.observe(ruler.parentElement);
            signal.addEventListener('abort', () => { sizes.disconnect(); rulerSizes.disconnect(); }, { once: true });
        }

        // ------------------------------------------------------------------ menus, names, drops

        function closeTrackMenu() {
            if (!trackMenu) return;
            trackMenu.element.remove();
            trackMenu.button?.setAttribute('aria-expanded', 'false');
            trackMenu = null;
        }

        function openTrackMenu(button, tid, point) {
            const wasOpen = trackMenu && trackMenu.id === tid;
            closeTrackMenu();
            if (wasOpen && !point) return;
            const menu = document.createElement('div');
            menu.className = 'ss-track-menu ss-menu';
            menu.setAttribute('role', 'menu');
            const source = get().project.tracks.find(x => x.id === tid);
            const item = (action, name, label, more = '') => '<button type="button" role="menuitem"' + more + ' data-track-menu-action="' + action + '" data-id="' + tid + '">' + icon(name, 16) + '<span>' + esc(label) + '</span></button>';
            const locked = options.readonly() ? ' disabled' : '';
            menu.innerHTML = item('rename', 'pencil', tr('rename_track'), locked) +
                (source && !isDrum(source) ? item('duplicate', 'duplicate', tr('duplicate_track'), locked) : '') +
                item('delete', 'trash', tr('delete_track'), ' class="is-danger"' + locked);
            const appRoot = host.closest('.ss-app');
            (appRoot || document.body).append(menu);
            const rect = point || button.getBoundingClientRect();
            menu.style.left = Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8))) + 'px';
            menu.style.top = Math.round(Math.max(8, Math.min((rect.bottom ?? rect.top) + 4, window.innerHeight - menu.offsetHeight - 8))) + 'px';
            trackMenu = { id: tid, element: menu, button, left: arrangement.scrollLeft, top: arrangement.scrollTop };
            button?.setAttribute('aria-expanded', 'true');
            menu.addEventListener('click', e => {
                const item = e.target.closest('[data-track-menu-action]');
                if (!item) return;
                const action = item.dataset.trackMenuAction, id = item.dataset.id;
                closeTrackMenu();
                if (action === 'rename') rename(id);
                else options.onTrackMenu?.(action, id);
            });
            menu.addEventListener('keydown', e => {
                if (e.key === 'Tab') { closeTrackMenu(); button?.focus(); return; }
                if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault(); e.stopPropagation();
                const items = [...menu.querySelectorAll('button:not(:disabled)')], at = items.indexOf(document.activeElement);
                items[e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
            });
            menu.querySelector('button:not(:disabled)')?.focus();
        }

        // Renames a track in place: Enter or leaving the field keeps the name, Escape drops it.
        function rename(id) {
            const button = inner.querySelector('[data-select-track="' + CSS.escape(id) + '"]'), track = get().project.tracks.find(t => t.id === id);
            if (!button || !track || options.readonly() || renaming) return;
            const field = document.createElement('input');
            field.className = 'ss-track-rename';
            field.value = track.name;
            field.maxLength = 80;
            field.setAttribute('aria-label', tr('rename_track'));
            button.replaceWith(field);
            renaming = field;
            const done = keep => {
                if (renaming !== field) return;
                renaming = null;
                const value = field.value.trim().slice(0, 80);
                if (keep && value && value !== track.name) change(p => { const t = p.tracks.find(t => t.id === id); if (t) t.name = value; }, 'metadata');
                pending = true;
                flush();
                inner.querySelector('[data-select-track="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
            };
            field.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Enter') { e.preventDefault(); done(true); }
                if (e.key === 'Escape') { e.preventDefault(); done(false); }
            });
            field.addEventListener('blur', () => done(true));
            field.focus();
            field.select();
        }

        function moveTrack(id, to) {
            const tracks = get().project.tracks, from = tracks.findIndex(t => t.id === id);
            if (from < 0 || to < 0 || to >= tracks.length || to === from) return;
            change(p => { const [t] = p.tracks.splice(from, 1); p.tracks.splice(to, 0, t); }, 'metadata');
            render();
        }

        function dropItem(data, tid, tick) {
            if (isAudioTrack(get().project.tracks.find(t => t.id === tid))) return;
            options.onDrop?.(data, tid, quantize(tick));
        }

        host.addEventListener('dragover', e => {
            if (options.readonly()) return;
            e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
            const lane = e.target.closest?.('[data-lane]');
            inner.querySelectorAll('.ss-lane.is-drop').forEach(el => { if (el !== lane) el.classList.remove('is-drop'); });
            lane?.classList.add('is-drop');
        }, { signal });
        host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) inner.querySelectorAll('.is-drop').forEach(el => el.classList.remove('is-drop')); }, { signal });
        host.addEventListener('drop', e => {
            if (options.readonly()) return;
            e.preventDefault();
            inner.querySelectorAll('.is-drop').forEach(el => el.classList.remove('is-drop'));
            const raw = e.dataTransfer.getData('application/x-aurago-synth');
            if (!raw) return;
            try {
                const data = JSON.parse(raw), lane = e.target.closest('[data-lane]');
                dropItem(data, lane?.dataset.lane || '', lane ? ticks(e.clientX - lane.getBoundingClientRect().left) : 0);
            } catch { options.onError?.('invalid_project'); }
        }, { signal });

        // ------------------------------------------------------------------ clicks and changes

        function closeMore() {
            const open = host.querySelector('.ss-tool-more.is-open');
            if (!open) return false;
            open.classList.remove('is-open');
            host.querySelector('[data-tools-more]')?.setAttribute('aria-expanded', 'false');
            return true;
        }

        host.addEventListener('click', e => {
            const target = e.target.closest('button');
            if (target?.hasAttribute('data-loop-handle')) return;
            if (target?.hasAttribute('data-tools-more')) {
                const more = host.querySelector('.ss-tool-more'), open = !more.classList.contains('is-open');
                more.classList.toggle('is-open', open);
                target.setAttribute('aria-expanded', String(open));
                return;
            }
            if (target?.dataset.tool) { state.tool = target.dataset.tool; render(); return; }
            if (target?.hasAttribute('data-scale-fold')) { state.scaleFold = !state.scaleFold; render(); return; }
            if (target?.hasAttribute('data-editor-expand')) { options.onExpand?.(); render(); return; }
            if (target?.hasAttribute('data-close-editor')) { select(state.trackId, ''); return; }
            if (target?.dataset.openTrackFx) { options.onOpenSound?.(target.dataset.openTrackFx); return; }
            if (target?.hasAttribute('data-copy-notes')) { roll.copy(); return; }
            if (target?.hasAttribute('data-paste-notes')) { roll.paste(); return; }
            if (target?.dataset.selectTrack) {
                const id = target.dataset.selectTrack;
                if (e.detail === 2) { rename(id); return; }
                if (id !== state.trackId) select(id);
                return;
            }
            if (target?.dataset.trackInstrument) {
                if (target.dataset.trackInstrument !== state.trackId) select(target.dataset.trackInstrument);
                options.onLibrary?.(target.dataset.trackInstrument);
                return;
            }
            if (target?.hasAttribute('data-track-menu')) { openTrackMenu(target, target.dataset.trackMenu); return; }
            if (target?.hasAttribute('data-add-track')) { options.onAdd?.(target); return; }
            if (target?.dataset.trackAction) {
                const a = target.dataset.trackAction, id = target.dataset.id;
                if (a === 'arm') select(id);
                else options.mutate(p => { const t = p.tracks.find(t => t.id === id); t[a] = !t[a]; }, 'mix');
                return;
            }
            if (target?.hasAttribute('data-delete-notes')) { roll.remove(); return; }
            // The free part of a track header picks the track.
            const head = e.target.closest('[data-head]');
            if (head && !target && !e.target.closest('input,.ss-ctl-dial') && head.dataset.head !== state.trackId) { select(head.dataset.head); return; }
            const seek = e.target.closest('[data-seek]');
            if (seek) options.onSeek?.(quantize(ticks(e.clientX - seek.getBoundingClientRect().left)));
        }, { signal });

        host.addEventListener('contextmenu', e => {
            const head = e.target.closest('[data-head]');
            if (!head || e.target.closest('input')) return;
            e.preventDefault();
            openTrackMenu(head.querySelector('[data-track-menu]'), head.dataset.head, { left: e.clientX, bottom: e.clientY });
        }, { signal });

        host.addEventListener('input', e => {
            if (!e.target.hasAttribute('data-velocity')) return;
            const output = e.target.closest('label')?.querySelector('output');
            if (output) output.textContent = Math.round(Number(e.target.value) * 127);
        }, { signal });

        host.addEventListener('change', e => {
            if (e.target.dataset.noteVelocity) {
                const id = e.target.dataset.noteVelocity, v = Number(e.target.value);
                change(p => { const n = p.tracks.find(t => t.id === state.trackId)?.clips.find(c => c.id === state.clipId)?.notes.find(n => n.id === id); if (n) n.velocity = v; });
            }
            if (e.target.dataset.trackVolume && !options.onTrackVolume) {
                const id = e.target.dataset.trackVolume, v = Number(e.target.value);
                change(p => { p.tracks.find(t => t.id === id).volume = v; });
            }
            if (e.target.hasAttribute('data-velocity')) {
                const value = Number(e.target.value);
                change(p => { p.tracks.find(t => t.id === state.trackId)?.clips.find(c => c.id === state.clipId)?.notes.forEach(n => { if (state.selected.has(n.id)) n.velocity = value; }); });
            }
        }, { signal });

        host.addEventListener('dblclick', e => {
            const lane = e.target.closest('[data-lane]');
            if (!lane || e.target.closest('[data-clip]') || options.readonly()) return;
            if (isAudioTrack(get().project.tracks.find(t => t.id === lane.dataset.lane))) return;
            options.onNewClip?.(lane.dataset.lane, quantize(ticks(e.clientX - lane.getBoundingClientRect().left)));
        }, { signal });

        // ------------------------------------------------------------------ dragging: loop, clips, track order

        host.addEventListener('pointerdown', e => {
            if (e.button !== 0 || e.defaultPrevented) return;
            if (!e.target.closest('input,select,button,.ss-ctl-dial')) host.focus({ preventScroll: true });
            const loopHandle = e.target.closest('[data-loop-handle]'), brace = e.target.closest('[data-loop-brace]');
            if ((loopHandle || brace) && !options.readonly()) {
                e.preventDefault();
                const loop = get().project.loop;
                gesture = { kind: 'loop', edge: loopHandle?.dataset.loopHandle || '', x: e.clientX, start: loop.start, end: loop.end, moved: false };
                return;
            }
            const box = e.target.closest('[data-clip]');
            if (box) {
                e.preventDefault(); e.stopPropagation();
                state.trackId = box.dataset.trackId; state.clipId = box.dataset.clip; state.selected.clear();
                inner.querySelectorAll('.ss-clip.is-selected').forEach(el => el.classList.remove('is-selected'));
                box.classList.add('is-selected');
                emit();
                const c = get().clip; if (!c) return;
                if (options.readonly()) { render(); return; }
                const kind = e.target.hasAttribute('data-resize') ? 'clipResize' : 'clipMove';
                gesture = { kind, x: e.clientX, y: e.clientY, scroll: arrangement.scrollLeft, clip: structuredClone(c), track: state.trackId, copy: e.altKey, repeat: e.shiftKey, element: box, moved: false };
                return;
            }
            const head = e.target.closest('[data-head]');
            if (head && !options.readonly() && !e.target.closest('input,.ss-ctl-dial,.ss-track-buttons,.ss-track-fx-badge,.ss-track-menu-button')) {
                gesture = { kind: 'reorder', x: e.clientX, y: e.clientY, track: head.dataset.head, moved: false, to: -1 };
            }
        }, { signal });

        function tip(text, x, y) {
            let el = host.querySelector('.ss-drag-tip');
            if (!el) { el = document.createElement('div'); el.className = 'ss-drag-tip ss-lcd'; host.append(el); }
            const box = host.getBoundingClientRect();
            el.textContent = text;
            el.style.transform = 'translate(' + Math.round(x - box.left + 14) + 'px,' + Math.round(y - box.top - 30) + 'px)';
        }
        const position = tick => (Math.floor(tick / BAR) + 1) + '.' + (Math.floor(tick % BAR / PPQ) + 1) + '.' + (Math.floor(tick % PPQ / (PPQ / 4)) + 1);
        const compatible = (a, b) => !!a && !!b && isDrum(a) === isDrum(b) && isAudioTrack(a) === isAudioTrack(b) && isSpeechTrack(a) === isSpeechTrack(b);

        function loopAt(g, clientX) {
            const step = Math.round(ticks(clientX - g.x) / BAR) * BAR;
            if (g.edge === 'start') return [Math.max(0, Math.min(g.start + step, g.end - BAR)), g.end];
            if (g.edge === 'end') return [g.start, Math.max(g.end + step, g.start + BAR)];
            const at = Math.max(0, g.start + step);
            return [at, at + g.end - g.start];
        }

        function dragMove(e) {
            const g = gesture, dx = e.clientX - g.x, dy = (e.clientY || 0) - (g.y || 0);
            if (Math.abs(dx) + Math.abs(g.kind === 'loop' ? 0 : dy) > 3) g.moved = true;
            if (!g.moved) return;
            if (g.kind === 'loop') {
                const [start, end] = loopAt(g, e.clientX), brace = ruler.querySelector('[data-loop-brace]');
                brace.style.left = px(start) + 'px';
                brace.style.width = px(end - start) + 'px';
                ruler.querySelector('[data-loop-handle=start]').style.left = px(start) + 'px';
                ruler.querySelector('[data-loop-handle=end]').style.left = px(end) + 'px';
                tip((start / BAR + 1) + ' – ' + (end / BAR + 1), e.clientX, e.clientY);
                return;
            }
            const rows = [...inner.querySelectorAll('.ss-track')];
            if (g.kind === 'reorder') {
                const from = rows.findIndex(r => r.dataset.track === g.track);
                let to = rows.findIndex(r => e.clientY < r.getBoundingClientRect().bottom);
                g.to = to < 0 ? rows.length - 1 : to;
                rows.forEach((row, i) => {
                    row.classList.toggle('is-dragged', i === from);
                    row.classList.toggle('is-insert-before', i === g.to && g.to < from);
                    row.classList.toggle('is-insert-after', i === g.to && g.to > from);
                });
                return;
            }
            // Near the edges the view runs along.
            const box = arrangement.getBoundingClientRect();
            if (box.width) {
                if (e.clientX > box.right - 28) arrangement.scrollLeft += 14;
                else if (e.clientX < box.left + 28 && e.clientX > box.left) arrangement.scrollLeft -= 14;
            }
            const moved = dx + arrangement.scrollLeft - g.scroll, delta = Math.round(ticks(moved) / state.snap) * state.snap;
            g.delta = delta;
            if (g.kind === 'clipResize') {
                const length = Math.max(state.snap, g.clip.length + delta);
                g.element.style.width = Math.max(12, px(length) - 1) + 'px';
                g.element.classList.add('is-resizing');
                g.element.classList.toggle('is-repeating', !!g.repeat);
                tip(position(g.clip.start + length), e.clientX, e.clientY);
                return;
            }
            if (!g.ghost) {
                g.ghost = g.element.cloneNode(true);
                g.ghost.removeAttribute('data-clip');
                g.ghost.classList.add('is-ghost');
                g.element.before(g.ghost);
                g.element.classList.add('is-dragging');
            }
            const from = rows.findIndex(r => r.dataset.track === g.track);
            const over = rows.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY >= b.top && e.clientY < b.bottom; });
            const target = over < 0 ? from : over;
            const tracks = get().project.tracks, valid = compatible(tracks[from], tracks[target]);
            g.target = valid ? tracks[target]?.id : g.track;
            g.element.classList.toggle('is-invalid', !valid);
            const start = Math.max(0, g.clip.start + delta);
            g.element.style.transform = 'translate(' + (px(start) - px(g.clip.start)) + 'px,' + ((target - from) * (rows[from]?.offsetHeight || 0)) + 'px)';
            tip(position(start), e.clientX, e.clientY);
        }

        // The click that the browser sends after a drag must not select, rename or seek.
        function swallowClick() {
            const swallow = e => { e.stopPropagation(); e.preventDefault(); };
            host.addEventListener('click', swallow, { capture: true, once: true, signal });
            setTimeout(() => host.removeEventListener('click', swallow, { capture: true }), 0);
        }

        function dragEnd(e) {
            const g = gesture; gesture = null;
            host.querySelector('.ss-drag-tip')?.remove();
            if (g.kind === 'reorder') {
                inner.querySelectorAll('.ss-track').forEach(r => r.classList.remove('is-dragged', 'is-insert-before', 'is-insert-after'));
                if (g.moved && g.to >= 0) {
                    swallowClick();
                    moveTrack(g.track, g.to);
                }
                flush();
                return;
            }
            if (g.kind === 'loop') {
                const [start, end] = loopAt(g, e.clientX);
                // Without movement the click that follows seeks; after a drag it must not.
                if (g.moved) swallowClick();
                if (start !== g.start || end !== g.end) change(p => { p.loop.start = start; p.loop.end = end; });
                render(); return;
            }
            if (!g.moved) { render(); return; }
            const delta = g.delta ?? Math.round(ticks(e.clientX - g.x) / state.snap) * state.snap;
            const target = g.target || g.track;
            change(p => {
                const src = p.tracks.find(t => t.id === g.track), dst = p.tracks.find(t => t.id === target) || src;
                if (g.kind === 'clipMove') {
                    if (isDrum(src) !== isDrum(dst) || isAudioTrack(src) !== isAudioTrack(dst) || isSpeechTrack(src) !== isSpeechTrack(dst)) return;
                    const c = g.copy ? window.SynthStudioModel.cloneClip(g.clip, Math.max(0, g.clip.start + delta)) : src.clips.find(c => c.id === g.clip.id);
                    if (!g.copy) src.clips = src.clips.filter(x => x.id !== c.id);
                    c.start = Math.max(0, g.clip.start + delta); dst.clips.push(c); state.trackId = dst.id; state.clipId = c.id;
                } else {
                    const c = src.clips.find(c => c.id === g.clip.id), length = Math.max(state.snap, g.clip.length + delta);
                    if (g.repeat && length > g.clip.length) {
                        c.length = length; window.SynthStudioModel.validate(p);
                        const original = structuredClone(c.notes), controls = structuredClone(c.controllers);
                        if ((original.length + controls.length) * Math.ceil(length / g.clip.length) > 50000) throw Object.assign(new Error('Repeated clip exceeds event limit'), { code: 'E_PROJECT_LIMIT' });
                        if (original.length || controls.length) for (let offset = g.clip.length; offset < length; offset += g.clip.length) { c.notes.push(...original.map(n => ({ ...n, id: uid(), start: n.start + offset }))); c.controllers.push(...controls.map(a => ({ ...a, tick: a.tick + offset }))); }
                    }
                    c.length = length; c.notes = c.notes.filter(n => n.start < length).map(n => ({ ...n, duration: Math.min(n.duration, length - n.start) })); c.controllers = c.controllers.filter(c => c.tick < length);
                }
            });
            emit();
            render();
        }

        function cancelDrag() {
            gesture = null;
            host.querySelector('.ss-drag-tip')?.remove();
            pending = true;
            flush();
        }

        document.addEventListener('pointermove', e => { if (gesture) dragMove(e); }, { signal });
        document.addEventListener('pointerup', e => { if (gesture) dragEnd(e); else flush(); }, { signal });
        document.addEventListener('pointercancel', () => { if (gesture) cancelDrag(); }, { signal });
        document.addEventListener('pointerdown', e => {
            if (trackMenu && !trackMenu.element.contains(e.target) && !e.target.closest('[data-track-menu]')) closeTrackMenu();
            if (!e.target.closest?.('.ss-tool-more,[data-tools-more]')) closeMore();
        }, { signal });
        document.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            if (gesture) { cancelDrag(); e.stopPropagation(); e.preventDefault(); return; }
            if (trackMenu) { const button = trackMenu.button; closeTrackMenu(); button?.focus(); e.stopPropagation(); e.preventDefault(); return; }
            if (closeMore()) { host.querySelector('[data-tools-more]')?.focus(); e.stopPropagation(); e.preventDefault(); }
        }, { signal, capture: true });
        window.addEventListener('resize', closeTrackMenu, { signal });

        // ------------------------------------------------------------------ keyboard

        host.addEventListener('keydown', e => {
            if (e.defaultPrevented) return;
            const piano = e.target.closest('[data-key]');
            if (piano && ['Enter', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) roll.hold(Number(piano.dataset.key)); return; }
            if (e.target.matches('input,select,textarea')) return;
            const box = e.target.closest('[data-clip]');
            if (box && ['Enter', ' '].includes(e.key)) { e.preventDefault(); select(box.dataset.trackId, box.dataset.clip); inner.querySelector('[data-clip="' + CSS.escape(state.clipId) + '"]')?.focus(); return; }
            const note = e.target.closest('[data-note]');
            if (note && ['Enter', ' '].includes(e.key)) { e.preventDefault(); roll.toggle(note.dataset.note, e.shiftKey); return; }
            const name = e.target.closest('[data-select-track]');
            if (name && e.key === 'F2') { e.preventDefault(); rename(name.dataset.selectTrack); return; }
            if (options.readonly()) return;
            if (name && e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault();
                const id = name.dataset.selectTrack;
                moveTrack(id, get().project.tracks.findIndex(t => t.id === id) + (e.key === 'ArrowUp' ? -1 : 1));
                inner.querySelector('[data-select-track="' + CSS.escape(id) + '"]')?.focus();
                return;
            }
            const handle = e.target.closest('[data-loop-handle]');
            if (handle && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
                change(p => { const edge = handle.dataset.loopHandle, at = p.loop[edge] + (e.key === 'ArrowLeft' ? -BAR : BAR); p.loop[edge] = edge === 'start' ? Math.max(0, Math.min(at, p.loop.end - BAR)) : Math.max(at, p.loop.start + BAR); });
                return;
            }
            const { track, clip } = get(); if (!clip) return;
            const command = e.ctrlKey || e.metaKey, letter = e.key.toLowerCase();
            if (!command && !e.altKey && (letter === 'b' || letter === 'v')) { e.preventDefault(); state.tool = letter === 'b' ? 'draw' : 'select'; render(); return; }
            if (command && letter === 'c') { e.preventDefault(); roll.copy(); return; }
            if (command && letter === 'v') { e.preventDefault(); roll.paste(); return; }
            if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (state.selected.size) roll.remove(); else { change(p => { const t = p.tracks.find(t => t.id === state.trackId); t.clips = t.clips.filter(c => c.id !== state.clipId); }); state.clipId = ''; emit(); render(); } return; }
            if (command && letter === 'd') { e.preventDefault(); change(p => { const t = p.tracks.find(t => t.id === state.trackId), copy = window.SynthStudioModel.cloneClip(clip, clip.start + clip.length); t.clips.push(copy); state.clipId = copy.id; }); emit(); render(); return; }
            if (command && letter === 'a' && e.target.closest('[data-note-editor]')) { e.preventDefault(); state.selected = new Set(clip.notes.map(n => n.id)); emit(); render(); return; }
            if (!command && !e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault();
                const dt = e.key === 'ArrowLeft' ? -state.snap : e.key === 'ArrowRight' ? state.snap : 0, dp = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
                if (!state.selected.size && !dt) return;
                change(p => {
                    const c = p.tracks.find(t => t.id === track.id).clips.find(c => c.id === clip.id);
                    if (!state.selected.size) c.start = Math.max(0, c.start + dt);
                    else c.notes.forEach(n => { if (state.selected.has(n.id)) { n.start = Math.max(0, Math.min(c.length - n.duration, n.start + dt)); n.pitch = Math.max(0, Math.min(127, n.pitch + dp)); } });
                });
            }
        }, { signal });

        host.addEventListener('keyup', e => { if (e.target.closest('[data-key]') && ['Enter', ' '].includes(e.key)) { e.preventDefault(); roll.release(); } }, { signal });

        return {
            render,
            select,
            selection: () => ({ trackId: state.trackId, clipId: state.clipId, notes: [...state.selected] }),
            setPlayhead,
            setZoom,
            setSnap(value) { state.snap = Math.max(30, value); },
            // The ruler row and the song overview (synth-studio-overview.js) read and move the view through these.
            zoom: () => ({ value: state.zoom, ...ZOOM }),
            viewport: () => ({ start: ticks(view.left), end: ticks(view.left + view.width), total: view.bars * BAR, tick: state.tick }),
            scrollToTick(tick) { arrangement.scrollLeft = Math.max(0, px(tick)); view.left = arrangement.scrollLeft; syncRuler(); viewChanged(); },
            setView(start, end) {
                if (view.width && end > start) setZoom(view.width / ((end - start) / PPQ), 0);
                this.scrollToTick(start);
            },
            onView(fn) { view.listeners.add(fn); },
            dispose() { life.abort(); gesture = null; renaming = null; closeTrackMenu(); roll.dispose(); view.listeners.clear(); host.replaceChildren(); }
        };
    }

    window.SynthStudioEditor = { create, trackIcon };
})();

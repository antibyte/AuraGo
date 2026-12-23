(function () {
    'use strict';

    // The level meter beside the timeline. It is calculated from the waveforms: the peaks of every clip at the playhead with
    // its volume and fades, by the rules of the preview for what can be heard. The files are mono here, so both bars agree.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const TL = P.TL = P.TL || {};
    const FX = () => window.VideoStudioEffects;
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    const DECAY = 24, HOLD = 1.3, WINDOW = .04, SCALE = [0, 6, 12, 24, 36, 48], SEGMENT = 3, WIDTH = 43, INSET = 10;
    const RED = '#ea4b41', AMBER = '#d9b03a', GREEN = '#38a877', GREY = '#7a7e86';
    const meters = new WeakMap();

    // The sum of everything that sounds at a frame, 1 is 0 dB. peaksOf(asset) gives { peaks, perSecond } or null.
    function levelAt(project, frame, fps, peaksOf, soloIds) {
        const assets = new Map(project.assets.map(asset => [asset.id, asset])), solo = !!(soloIds && soloIds.size), heard = window.VideoStudioPreview.rules.audioAllowed;
        let sum = 0;
        project.tracks.forEach(track => {
            if (track.kind === 'overlay' || track.muted || solo && !(track.kind === 'audio' && soloIds.has(track.id))) return;
            track.clips.forEach(clip => {
                const at = frame - clip.start, asset = assets.get(clip.asset_id);
                if (clip.disabled || at < 0 || at >= clip.duration || !heard(track, clip, asset)) return;
                const data = peaksOf(asset);
                if (!data || !data.peaks.length) return;
                const from = Math.floor((clip.offset + FX().clipSource(clip, at)) / fps * data.perSecond), to = from + Math.max(1, Math.round(data.perSecond * WINDOW));
                let top = 0;
                for (let i = Math.max(0, from); i < Math.min(data.peaks.length, to); i++) top = Math.max(top, data.peaks[i]);
                const level = top * (clip.volume == null ? 1 : Number(clip.volume)) * TL.fadeGain(clip, at);
                sum += level * level;
            });
        });
        return Math.sqrt(sum);
    }
    // One step of the movement: up at once, down by 24 dB in a second; the highest value stays for 1.3 s.
    function step(state, want, dt) {
        const now = Math.max(want, state.now * Math.pow(10, -DECAY * dt / 20)), held = state.held + dt;
        const over = now >= state.hold || held > HOLD;
        return { now: now < 1e-4 ? 0 : now, hold: over ? (now < 1e-4 ? 0 : now) : state.hold, held: over ? 0 : held };
    }
    // The place of a level on the scale (0 to 1): the upper range has the most room.
    function mark(db) { return db >= -12 ? 1 - (3 - Math.min(3, db)) / 15 * .42 : db >= -24 ? .58 - (-12 - db) / 12 * .24 : Math.max(0, .34 - (-24 - db) / 30 * .34); }
    const decibels = value => (value > 0 ? 20 * Math.log10(value) : -99);

    function draw(s, meter) {
        const root = s.q('[data-timeline]'), view = root && TL.get && TL.get(root), tints = view && view.tints, height = meter.height;
        if (!tints || height < 40) return;
        const { now, hold } = meter.state, ctx = TL.surface(meter.face, WIDTH, height, view.dpr), H = height - 2 * INSET, count = Math.floor(H / SEGMENT), base = INSET + H;
        ctx.font = `500 11.5px ${tints.font}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = tints.label;
        SCALE.forEach(value => ctx.fillText(String(value), 40, Math.round(INSET + H * (1 - mark(-value))) + .5));
        const lit = mark(decibels(now)), peak = mark(decibels(hold)), red = mark(-3), amber = mark(-12);
        for (let i = 0; i < count; i++) {
            const at = (i + .5) / count;
            ctx.fillStyle = at > lit || !(now > 0) ? tints.off : s.muted ? GREY : at > red ? RED : at > amber ? AMBER : GREEN;
            [6, 15].forEach(x => ctx.fillRect(x, base - (i + 1) * SEGMENT, 7, SEGMENT - 1));
        }
        if (peak > .01) {
            ctx.fillStyle = s.muted ? GREY : peak > red ? RED : tints.label;
            [6, 15].forEach(x => ctx.fillRect(x, base - clamp(Math.ceil(peak * count), 1, count) * SEGMENT, 7, SEGMENT - 1));
        }
    }
    // While the playhead stands or is dragged the meter shows the level under it; while it plays, the bars fall slowly.
    function wanted(s) {
        if (!s.project || !s.media) return 0;
        const rate = s.preview && s.preview.rate ? s.preview.rate() : 1, playing = !!(s.preview && s.preview.isPlaying());
        if (playing && (rate < 0 || rate > 2)) return 0;
        return levelAt(s.project, s.frame, window.VideoStudioTime.rate(s.project), asset => s.media.peaks(asset), s.soloIds);
    }
    function rest(s, meter) { const level = wanted(s); meter.state = { now: level, hold: level, held: 0 }; draw(s, meter); }
    function run(s, meter) {
        if (meter.timer) return;
        meter.last = performance.now();
        const tick = time => {
            meter.timer = 0;
            if (s.disposed || !s.project) return;
            if (!s.preview || !s.preview.isPlaying()) { rest(s, meter); return; }
            const dt = clamp((time - meter.last) / 1000, 0, .1);
            meter.last = time;
            meter.state = step(meter.state, wanted(s), dt);
            draw(s, meter);
            meter.timer = requestAnimationFrame(tick);
        };
        meter.timer = requestAnimationFrame(tick);
    }
    const running = meter => !!(meter && meter.timer);
    function repaint(s) { const meter = meters.get(s); if (meter) { syncMute(s, meter); if (!running(meter)) rest(s, meter); } }
    function syncMute(s, meter) {
        const label = P.tr(s, s.muted ? 'monitorUnmute' : 'monitorMuteTip', s.muted ? 'Turn playback sound on' : 'Turn playback sound off');
        if (meter.muted === !!s.muted && meter.label === label) return;
        meter.muted = !!s.muted; meter.label = label;
        meter.button.innerHTML = P.icon(s.muted ? 'speakerOff' : 'speaker', 18);
        meter.button.title = label;
        meter.button.setAttribute('aria-label', label);
        meter.button.setAttribute('aria-pressed', String(!!s.muted));
    }

    function markup(s, label) {
        return `<div class="vs-meter" data-meter><button type="button" class="vs-icon-button is-dense vs-meter-mute" data-action="monitor-mute" aria-pressed="false"></button><canvas data-meter-face role="img" aria-label="${label('levelMeter', 'Level in dB')}"></canvas></div>`;
    }
    function mount(s) {
        const box = s.q('[data-meter]');
        if (!box) return;
        const meter = { face: box.querySelector('[data-meter-face]'), button: box.querySelector('[data-action="monitor-mute"]'), height: 0, state: { now: 0, hold: 0, held: 0 }, timer: 0, last: 0, observer: null };
        meters.set(s, meter);
        syncMute(s, meter);
        // The button is served by the window's click handler; the picture follows it.
        meter.button.addEventListener('click', () => requestAnimationFrame(() => { if (!s.disposed) repaint(s); }));
        if (typeof ResizeObserver === 'function') {
            meter.observer = new ResizeObserver(entries => { meter.height = Math.floor(entries[entries.length - 1].contentRect.height); if (!s.disposed && !running(meter)) rest(s, meter); });
            meter.observer.observe(meter.face);
        }
    }

    (P.regions = P.regions || {}).meter = { ws: 'edit', markup, mount, render: repaint };
    (P.onFrame = P.onFrame || []).push((s, frame, playing) => { const meter = meters.get(s); if (meter && !playing && !running(meter) && meter.height) rest(s, meter); });
    (P.onPlay = P.onPlay || []).push((s, playing) => { const meter = meters.get(s); if (meter && playing && meter.height) run(s, meter); });
    (P.onDispose = P.onDispose || []).push(s => { const meter = meters.get(s); if (!meter) return; cancelAnimationFrame(meter.timer); if (meter.observer) meter.observer.disconnect(); meters.delete(s); });
    (TL.onTints = TL.onTints || []).push(repaint);
    Object.assign(TL, { levelAt, meterStep: step, meterMark: mark, repaintMeter: repaint });
})();

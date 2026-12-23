(function () {
    'use strict';
    // The panels of tracks without a synth patch (drum kit, GM instrument, RB-338 audio, speech) and the channel
    // module every track has. Only controls that act on the sound of that kind appear.
    const BAR = 1920;
    const CHANNEL = [
        ['pan', 'pan', -1, 1, 0.01, 'pan'], ['tone', 'tone', 0, 1, 0.01, 'pct'], ['resonance', 'resonance', 0, 1, 0.01, 'pct'], ['drive', 'drive', 0, 1, 0.01, 'pct'],
        ['attack', 'attack', 0, 2, 0.01, 'sec'], ['release', 'release', 0.02, 3, 0.01, 'sec'], ['reverb', 'reverb', 0, 1, 0.01, 'pct'], ['delay', 'delay', 0, 1, 0.01, 'pct']
    ];
    const SENDS = ['pan', 'reverb', 'delay'];

    function create(app) {
        const { tr, esc, icon, model: M, presets: P } = app;
        const curves = () => window.SynthStudioCurves;

        const value = (t, key) => key === 'pan' || key === 'volume' ? t[key] : t.params[key] ?? 0;
        // The parameters the channel strip of this track offers.
        const params = t => app.isAudioTrack(t) || app.isSpeechTrack(t) ? CHANNEL.filter(p => SENDS.includes(p[0])) : CHANNEL;

        function knob(t, [key, label, min, max, step, format], size, hook) {
            const v = value(t, key), text = curves().format(format, v), name = tr(label);
            const fallback = key === 'pan' ? 0 : M.defaultParamsFor(t.instrument)[key] ?? 0;
            return '<label class="ss-k"><span class="ss-eng">' + esc(name) + '</span><input ' + hook + '="' + key + '" data-ss-kind="knob" data-ss-size="' + size + '" data-ss-format="' + format + '" data-ss-default="' + fallback + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + v + '" aria-label="' + esc(name) + '" aria-valuetext="' + esc(text) + '"><output class="ss-val">' + esc(text) + '</output>' +
                (hook === 'data-param' ? '<button type="button" class="ss-k-reset" data-reset-param="' + key + '" title="' + esc(tr('reset') + ': ' + name) + '" aria-label="' + esc(tr('reset') + ': ' + name) + '">' + icon('reset', 12) + '</button>' : '') + '</label>';
        }
        // The volume travels on the mixer's fader scale (SynthStudioMixer), as the mixer strips do.
        const volumeKnob = (t, size) => {
            const position = gain => window.SynthStudioMixer.faderPosition(gain).toFixed(3);
            return '<label class="ss-k"><span class="ss-eng">' + esc(tr('volume')) + '</span><input data-mix-volume="' + esc(t.id) + '" data-ss-kind="knob" data-ss-size="' + size + '" data-ss-format="gain" data-ss-default="' + position(0.8) + '" type="range" min="0" max="1" step="0.005" value="' + position(t.volume) + '" aria-label="' + esc(tr('volume')) + '"><output class="ss-val">' + esc(curves().format('gain', t.volume)) + '</output></label>';
        };
        const toggle = (t, key, text) => '<button type="button" class="ss-key is-small" data-snd-' + key + '="' + esc(t.id) + '"' + (key === 'mute' ? ' data-tone="amber"' : '') + ' aria-pressed="' + !!t[key] + '" aria-label="' + esc(tr(key)) + '" title="' + esc(tr(key)) + '">' + text + '</button>';

        const plate = (classes, title, aside, body) => '<section class="ss-plate ss-module ' + classes + '"><header class="ss-plate-head"><h3>' + esc(title) + '</h3>' + aside + '</header>' + body + '</section>';
        const note = text => '<span class="ss-plate-note">' + esc(text) + '</span>';

        function channel(t, size) {
            return plate('ss-channel' + (params(t).length < CHANNEL.length ? ' is-sends' : ''), tr('dock_channel'), '<span class="ss-plate-note" data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</span>',
                '<div class="ss-channel-knobs">' + volumeKnob(t, size) + params(t).map(p => knob(t, p, size, 'data-param')).join('') +
                '<div class="ss-channel-keys">' + toggle(t, 'mute', 'M') + toggle(t, 'solo', 'S') + '</div></div>');
        }

        function pads(t) {
            const seen = new Set();
            const sounds = P.drums.filter(d => !seen.has(d.drumNote) && seen.add(d.drumNote)).sort((a, b) => a.drumNote - b.drumNote);
            const cells = sounds.map(d => '<button type="button" class="ss-pad' + (d.id === t.instrument ? ' is-current' : '') + '" data-audition="' + d.drumNote + '" data-pad="' + esc(d.id) + '" aria-label="' + esc(tr('preview') + ' ' + d.name) + '"><i class="ss-led" aria-hidden="true"></i><span data-truncate title="' + esc(d.name) + '">' + esc(d.name) + '</span><small>' + window.SynthStudioKeyboard.noteName(d.drumNote) + '</small></button>').join('');
            return '<section class="ss-plate ss-module ss-kit ss-audition-dock is-drums"><header class="ss-plate-head"><h3>' + esc(tr('snd_kit')) + '</h3>' + note(app.instLabel(t)) + '</header><div class="ss-pads">' + cells + '</div></section>';
        }

        const display = (title, aside, classes, curve, extra = '', drag = '') => plate('ss-scope ' + classes, title, aside, '<div class="ss-glass ss-disp' + (drag ? ' is-draggable" data-drag="' + drag : '') + '">' + curve + extra + '</div>');

        function sample(t) {
            const preset = P.get(t.instrument), program = preset?.program;
            const about = plate('ss-about', tr('snd_instrument'), note('General MIDI'),
                '<div class="ss-about-body">' + icon(window.SynthStudioSoundBrowser.trackIcon(app, t), 40) + '<strong data-truncate title="' + esc(app.instLabel(t)) + '">' + esc(app.instLabel(t)) + '</strong>' +
                (Number.isInteger(program) ? '<span class="ss-val">' + esc(tr('snd_program')) + ' ' + (program + 1) + '</span>' : '') +
                '<p>' + esc(tr('snd_gm_note')) + '</p><button type="button" class="ss-key" data-action="design">' + icon('sparkle', 14) + '<span>' + esc(tr('snd_build_synth')) + '</span></button></div>');
            return about +
                display(tr('grp_filter'), note(tr('tone') + ' · ' + tr('resonance')), 'is-tone', curves().filterMarkup(esc(tr('filter_curve'))), '<i class="ss-curve-point" data-point="tone" aria-hidden="true"></i><span class="ss-disp-cap is-tr" data-cap="tone"></span>', 'tone') +
                display(tr('grp_envelope'), note(tr('attack') + ' · ' + tr('release')), 'is-env', curves().adsrMarkup(esc(tr('env_shape'))));
        }

        const range = clip => tr('bar') + ' ' + (Math.floor(clip.start / BAR) + 1) + '–' + Math.ceil((clip.start + clip.length) / BAR);
        function clips(t, text) {
            if (!t.clips.length) return '';
            const rows = t.clips.map(c => '<li><i aria-hidden="true"></i><span data-truncate title="' + esc(text(c)) + '">' + esc(text(c)) + '</span><small class="ss-val">' + esc(range(c)) + '</small></li>').join('');
            return plate('ss-cliplist', tr('snd_clips'), '<span class="ss-plate-note ss-val">' + t.clips.length + '</span>', '<ul class="ss-well" tabindex="0" aria-label="' + esc(tr('snd_clips')) + '">' + rows + '</ul>');
        }
        // The device behind the track, drawn as hardware; pressing it opens the device.
        const chipArt = name => {
            const pins = Array.from({ length: 14 }, (_, i) => '<rect x="' + (30 + i * 22.4).toFixed(1) + '" y="0" width="11" height="26" rx="1.5"/>').join('');
            return '<svg class="ss-chip-art" viewBox="0 0 364 148" aria-hidden="true"><defs><linearGradient id="ss-chip-pin" x1="0" x2="1"><stop stop-color="#6d747c"/><stop offset=".35" stop-color="#eef2f5"/><stop offset="1" stop-color="#5a6067"/></linearGradient>' +
                '<linearGradient id="ss-chip-body" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a4e54"/><stop offset=".06" stop-color="#33363b"/><stop offset=".9" stop-color="#1d1f22"/><stop offset="1" stop-color="#0c0d0f"/></linearGradient></defs>' +
                '<g fill="url(#ss-chip-pin)">' + pins + '<g transform="translate(0 122)">' + pins + '</g></g>' +
                '<rect x="12" y="18" width="340" height="112" rx="5" fill="url(#ss-chip-body)"/><rect x="12.7" y="18.7" width="338.6" height="110.6" rx="4.4" fill="none" stroke="#fff" stroke-opacity=".12"/>' +
                '<path d="M12 60a14 14 0 0 1 0 28z" fill="#0b0c0e"/><circle cx="34" cy="112" r="5" fill="#141618" stroke="#fff" stroke-opacity=".1"/>' +
                '<text x="190" y="72" text-anchor="middle" class="ss-chip-name">' + esc(name) + '</text><text x="190" y="100" text-anchor="middle" class="ss-chip-code">RETRO SPEECH</text></svg>';
        };
        const rackArt = () => '<span class="ss-rack-art ss-plate is-rack" aria-hidden="true"><span class="ss-rack-knobs">' +
            [-120, -40, 35, 80, -75, 10, 125].map(deg => '<i class="ss-ctl-dial ss-ctl-knob" data-size="m" style="--ss-a:' + deg + 'deg"><b class="ss-ctl-body"></b><b class="ss-ctl-ptr"></b></i>').join('') + '</span><span class="ss-rack-steps">' +
            Array.from({ length: 16 }, (_, i) => '<i class="ss-key"><b class="ss-led' + ([0, 3, 6, 8, 11, 14].includes(i) ? ' is-lit' : '') + '"></b></i>').join('') + '</span></span>';
        function source(t, title, symbol, name, text, panel, label) {
            return plate('ss-about', title, '',
                '<div class="ss-about-body"><button type="button" class="ss-about-art" data-snd-panel-open="' + panel + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (panel === 'speech' ? chipArt(name.split(' · ').pop()) : rackArt()) + '</button><strong data-truncate title="' + esc(name) + '">' + esc(name) + '</strong>' +
                '<p>' + esc(text) + (t.clips.length ? '' : ' ' + esc(tr('snd_no_clips'))) + '</p><button type="button" class="ss-key" data-snd-panel-open="' + panel + '">' + icon(symbol, 14) + '<span>' + esc(label) + '</span></button></div>');
        }
        const audio = t => source(t, tr('snd_audio'), 'rb338', 'RB-338 Audio', tr('snd_audio_note'), 'rb338', tr('snd_open_rb338')) + clips(t, c => c.name || t.name);
        const speech = t => source(t, tr('rs_instrument'), 'speech', app.instLabel(t), tr('snd_speech_note'), 'speech', tr('snd_open_speech')) + clips(t, c => c.speech?.text || c.text || c.name || t.name);

        // The pictures of the GM panel follow tone, resonance, attack and release.
        function paint(host, t) {
            const filter = host.querySelector('.is-tone [data-curve="filter"]');
            if (filter) {
                const c = curves(), preset = P.get(t.instrument)?.patch?.cutoff;
                const now = key => Number(host.querySelector('[data-param="' + key + '"]')?.value ?? value(t, key));
                const channelSound = c.channelFilter(now('tone'), now('resonance'), preset), response = c.responsePaths('lowpass', channelSound.hz, channelSound.q);
                c.setPaths(filter, response);
                const marker = filter.querySelector('.ss-curve-marker');
                marker.setAttribute('x1', (response.x * c.VIEW_W).toFixed(1));
                marker.setAttribute('x2', (response.x * c.VIEW_W).toFixed(1));
                const point = host.querySelector('[data-point="tone"]');
                point.style.left = (response.x * 100).toFixed(2) + '%';
                point.style.top = (response.y * 100).toFixed(2) + '%';
                host.querySelector('[data-cap="tone"]').textContent = c.format('hz', Math.round(channelSound.hz));
                c.paintAdsr(host.querySelector('.is-env [data-curve="adsr"]'), now('attack'), 0.01, 1, now('release'));
            }
        }

        // Dragging the point of the GM tone picture turns tone (across) and resonance (up).
        function drag(host, signal) {
            const c = curves();
            const input = key => host.querySelector('[data-param="' + key + '"]');
            const withParams = (p, id, values) => Object.assign(p.tracks.find(t => t.id === id).params, values);
            let turned = null;
            c.dragOn(host, '[data-drag="tone"]', () => {
                if (app.blocked()) return null;
                const id = app.track()?.id;
                turned = null;
                return (x, y) => {
                    const preset = P.get(app.track()?.instrument)?.patch?.cutoff;
                    c.setInput(input('tone'), c.toneAt(x, preset));
                    c.setInput(input('resonance'), Math.pow(1 - y, 2));
                    turned = { id, values: { tone: Number(input('tone').value), resonance: Number(input('resonance').value) } };
                    // The dials preview one value each; the drag turns both, so both are heard together.
                    const project = app.project();
                    const heard = { ...project, tracks: project.tracks.map(t => ({ ...t, params: { ...t.params } })) };
                    withParams(heard, id, turned.values);
                    app.audio.updateTracks(heard);
                    app.upgrade(host);
                };
            }, () => { if (turned) app.mutate(p => { withParams(p, turned.id, turned.values); }, 'mix'); }, signal);
        }

        return { channel, pads, sample, audio, speech, paint, drag, knob, params };
    }

    window.SynthStudioSoundKinds = { create };
})();

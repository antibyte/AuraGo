(function () {
    'use strict';
    // The mixer view: channel strips, the master section, and one channel laid flat for the dock.
    const MASTER_FIELDS = {
        volume: ['volume', 0, 1.5, 0.01], width: ['fx_width', 0, 2, 0.01],
        low: ['fx_low', -18, 18, 0.5], mid: ['fx_mid', -18, 18, 0.5], high: ['fx_high', -18, 18, 0.5],
        threshold: ['fx_threshold', -60, 0, 0.5], ratio: ['fx_ratio', 1, 20, 0.1], knee: ['fx_knee', 0, 40, 0.5],
        attack: ['attack', 0, 1, 0.001], release: ['release', 0, 1, 0.01],
        plateSize: ['fx_size', 0, 1, 0.01], plateDecay: ['fx_decay', 0, 1, 0.01],
        echoTime: ['fx_time', 0.01, 2, 0.005], echoFeedback: ['fx_feedback', 0, 0.85, 0.01]
    };
    // Echo-sync divisions in beats, as createSends() applies them (synth-studio-fx.js).
    const ECHO_BEATS = { off: 0, '1/4': 1, '1/8': 0.5, '1/8T': 1 / 3, '1/16': 0.25, '1/16T': 1 / 6 };
    // The three EQ handles sit where their band has its full effect.
    const EQ_HANDLES = [['low', 40], ['mid', 1000], ['high', 13000]];
    const EQ_SPAN = 20;
    const SCALE_DB = [0, -6, -12, -18, -24, -36, -48];
    const PLAIN_FX = ['chorus', 'phaser', 'delay', 'reverb', 'gate'];
    const CLIP_AT = 0.89;
    const FLOOR_DB = -60, FALL_DB = 20, HOLD_MS = 1200;

    // One scale for faders and meters: position = cube root of the linear gain, so 0 dB is the top of the travel,
    // every 6 dB step stays readable down to -24 dB and silence is the bottom.
    const faderPosition = gain => Math.cbrt(Math.max(0, Math.min(1, Number(gain) || 0)));
    const faderGain = position => Math.round(Math.pow(Math.max(0, Math.min(1, Number(position) || 0)), 3) * 10000) / 10000;
    const dbPosition = db => db <= FLOOR_DB ? 0 : Math.min(1, Math.pow(10, db / 60));
    const freqPosition = hz => Math.log(hz / 20) / Math.log(1000);

    const THIN = '\u202f', MINUS = '\u2212';
    // Numbers are written like in the other views (SynthStudioCurves.format: locale decimals, thin space).
    const written = (kind, value) => window.SynthStudioCurves.format(kind, value);

    // The text of a value, for track keys (volume, pan, reverb, delay) and master keys.
    function formatValue(key, raw) {
        const value = Number(raw) || 0;
        switch (key) {
            case 'volume': return written('gain', value);
            case 'pan': return written('pan', value);
            case 'low': case 'mid': case 'high': case 'threshold': return written('db', value);
            case 'knee': return written('q', value) + THIN + 'dB';
            case 'ratio': return written('q', value) + THIN + ':' + THIN + '1';
            case 'attack': case 'release': case 'echoTime': return written('sec', value);
            default: return written('pct', value);
        }
    }

    // Meter ballistics in dB: rises at once, falls FALL_DB per second, the peak mark holds HOLD_MS.
    // Returns the two positions on the shared scale.
    function ballistics() {
        let shown = -120, held = -120, since = 0;
        return (gain, time, dt) => {
            const target = gain > 0 ? 20 * Math.log10(gain) : -120;
            shown = Math.max(target, shown - FALL_DB * dt);
            if (target >= held) { held = target; since = time; }
            else if (time - since > HOLD_MS) held = Math.max(shown, held - FALL_DB * dt);
            return [dbPosition(shown), dbPosition(held)];
        };
    }
    // The left/right meter pair inside `box`; it writes only what changed.
    function stereoMeter(box) {
        const sides = ['left', 'right'].map(name => ({ name, element: box.querySelector('[data-side=' + name + ']'), follow: ballistics(), written: '' }));
        return (reading, time, dt) => {
            for (const side of sides) {
                // In steps of 1/64, about one LED segment: restyling a meter is the dearest part of a frame.
                const [level, peak] = side.follow(reading[side.name], time, dt).map(position => Math.round(position * 64) / 64);
                const written = level.toFixed(3) + '/' + peak.toFixed(3);
                if (written === side.written || !side.element) continue;
                side.written = written;
                side.element.style.setProperty('--ss-level', level.toFixed(3));
                side.element.style.setProperty('--ss-peak', peak.toFixed(3));
            }
        };
    }
    const meterPair = (dir = '') => ['left', 'right'].map(side => '<span class="ss-meter" data-side="' + side + '"' + dir + '></span>').join('');
    const scaleMarkup = () => '<span class="ss-mx-scale" aria-hidden="true">' +
        SCALE_DB.map(db => '<i style="--p:' + dbPosition(db).toFixed(4) + '">' + (db ? MINUS + -db : '0') + '</i>').join('') +
        '<i style="--p:0">∞</i></span>';

    const fxLabel = (app, type) => app.tr(PLAIN_FX.includes(type) ? type : 'fx_' + type);

    function knobMarkup(app, hook, key, label, [min, max, step], value, fallback, name, size = 's') {
        const { esc } = app, text = formatValue(key, value);
        return '<label class="ss-mx-knob"><span class="ss-eng">' + esc(label) + '</span><input ' + hook + ' type="range" data-ss-kind="knob" data-ss-size="' + size + '" data-ss-default="' + fallback + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" aria-label="' + esc(name) + '" aria-valuetext="' + esc(text) + '"><output class="ss-val">' + esc(text) + '</output></label>';
    }

    // The parts shared by a strip and the laid-flat channel.
    function parts(app, t, size = 's') {
        const { tr, esc, icon } = app, id = esc(t.id), index = app.project().tracks.indexOf(t);
        const instName = app.instLabel(t), inserts = Array.isArray(t.fx?.inserts) ? t.fx.inserts : [];
        const defaults = app.model.defaultParamsFor?.(t.instrument) || {};
        const trackIcon = window.SynthStudioEditor?.trackIcon?.(t) || 'sound';
        const send = key => knobMarkup(app, 'data-mix-param="' + id + ':' + key + '"', key, tr(key), [0, 1, 0.01], t.params[key] ?? 0, defaults[key] ?? 0, t.name + ' ' + tr(key), size);
        const key = (action, text, tone) => '<button type="button" class="ss-key is-mini is-icon"' + tone + ' data-mix-action="' + action + '" data-id="' + id + '" aria-pressed="' + !!t[action] + '" aria-label="' + esc(t.name + ' ' + tr(action)) + '" title="' + esc(tr(action)) + '">' + text + '</button>';
        const slots = Array.from({ length: app.model.MAX_INSERTS }, (_, slot) => {
            const insert = inserts[slot];
            if (insert) {
                const name = fxLabel(app, insert.type);
                return '<button type="button" class="ss-field ss-mx-slot" data-open-track-fx="' + id + '" data-fx-index="' + slot + '" aria-label="' + esc(t.name + ' · ' + name) + '" title="' + esc(name + ' · ' + tr('mix_open_fx')) + '"><i class="ss-led is-lit" aria-hidden="true"></i><span data-truncate>' + esc(name) + '</span></button>';
            }
            return '<button type="button" class="ss-field ss-mx-slot is-empty" data-mix-add-fx="' + id + '" data-fx-index="' + slot + '" aria-label="' + esc(t.name + ' ' + tr('fx_add')) + '" title="' + esc(tr('fx_add')) + '">' + icon('plus', 12) + '</button>';
        }).join('');
        const volume = formatValue('volume', t.volume);
        return {
            style: '--ss-track-color:' + app.trackColor(index),
            title: '<button type="button" class="ss-mx-plate" data-mix-select="' + id + '" title="' + esc(t.name + ' · ' + instName) + '">' + icon(trackIcon, 16) +
                '<strong data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</strong><small data-truncate title="' + esc(instName) + '">' + esc(instName) + '</small></button>',
            slots: '<div class="ss-mx-slots" role="group" aria-label="' + esc(t.name + ' ' + tr('fx_chain')) + '">' + slots + '</div>',
            sends: '<div class="ss-mx-sends">' + send('reverb') + send('delay') + '</div>',
            pan: '<div class="ss-mx-pan">' + knobMarkup(app, 'data-mix-param="' + id + ':pan"', 'pan', tr('pan'), [-1, 1, 0.01], t.pan, 0, t.name + ' ' + tr('pan'), size) + '</div>',
            mute: key('mute', 'M', ' data-tone="amber"'),
            solo: key('solo', 'S', ''),
            fader: kind => '<input type="range" min="0" max="1" step="0.005" value="' + faderPosition(t.volume).toFixed(3) + '" data-mix-volume="' + id + '" data-ss-kind="' + kind + '" data-ss-default="1" aria-label="' + esc(t.name + ' ' + tr('volume')) + '" aria-valuetext="' + esc(volume) + '">',
            readout: '<output class="ss-lcd ss-mx-db" data-mix-reset="' + id + '" title="' + esc(tr('mix_reset_hint')) + '">' + esc(volume) + '</output>'
        };
    }

    // Selected, and silent by its own mute or by another track's solo.
    function stripClasses(app, t, selected) {
        const solo = app.project().tracks.some(item => item.solo);
        return (selected ? ' is-selected' : '') + (t.mute || (solo && !t.solo) ? ' is-silent' : '');
    }

    function strip(app, t, selectedId) {
        const p = parts(app, t);
        return '<div class="ss-mix-strip ss-plate' + stripClasses(app, t, t.id === selectedId) + '" data-strip="' + app.esc(t.id) + '" style="' + p.style + '">' +
            p.title + p.slots + p.sends + p.pan + '<div class="ss-mx-ms">' + p.mute + p.solo + '</div>' +
            '<label class="ss-mx-fader">' + scaleMarkup() + p.fader('vfader') + '<span class="ss-mx-meters" aria-hidden="true">' + meterPair() + '</span>' + p.readout + '</label></div>';
    }

    const FOCUS_HOOKS = ['data-mix-select', 'data-mix-action', 'data-mix-add-fx', 'data-open-track-fx', 'data-mix-param', 'data-mix-volume', 'data-rail-add', 'data-master-param', 'data-master-select', 'data-master-clip'];
    // A selector that finds the same control again after its panel was drawn anew.
    function focusKey(element) {
        const hook = FOCUS_HOOKS.find(name => element?.hasAttribute?.(name));
        if (!hook) return '';
        let selector = '[' + hook + '="' + CSS.escape(element.getAttribute(hook)) + '"]';
        for (const extra of ['data-id', 'data-fx-index']) if (element.hasAttribute(extra)) selector += '[' + extra + '="' + CSS.escape(element.getAttribute(extra)) + '"]';
        return selector;
    }
    const focusedIn = host => host.contains(document.activeElement) ? focusKey(document.activeElement) : '';
    const refocus = (host, selector) => { if (selector) host.querySelector(selector)?.focus({ preventScroll: true }); };

    // The channel of the selected track laid flat (the dock's Channel tab).
    function channel(app, host) {
        const t = app.track(), { esc, tr } = app, focused = focusedIn(host);
        if (!t) {
            host.innerHTML = '<div class="ss-empty ss-mx-empty">' + app.icon('mixer', 34) + '<p>' + esc(tr('inspector_hint')) + '</p></div>';
            host.ssMeter = null;
            return;
        }
        const p = parts(app, t, 'm');
        const arm = '<button type="button" class="ss-key is-mini is-icon" data-tone="red" data-mix-select="' + esc(t.id) + '" aria-pressed="true" aria-label="' + esc(t.name + ' ' + tr('arm')) + '" title="' + esc(tr('arm')) + '"><i class="ss-mx-arm" aria-hidden="true"></i></button>';
        host.innerHTML = '<div class="ss-channel ss-mx-channel"><div class="ss-mix-strip ss-plate is-flat' + stripClasses(app, t, false) + '" data-strip="' + esc(t.id) + '" style="' + p.style + '">' +
            p.title + p.slots + p.sends + p.pan + '<div class="ss-mx-ms">' + p.mute + p.solo + arm + '</div>' +
            '<label class="ss-mx-hfader"><span class="ss-eng">' + esc(tr('volume')) + '</span><span class="ss-mx-travel">' + p.fader('hfader') +
            '<span class="ss-mx-meters" aria-hidden="true">' + meterPair(' data-dir="h"') + '</span>' + scaleMarkup() + '</span>' + p.readout + '</label></div></div>';
        if (app.blocked()) host.querySelectorAll('input,button:not([data-mix-select])').forEach(el => el.disabled = true);
        app.upgrade(host);
        host.ssMeter = { id: t.id, paint: stereoMeter(host.querySelector('.ss-mx-meters')) };
        // One job per host, for as long as the window lives.
        host.ssTicker ||= app.ticker.add(({ time, dt }) => {
            const meter = host.ssMeter;
            if (meter) meter.paint(app.audio.trackLevel(meter.id), time, dt);
        }, { root: host });
        refocus(host, focused);
    }

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M } = app, K = window.SynthStudioCurves;
        const panel = find('[data-master-panel]');
        const defaults = () => M.MASTER_DEFAULTS || {};
        let lastPress = { key: '', time: 0 };
        let meters = [], view = { from: 0, to: Infinity }, shownSelection = '', stripsJob = null;
        let clipped = false, masterMeter = null, reduction = '', addMenu = null, eqDrag = null;

        const addKey = (cls, body) => '<button type="button" class="' + cls + '" data-rail-add aria-label="' + esc(tr('add_track')) + '" title="' + esc(tr('add_track')) + '"' + (app.blocked() ? ' disabled' : '') + '>' + body + '</button>';

        function paintStrips({ time, dt }) {
            // Strips scrolled out of sight are neither read nor restyled.
            for (const meter of meters) if (meter.left < view.to && meter.right > view.from) meter.paint(app.audio.trackLevel(meter.id), time, dt);
        }

        function renderStrips() {
            const host = app.mixerHost();
            if (!host) return;
            // The host exists only once the workspace is built, which happens after this module.
            stripsJob ||= app.ticker.add(paintStrips, { root: host });
            meters = [];
            // Strips exist only while the mixer is on screen, so their hooks never shadow the dock's channel.
            if (app.currentPanel() !== 'mix') { host.textContent = ''; shownSelection = ''; return; }
            const p = app.project(), selectedId = app.track()?.id || '', focused = focusedIn(host);
            const scrolled = host.querySelector('.ss-mix-channels')?.scrollLeft || 0;
            if (!p.tracks.length) {
                host.innerHTML = '<div class="ss-mixer-empty ss-plate is-rack ss-empty">' + icon('mixer', 34) + '<strong>' + esc(tr('mixer_channels')) + '</strong><p>' + esc(tr('mix_empty')) + '</p>' +
                    addKey('ss-key', icon('plus', 14) + '<span>' + esc(tr('add_track')) + '</span>') + '</div>';
                refocus(host, focused);
                return;
            }
            host.innerHTML = '<div class="ss-mix-channels" role="group" aria-label="' + esc(tr('mixer_channels')) + '">' +
                p.tracks.map(t => strip(app, t, selectedId)).join('') +
                '<div class="ss-mx-add ss-plate">' + addKey('ss-key is-icon', icon('plus', 16)) + '<span class="ss-eng" aria-hidden="true">' + esc(tr('track')) + '</span></div>' +
                '<div class="ss-mx-rest" aria-hidden="true"><i class="ss-plate is-rack"><b class="ss-eng">Synth Studio</b></i></div></div>';
            if (app.blocked()) host.querySelectorAll('.ss-mix-strip :is(input,button:not([data-mix-select]))').forEach(el => el.disabled = true);
            app.upgrade(host);
            meters = [...host.querySelectorAll('[data-strip]')].map(element => ({ id: element.dataset.strip, element, left: 0, right: 0, paint: stereoMeter(element) }));
            const channels = host.querySelector('.ss-mix-channels');
            fit.disconnect();
            measure(channels);
            fit.observe(channels);
            channels.scrollLeft = scrolled;
            channels.addEventListener('scroll', () => look(channels), { passive: true });
            look(channels);
            if (selectedId !== shownSelection) reveal(selectedId);
            shownSelection = selectedId;
            refocus(host, focused);
        }

        // The height of the columns (see .ss-mix-channels in the stylesheet) and the place of the strips, which share the width.
        function measure(channels) {
            if (channels.clientHeight) channels.style.setProperty('--ss-mx-h', channels.clientHeight + 'px');
            for (const meter of meters) { meter.left = meter.element.offsetLeft; meter.right = meter.left + meter.element.offsetWidth; }
            look(channels);
        }
        // The part of the deck in sight, in the strips' own offsets.
        function look(channels) {
            const base = channels.firstElementChild?.offsetLeft || 0;
            view = { from: base + channels.scrollLeft, to: base + channels.scrollLeft + (channels.clientWidth || Infinity) };
        }
        const fit = new ResizeObserver(entries => entries.forEach(entry => measure(entry.target)));

        // Scrolls the strip into the visible part, clear of the sticky "add track" column.
        function reveal(id) {
            const channels = app.mixerHost()?.querySelector('.ss-mix-channels'), element = channels?.querySelector('[data-strip="' + CSS.escape(id) + '"]');
            if (!element || !channels.clientWidth) return;
            const left = element.getBoundingClientRect().left - channels.getBoundingClientRect().left + channels.scrollLeft;
            const right = left + element.offsetWidth + (channels.querySelector('.ss-mx-add')?.offsetWidth || 0) + 8;
            if (left < channels.scrollLeft) channels.scrollLeft = left;
            else if (right > channels.scrollLeft + channels.clientWidth) channels.scrollLeft = right - channels.clientWidth;
        }

        // Marks the selected strip without drawing the deck again.
        function select() {
            const id = app.track()?.id || '';
            app.mixerHost()?.querySelectorAll('[data-strip]').forEach(el => el.classList.toggle('is-selected', el.dataset.strip === id));
            if (id !== shownSelection) reveal(id);
            shownSelection = id;
        }

        function field(m, key, size = 's', text) {
            const [label, ...range] = MASTER_FIELDS[key];
            const value = Number(m[key] ?? defaults()[key] ?? 0);
            return knobMarkup(app, 'data-master-param="' + key + '"', key, text || tr(label), range, value, defaults()[key] ?? 0, tr(label), size);
        }
        const plate = (kind, title, note, body) => '<section class="ss-master-group ss-plate ss-mx-' + kind + '"><header class="ss-plate-head"><h4>' + esc(title) + '</h4>' + note + '</header>' + body + '</section>';

        function output(m) {
            const hero = field(m, 'volume', 'l').replace('class="ss-mx-knob"', 'class="ss-mx-knob ss-master-hero"').replace('class="ss-val"', 'class="ss-lcd ss-mx-db"');
            return plate('output', tr('fx_output'), '<span class="ss-plate-note">' + esc(tr('fx_master')) + '</span>',
                '<div class="ss-mx-output-body">' + hero +
                '<div class="ss-mx-master-meter">' + scaleMarkup() +
                '<span class="ss-mx-meters" data-led-meter role="img" aria-label="' + esc(tr('master_level')) + '">' + meterPair() + '</span>' +
                '<span class="ss-mx-sides ss-eng" aria-hidden="true"><i>L</i><i>R</i></span></div>' +
                '<div class="ss-mx-output-side">' + field(m, 'width', 'm') +
                '<button type="button" class="ss-key is-small ss-mx-clip' + (clipped ? ' is-clipped' : '') + '" data-master-clip title="' + esc(tr('mix_clip_reset')) + '"><i class="ss-led' + (clipped ? ' is-lit' : '') + '" data-tone="red" aria-hidden="true"></i><span>' + esc(tr('mix_clip')) + '</span></button></div></div>');
        }
        function equalizer(m) {
            const handles = EQ_HANDLES.map(([key, hz]) => '<i class="ss-mx-handle" data-eq-handle="' + key + '" style="--x:' + freqPosition(hz).toFixed(4) + '" aria-hidden="true" title="' + esc(tr(MASTER_FIELDS[key][0])) + '"></i>').join('');
            const marks = [[100, '100'], [1000, '1k'], [10000, '10k']].map(([hz, text]) => '<small style="--x:' + freqPosition(hz).toFixed(4) + '">' + text + '</small>').join('');
            return plate('eq', tr('fx_eq3'), '', '<div class="ss-glass ss-mx-screen">' + K.eqMarkup(esc(tr('eq_curve'))) + handles + marks + '</div>' +
                '<div class="ss-mx-row3">' + field(m, 'low') + field(m, 'mid') + field(m, 'high') + '</div>');
        }
        function compressor(m) {
            const graph = '<div class="ss-mx-transfer"><div class="ss-glass ss-mx-screen"><svg viewBox="0 0 60 60" preserveAspectRatio="none" role="img" aria-label="' + esc(tr('mix_transfer')) + '">' +
                '<path class="ss-mx-unity" d="M0 60 60 0"/><path class="ss-mx-threshold" data-threshold-mark d=""/><path class="ss-mx-curve" data-transfer d=""/></svg></div>' +
                '<div class="ss-mx-gr" title="' + esc(tr('mix_reduction')) + '"><span class="ss-meter" data-reduction aria-hidden="true"></span></div>' +
                '<span class="ss-eng">' + esc(tr('mix_gr')) + '</span><output class="ss-val" data-reduction-value aria-label="' + esc(tr('mix_reduction')) + '">' + written('db', 0) + '</output></div>';
            return plate('comp', tr('fx_compressor'), '', '<div class="ss-mx-comp-body">' + graph + '<div class="ss-mx-comp-knobs">' +
                ['threshold', 'ratio', 'knee', 'attack', 'release'].map(key => field(m, key)).join('') + '</div></div>');
        }
        function sends(m) {
            const sync = String(m.echoSync ?? '1/8');
            const options = Object.keys(ECHO_BEATS).map(value => '<option value="' + value + '"' + (value === sync ? ' selected' : '') + '>' + esc(value === 'off' ? tr('fx_off') : value) + '</option>').join('');
            const select = '<label class="ss-mx-sync"><span class="ss-eng">' + esc(tr('fx_echo_sync')) + '</span><select class="ss-field" data-master-select="echoSync" aria-label="' + esc(tr('fx_echo_sync')) + '">' + options + '</select></label>';
            const caption = key => '<span class="ss-mx-caption ss-eng" aria-hidden="true"><b>' + esc(tr(key)) + '</b></span>';
            return plate('send', tr('mix_reverb_echo'), select, '<div class="ss-mx-row4">' + caption('reverb') + caption('delay') +
                field(m, 'plateSize', 's', tr('fx_size')) + field(m, 'plateDecay', 's', tr('fx_decay')) + field(m, 'echoTime', 's', tr('fx_time')) + field(m, 'echoFeedback', 's', tr('fx_feedback')) + '</div>');
        }

        function renderMaster() {
            if (!panel) return;
            const m = { ...defaults(), ...(app.project().master || {}) }, focused = focusedIn(panel);
            const scrolled = panel.scrollTop;
            panel.innerHTML = '<div class="ss-master-head ss-drawer-head"><h3 class="ss-eng">' + esc(tr('fx_master')) + '</h3><button type="button" class="ss-key is-icon is-small ss-master-close" data-action="master" aria-label="' + esc(tr('close_editor')) + '" title="' + esc(tr('close_editor')) + '">' + icon('close', 14) + '</button></div>' +
                '<div class="ss-master-groups">' + output(m) + equalizer(m) + compressor(m) + sends(m) + '</div>';
            if (app.blocked()) panel.querySelectorAll('input,select').forEach(el => el.disabled = true);
            app.upgrade(panel);
            masterMeter = stereoMeter(panel.querySelector('[data-led-meter]'));
            reduction = '';
            paintEq();
            paintTransfer();
            paintSync();
            panel.scrollTop = scrolled;
            refocus(panel, focused);
        }

        const input = key => panel.querySelector('[data-master-param=' + key + ']');
        const number = key => Number(input(key)?.value) || 0;

        function paintEq() {
            const svg = panel?.querySelector('[data-curve=eq]');
            if (!svg) return;
            K.paintEq(svg, number('low'), number('mid'), number('high'));
            for (const [key] of EQ_HANDLES) panel.querySelector('[data-eq-handle=' + key + ']').style.setProperty('--y', (0.5 - number(key) / (2 * EQ_SPAN)).toFixed(4));
        }
        // The static curve of the DynamicsCompressorNode over -60..0 dB: unity below the threshold, a soft knee
        // above it, then the ratio.
        function paintTransfer() {
            const path = panel?.querySelector('[data-transfer]');
            if (!path) return;
            const threshold = number('threshold'), knee = number('knee'), slope = 1 / Math.max(1, number('ratio')) - 1;
            const out = level => {
                const over = level - threshold;
                if (over <= 0) return level;
                if (over < knee) return level + slope * over * over / (2 * knee);
                return level + slope * (over - knee / 2);
            };
            let line = '';
            for (let level = -60; level <= 0; level++) line += (line ? 'L' : 'M') + (level + 60) + ' ' + (-out(level)).toFixed(2);
            path.setAttribute('d', line);
            panel.querySelector('[data-threshold-mark]').setAttribute('d', 'M' + (threshold + 60) + ' 0V60');
        }
        // With echo sync on, the tempo sets the echo time: the knob rests and shows the time in use.
        function paintSync() {
            const beats = ECHO_BEATS[panel?.querySelector('[data-master-select]')?.value] || 0;
            const time = input('echoTime');
            if (!time) return;
            time.disabled = app.blocked() || beats > 0;
            const label = time.closest('label');
            label.querySelector('output').textContent = written('sec', beats ? beats * 60 / app.project().tempo : Number(time.value));
            label.title = beats ? tr('mix_synced') : '';
        }
        const scheduleShapes = K.scheduler(() => { paintEq(); paintTransfer(); });

        function setClipped(value) {
            clipped = value;
            const key = panel.querySelector('[data-master-clip]');
            key?.classList.toggle('is-clipped', value);
            key?.querySelector('.ss-led').classList.toggle('is-lit', value);
        }

        if (panel) {
            app.ticker.add(({ time, dt }) => {
                if (!masterMeter) return;
                const reading = app.audio.stereo();
                masterMeter(reading, time, dt);
                if (!clipped && Math.max(reading.left, reading.right) >= CLIP_AT) setClipped(true);
                const down = Math.max(0, -(app.audio.reduction?.() || 0)), shown = written('db', -down);
                if (shown === reduction) return;
                reduction = shown;
                const bar = panel.querySelector('[data-reduction]'), level = Math.min(1, down / 24).toFixed(3);
                bar.style.setProperty('--ss-level', level);
                bar.style.setProperty('--ss-peak', level);
                panel.querySelector('[data-reduction-value]').textContent = shown;
            }, { root: panel });
        }

        function closeAddMenu() {
            if (!addMenu) return;
            addMenu.abort.abort();
            addMenu.element.remove();
            addMenu = null;
        }
        // The effects an empty slot can take.
        function openAddMenu(button) {
            const trackId = button.dataset.mixAddFx, abort = new AbortController();
            const element = document.createElement('div');
            element.className = 'ss-menu ss-mx-fx-menu';
            element.setAttribute('role', 'menu');
            element.setAttribute('aria-label', tr('fx_add'));
            element.innerHTML = M.FX_TYPES.map(type => '<button type="button" role="menuitem" data-mix-fx="' + esc(type.id) + '">' + esc(fxLabel(app, type.id)) + '</button>').join('');
            root.append(element);
            const menu = window.SynthStudioShell.menu(button, element, { signal: abort.signal });
            addMenu = { button, element, abort };
            element.addEventListener('click', event => {
                const item = event.target.closest('[data-mix-fx]');
                if (!item) return;
                const host = button.closest('[data-work-panel], [data-dock-panel]');
                closeAddMenu();
                app.selectTrack(trackId);
                app.fx.add(item.dataset.mixFx);
                // The panel was drawn again: the focus goes to the slot that now holds the effect.
                const filled = host.querySelectorAll('[data-open-track-fx="' + CSS.escape(trackId) + '"]');
                filled[filled.length - 1]?.focus({ preventScroll: true });
            }, { signal: abort.signal });
            menu.open();
        }

        // Shows the effect of a slot in the Sound view, which the frame opens with the same click.
        function showInsert(index) {
            requestAnimationFrame(() => {
                const slot = root.querySelector('[data-fx-slot="' + index + '"]');
                slot?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                slot?.querySelector('select,input,button')?.focus({ preventScroll: true });
            });
        }

        // The read-out and the pictures that follow a control while it moves.
        function follow(el) {
            const key = el.dataset.masterParam || (el.dataset.mixParam ? el.dataset.mixParam.split(':')[1] : el.dataset.mixVolume ? 'volume' : '');
            if (!key) return;
            const text = formatValue(key, el.dataset.mixVolume ? faderGain(el.value) : el.value);
            el.setAttribute('aria-valuetext', text);
            const out = el.closest('label')?.querySelector('output');
            if (out) out.textContent = text;
            if (el.dataset.masterParam) scheduleShapes();
        }
        function reset(el) {
            if (!el || el.disabled) return;
            el.value = el.dataset.ssDefault;
            window.SynthStudioControls.sync(el.parentElement);
            follow(el);
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }

        root.addEventListener('click', e => {
            const target = e.target.closest('button');
            if (!target) return;
            if (target.dataset.mixSelect) { app.selectTrack(target.dataset.mixSelect); select(); }
            else if (target.dataset.mixAction) app.toggleTrack(target.dataset.id, target.dataset.mixAction);
            else if (target.dataset.mixAddFx) {
                // Once made, the menu's own button listener opens and closes it.
                if (addMenu?.button !== target) { closeAddMenu(); openAddMenu(target); }
            } else if (target.dataset.openTrackFx && target.dataset.fxIndex !== undefined) showInsert(target.dataset.fxIndex);
            else if (target.hasAttribute('data-master-clip')) setClipped(false);
        }, { signal });
        root.addEventListener('dblclick', e => {
            const readout = e.target.closest('[data-mix-reset]');
            if (readout) { e.preventDefault(); reset(readout.closest('label').querySelector('input')); return; }
        }, { signal });
        root.addEventListener('keydown', e => {
            const el = e.target;
            if ((e.key === 'Delete' || e.key === 'Backspace') && (el.dataset?.mixVolume || el.dataset?.mixParam || el.dataset?.masterParam)) {
                e.preventDefault(); e.stopPropagation();
                reset(el);
            }
        }, { signal });
        // On the window, so that it runs after the preview of synth-studio-params.js wrote its plain number.
        window.addEventListener('input', e => { if (root.contains(e.target)) follow(e.target); }, { signal });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.hasAttribute('data-master-select')) app.mutate(p => { p.master = { ...(p.master || {}), [el.dataset.masterSelect]: el.value }; }, 'mix');
        }, { signal });

        // Dragging a handle of the EQ moves its band: the same gesture, and the same undo step, as its knob.
        root.addEventListener('pointerdown', e => {
            const handle = e.target.closest('[data-eq-handle]');
            const el = handle && input(handle.dataset.eqHandle);
            if (!el || el.disabled || e.button !== 0) return;
            e.preventDefault();
            // The second press of a double click resets the band. No dblclick event is used: the panel may be
            // drawn again between the two presses, and the event would then miss the handle.
            const again = lastPress.key === handle.dataset.eqHandle && e.timeStamp - lastPress.time < 400;
            lastPress = again ? { key: '', time: 0 } : { key: handle.dataset.eqHandle, time: e.timeStamp };
            if (again) { reset(el); return; }
            try { handle.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer ids */ }
            el.focus({ preventScroll: true });
            eqDrag = { el, handle, y: e.clientY, value: Number(el.value), height: handle.parentElement.clientHeight };
            handle.classList.add('is-dragging');
            el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: e.pointerId }));
        }, { signal });
        root.addEventListener('pointermove', e => {
            if (!eqDrag) return;
            const delta = (eqDrag.y - e.clientY) / Math.max(1, eqDrag.height) * 2 * EQ_SPAN * (e.shiftKey ? 0.25 : 1);
            const next = window.SynthStudioControls.snap(eqDrag.value + delta, { min: -18, max: 18, step: 0.5 });
            if (next === Number(eqDrag.el.value)) return;
            eqDrag.el.value = next;
            window.SynthStudioControls.sync(eqDrag.el.parentElement);
            eqDrag.el.dispatchEvent(new Event('input', { bubbles: true }));
        }, { signal });
        const endEqDrag = () => {
            if (!eqDrag) return;
            const { el, handle } = eqDrag;
            eqDrag = null;
            handle.classList.remove('is-dragging');
            el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        window.addEventListener('pointerup', endEqDrag, { signal, capture: true });
        window.addEventListener('pointercancel', endEqDrag, { signal, capture: true });
        signal.addEventListener('abort', closeAddMenu, { once: true });

        return {
            render() { closeAddMenu(); renderStrips(); renderMaster(); },
            renderStrips,
            renderMaster,
            select,
            // Called while a master control is dragged.
            preview(key) { if (key !== 'volume') scheduleShapes(); },
            readout: (key, value) => formatValue(key, value),
            dispose() { closeAddMenu(); fit.disconnect(); }
        };
    }

    window.SynthStudioMixer = { create, channel, faderGain, faderPosition };
})();

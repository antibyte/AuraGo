(function () {
    'use strict';
    // The mixer view: channel strips and the master section, and one channel for the dock. Package F moved the
    // code here from synth-studio.js; package M owns it.
    const MASTER_GROUPS = [
        { label: 'fx_output', fields: [['volume', 'volume', 0, 1.5, 0.01], ['width', 'fx_width', 0, 2, 0.01]] },
        { label: 'fx_eq3', curve: 'eq', cols: 3, fields: [['low', 'fx_low', -18, 18, 0.5], ['mid', 'fx_mid', -18, 18, 0.5], ['high', 'fx_high', -18, 18, 0.5]] },
        { label: 'fx_compressor', cols: 3, fields: [['threshold', 'fx_threshold', -60, 0, 0.5], ['ratio', 'fx_ratio', 1, 20, 0.1], ['knee', 'fx_knee', 0, 40, 0.5], ['attack', 'attack', 0, 1, 0.001], ['release', 'release', 0, 1, 0.01]] },
        { label: 'fx_send', cols: 2, fields: [['plateSize', 'fx_size', 0, 1, 0.01], ['plateDecay', 'fx_decay', 0, 1, 0.01], ['echoTime', 'fx_time', 0.01, 2, 0.005], ['echoFeedback', 'fx_feedback', 0, 0.85, 0.01]], select: 'echoSync' }
    ];
    const ECHO_DIVISIONS = ['off', '1/4', '1/8', '1/8T', '1/16', '1/16T'];
    const readout = (key, value) => key === 'volume' ? window.SynthStudioCurves.formatDb(value) : Number(value).toFixed(2);

    function strip(app, t, index, selectedId) {
        const { tr, esc } = app, instName = app.instLabel(t);
        const fxCount = Array.isArray(t.fx?.inserts) ? t.fx.inserts.length : 0;
        const knob = (paramKey, labelKey, min, max, step, val) => '<label class="ss-mix-knob"><span>' + esc(tr(labelKey)) + '</span><input data-mix-param="' + esc(t.id + ':' + paramKey) + '" data-ss-kind="knob" data-ss-size="s" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" aria-label="' + esc(t.name + ' ' + tr(labelKey)) + '"><output>' + Number(val).toFixed(2) + '</output></label>';
        const toggle = (action, text, tone = '') => '<button type="button" class="ss-key is-mini is-icon"' + tone + ' data-mix-action="' + action + '" data-id="' + esc(t.id) + '" aria-pressed="' + !!t[action] + '" aria-label="' + esc(tr(action)) + '" title="' + esc(tr(action)) + '">' + text + '</button>';
        return '<div class="ss-mix-strip' + (t.id === selectedId ? ' is-selected' : '') + '" style="--ss-track-color:' + app.trackColor(index) + '">' +
            '<button type="button" class="ss-mix-title" data-mix-select="' + esc(t.id) + '" title="' + esc(t.name + ' · ' + instName) + '"><strong data-truncate>' + esc(t.name) + '</strong><small data-truncate>' + esc(instName) + '</small></button>' +
            '<div class="ss-mix-knobs">' +
            knob('pan', 'pan', -1, 1, 0.01, t.pan) +
            '<div class="ss-mix-sends">' + knob('reverb', 'reverb', 0, 1, 0.01, t.params.reverb) + knob('delay', 'delay', 0, 1, 0.01, t.params.delay) + '</div>' +
            '</div>' +
            '<button type="button" class="ss-chip ss-track-fx-badge' + (fxCount ? ' has-fx' : '') + '" data-open-track-fx="' + esc(t.id) + '">' + (fxCount ? fxCount + ' FX' : '+ FX') + '</button>' +
            '<div class="ss-mix-ms">' + toggle('mute', 'M', ' data-tone="amber"') + toggle('solo', 'S') + '</div>' +
            '<label class="ss-mix-fader"><input type="range" min="0" max="1" step=".01" value="' + t.volume + '" data-mix-volume="' + esc(t.id) + '" data-ss-kind="vfader" aria-label="' + esc(t.name + ' ' + tr('volume')) + '"><output>' + Number(t.volume).toFixed(2) + '</output></label>' +
            '</div>';
    }

    // The strip of the selected track (the dock's Channel tab).
    function channel(app, host) {
        const t = app.track();
        if (!t) {
            host.innerHTML = '<div class="ss-empty">' + app.icon('mixer', 24) + '<p>' + app.esc(app.tr('inspector_hint')) + '</p></div>';
            return;
        }
        host.innerHTML = '<div class="ss-channel">' + strip(app, t, app.project().tracks.indexOf(t), t.id) + '</div>';
        if (app.blocked()) host.querySelectorAll('input,button').forEach(el => el.disabled = true);
    }

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M } = app, K = window.SynthStudioCurves;

        function renderStrips() {
            const host = app.mixerHost();
            if (!host) return;
            const p = app.project(), selectedId = app.track()?.id || '';
            const add = '<button type="button" class="ss-key" data-rail-add' + (app.blocked() ? ' disabled' : '') + '>' + icon('plus', 14) + '<span>' + esc(tr('add_track')) + '</span></button>';
            if (!p.tracks.length) {
                host.innerHTML = '<div class="ss-mixer-empty ss-empty">' + icon('mixer', 34) + '<strong>' + esc(tr('mixer_channels')) + '</strong><p>' + esc(tr('inspector_hint')) + '</p>' + add + '</div>';
                return;
            }
            host.innerHTML = '<div class="ss-mix-deck">' +
                '<header class="ss-mix-head"><strong class="ss-eng">' + esc(tr('mixer_channels')) + ' (' + p.tracks.length + ')</strong>' + add + '</header>' +
                '<div class="ss-mix-channels">' + p.tracks.map((t, i) => strip(app, t, i, selectedId)).join('') + '</div></div>';
            if (app.blocked()) host.querySelectorAll('input,button').forEach(el => el.disabled = true);
        }

        function paintEq() {
            const panel = find('[data-master-panel]'), svg = panel?.querySelector('[data-curve=eq]'); if (!svg) return;
            const v = key => Number(panel.querySelector('[data-master-param=' + key + ']')?.value) || 0;
            K.paintEq(svg, v('low'), v('mid'), v('high'));
        }
        const scheduleEq = K.scheduler(paintEq);

        function renderMaster() {
            const panel = find('[data-master-panel]'); if (!panel) return;
            const defaults = M.MASTER_DEFAULTS || {}, m = { ...defaults, ...(app.project().master || {}) };
            const field = ([key, label, min, max, step]) => {
                const value = Number(m[key] ?? defaults[key] ?? 0), hero = key === 'volume';
                const body = '<label class="ss-parameter' + (hero ? ' ss-master-hero' : '') + '"><span>' + esc(tr(label)) + '</span><input data-master-param="' + key + '"' + (hero ? ' data-ss-size="l"' : ' data-ss-size="s"') + ' type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" aria-label="' + esc(tr(label)) + '"><output>' + readout(key, value) + '</output></label>';
                return hero ? '<div class="ss-master-hero-row">' + body + K.meterMarkup(esc(tr('master_level'))) + '</div>' : body;
            };
            const sync = String(m.echoSync ?? '1/8');
            const options = ECHO_DIVISIONS.map(value => '<option value="' + value + '"' + (value === sync ? ' selected' : '') + '>' + esc(value === 'off' ? tr('fx_off') : value) + '</option>').join('');
            panel.innerHTML = '<div class="ss-master-head ss-drawer-head"><h3>' + esc(tr('fx_master')) + '</h3><button type="button" class="ss-key is-icon is-small ss-master-close" data-action="master" aria-label="' + esc(tr('close_editor')) + '" title="' + esc(tr('close_editor')) + '">' + icon('close', 14) + '</button></div>' +
                '<div class="ss-master-groups">' +
                MASTER_GROUPS.map(group => {
                    const select = group.select ? ('<label class="ss-parameter ss-master-select"><span>' + esc(tr('fx_echo_sync')) + '</span><select class="ss-field" data-master-select="' + group.select + '" aria-label="' + esc(tr('fx_echo_sync')) + '">' + options + '</select></label>') : '';
                    return '<div class="ss-master-group"><h4>' + esc(tr(group.label)) + '</h4>' + (group.curve === 'eq' ? K.eqMarkup(esc(tr('eq_curve'))) : '') + '<div class="ss-master-fields" style="--ss-master-cols:' + (group.cols || 2) + '">' + group.fields.map(field).join('') + select + '</div></div>';
                }).join('') +
                '</div>';
            panel.querySelectorAll('input,select').forEach(el => el.disabled = app.blocked());
            paintEq();
        }

        // The LED meter beside the master knob.
        let lit = 0;
        const panel = find('[data-master-panel]');
        app.ticker.add(() => {
            const meter = panel.querySelector('[data-led-meter]');
            if (!meter) return;
            lit = K.meterFollow(lit, K.meterLit(app.audio.meter()));
            K.paintMeter(meter, Math.ceil(lit));
        }, { root: panel });

        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            if (target.dataset.mixSelect) app.selectTrack(target.dataset.mixSelect);
            else if (target.dataset.mixAction) app.toggleTrack(target.dataset.id, target.dataset.mixAction);
        }, { signal });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.hasAttribute('data-master-select')) app.mutate(p => { p.master = { ...(p.master || {}), [el.dataset.masterSelect]: el.value }; }, 'mix');
        }, { signal });

        return {
            render() { renderStrips(); renderMaster(); },
            renderStrips,
            renderMaster,
            // Called while a master control is dragged.
            preview(key) { if (['low', 'mid', 'high'].includes(key)) scheduleEq(); },
            readout,
            dispose() {}
        };
    }

    window.SynthStudioMixer = { create, channel };
})();

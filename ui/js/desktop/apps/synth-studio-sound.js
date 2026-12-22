(function () {
    'use strict';
    // The Sound view: track rail, inspector with FX chain and audition keys, the sound designer, and the quick sound
    // controls of the dock. Package F moved the code here from synth-studio.js; package S owns it.
    const FX_LABELS = { chorus: 'chorus', phaser: 'phaser', delay: 'delay', reverb: 'reverb', gate: 'gate', tremolo: 'fx_tremolo', flanger: 'fx_flanger', rotary: 'fx_rotary', bitcrush: 'fx_bitcrush', softclip: 'fx_softclip', eq3: 'fx_eq3', width: 'fx_width', cabinet: 'fx_cabinet', tape: 'fx_tape', autopan: 'fx_autopan', ringmod: 'fx_ringmod', shimmer: 'fx_shimmer', pingpong: 'fx_pingpong', wavefold: 'fx_wavefold', formant: 'fx_formant', resonator: 'fx_resonator', autofilter: 'fx_autofilter' };
    const FX_PARAM_LABELS = { mix: 'fx_mix', rate: 'fx_rate', depth: 'fx_depth', feedback: 'fx_feedback', amount: 'fx_amount', freq: 'fx_freq', low: 'fx_low', mid: 'fx_mid', high: 'fx_high', bits: 'fx_bits', time: 'fx_time', size: 'fx_size', decay: 'fx_decay', model: 'fx_model', tone: 'tone', drive: 'drive', resonance: 'resonance', shimmer: 'fx_shimmer_amt', spread: 'fx_spread', symmetry: 'fx_symmetry', vowel: 'fx_vowel' };
    const FX_CHAIN_PRESETS = {
        ethereal: [['chorus', { mix: 0.32, rate: 0.55, depth: 0.4 }], ['shimmer', { mix: 0.48, size: 0.82, decay: 0.8, shimmer: 0.68, tone: 0.7 }], ['pingpong', { mix: 0.28, time: 0.34, feedback: 0.44, spread: 0.9, tone: 0.55 }]],
        cyber_acid: [['wavefold', { mix: 0.62, drive: 0.58, symmetry: 0.68, tone: 0.6 }], ['autofilter', { mix: 0.8, rate: 2.4, depth: 0.72, freq: 760, resonance: 0.68 }], ['delay', { mix: 0.26, time: 0.24, feedback: 0.38, tone: 0.48 }]],
        talking: [['formant', { mix: 0.82, vowel: 0.3, resonance: 0.68, rate: 0.85, depth: 0.48 }], ['chorus', { mix: 0.34, rate: 0.6, depth: 0.42 }], ['pingpong', { mix: 0.28, time: 0.3, feedback: 0.4, spread: 0.85, tone: 0.6 }]],
        lofi: [['tape', { mix: 0.55, rate: 0.7, depth: 0.52, drive: 0.32, tone: 0.38 }], ['bitcrush', { mix: 0.32, bits: 8, tone: 0.42 }], ['reverb', { mix: 0.28, size: 0.45, decay: 0.55, tone: 0.45 }]],
        metallic: [['resonator', { mix: 0.55, freq: 260, feedback: 0.78, tone: 0.62 }], ['flanger', { mix: 0.38, rate: 0.28, depth: 0.5, feedback: 0.45, tone: 0.55 }], ['shimmer', { mix: 0.36, size: 0.65, decay: 0.7, shimmer: 0.52, tone: 0.68 }]],
        dub: [['autofilter', { mix: 0.65, rate: 0.45, depth: 0.58, freq: 680, resonance: 0.55 }], ['pingpong', { mix: 0.48, time: 0.375, feedback: 0.62, spread: 0.95, tone: 0.42 }], ['reverb', { mix: 0.32, size: 0.72, decay: 0.7, tone: 0.48 }]]
    };
    const OCTAVE_KEYS = [['C', 0, false], ['C♯', 1, true], ['D', 2, false], ['D♯', 3, true], ['E', 4, false], ['F', 5, false], ['F♯', 6, true], ['G', 7, false], ['G♯', 8, true], ['A', 9, false], ['A♯', 10, true], ['B', 11, false], ["C'", 12, false]];

    const instrumentSelect = (app, t, hook) => '<select class="ss-field" ' + hook + ' aria-label="' + app.esc(app.tr('instrument')) + '">' +
        app.instrumentOptions(t).map(i => '<option value="' + app.esc(i.id) + '"' + (i.id === t.instrument ? ' selected' : '') + '>' + app.esc(i.name) + '</option>').join('') + '</select>';
    const designKey = app => '<button type="button" class="ss-key ss-design-open" data-action="design">' + app.icon('sparkle', 14) + '<span>' + app.esc(app.tr('designer_open')) + '</span></button>';

    // Quick sound controls of the selected track (the dock's Sound tab).
    function quick(app, host) {
        const { tr, esc, icon } = app, t = app.track();
        if (!t) {
            host.innerHTML = '<div class="ss-quick-empty ss-empty">' + icon('sound', 24) + '<p>' + esc(tr('inspector_hint')) + '</p></div>';
            return;
        }
        const drum = app.isDrumTrack(t), audioTrack = app.isAudioTrack(t), speechTrack = app.isSpeechTrack(t), noSynth = audioTrack || speechTrack;
        const knob = (key, min, max, step, value) => '<label class="ss-parameter ss-quick-knob"><span>' + esc(tr(key)) + '</span><input data-quick-param="' + key + '" data-ss-kind="knob" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" aria-label="' + esc(tr(key)) + '"><output>' + Number(value).toFixed(2) + '</output></label>';
        const knobs = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] : [['tone', 0, 1, 0.01, t.params.tone], ['resonance', 0, 1, 0.01, t.params.resonance ?? 0], ['drive', 0, 1, 0.01, t.params.drive ?? 0]]), ['reverb', 0, 1, 0.01, t.params.reverb], ['delay', 0, 1, 0.01, t.params.delay]];
        const fxCount = Array.isArray(t.fx?.inserts) ? t.fx.inserts.length : 0;
        host.innerHTML = '<header class="ss-quick-head"><strong data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</strong>' +
            (audioTrack ? '' : speechTrack ? app.speechTag(t) : instrumentSelect(app, t, 'data-quick-instrument')) + '</header>' +
            '<div class="ss-quick-grid">' + knobs.map(k => knob(...k)).join('') + '</div>' +
            '<div class="ss-quick-actions"><button type="button" class="ss-key" data-action="inspector">' + icon('fx', 14) + '<span>' + esc(tr('fx_chain')) + ' (' + fxCount + ')</span></button>' +
            (!drum && !noSynth ? designKey(app) : '') +
            '</div>';
        host.querySelectorAll('input,select,button[data-action="design"]').forEach(el => el.disabled = app.blocked());
    }

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M } = app, D = window.SynthStudioDesigner;
        let designer = null, designerEditor = null, octave = 4;

        function renderRail() {
            const rail = app.soundRailHost();
            if (!rail) return;
            const p = app.project(), selected = app.track()?.id || '', off = app.blocked() ? ' disabled' : '';
            const toggle = (hook, t, key, text, on, tone = '') => '<button type="button" class="ss-key is-mini is-icon"' + tone + ' ' + hook + '="' + esc(t.id) + '" aria-pressed="' + on + '" aria-label="' + esc(tr(key)) + '" title="' + esc(tr(key)) + '"' + off + '>' + text + '</button>';
            rail.innerHTML = '<header class="ss-sound-rail-head"><h3 class="ss-eng">' + esc(tr('tracks')) + '</h3><button type="button" class="ss-key is-icon is-small" data-rail-add title="' + esc(tr('add_track')) + '" aria-label="' + esc(tr('add_track')) + '"' + off + '>' + icon('plus', 14) + '</button></header>' +
                '<div class="ss-sound-rail-list">' +
                (p.tracks.length ? p.tracks.map((t, i) => {
                    const instName = app.instLabel(t);
                    return '<div class="ss-rail-item' + (t.id === selected ? ' is-selected' : '') + '" style="--ss-track-color:' + app.trackColor(i) + '">' +
                        '<button type="button" class="ss-rail-select" data-rail-track="' + esc(t.id) + '"><strong data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</strong><small data-truncate title="' + esc(instName) + '">' + esc(instName) + '</small></button>' +
                        '<div class="ss-rail-actions">' + toggle('data-rail-mute', t, 'mute', 'M', !!t.mute, ' data-tone="amber"') + toggle('data-rail-solo', t, 'solo', 'S', !!t.solo) + '</div>' +
                        '</div>';
                }).join('') : '<p class="ss-muted">' + esc(tr('inspector_hint')) + '</p>') +
                '</div>';
        }

        function auditionDock(drum) {
            if (drum) {
                return '<footer class="ss-audition-dock is-drums"><div class="ss-mini-keys is-drums">' +
                    app.presets.drums.slice(0, 12).map(d => '<button type="button" class="ss-key ss-drum-pad" data-audition="' + d.drumNote + '" title="' + esc(d.name) + '"><span data-truncate>' + esc(d.name) + '</span></button>').join('') +
                    '</div></footer>';
            }
            const base = (octave + 1) * 12;
            const shift = (step, symbol) => '<button type="button" class="ss-key is-icon is-small" data-insp-oct="' + step + '" aria-label="' + esc(tr('audition_octave')) + ' ' + (step < 0 ? '−1' : '+1') + '">' + icon(symbol, 14) + '</button>';
            return '<footer class="ss-audition-dock"><div class="ss-octave-shift"><span class="ss-eng">' + esc(tr('audition_octave')) + '</span><div>' + shift(-1, 'minus') + '<output class="ss-val">C' + octave + '</output>' + shift(1, 'plus') + '</div></div><div class="ss-mini-keys">' +
                OCTAVE_KEYS.map(([name, offset, black]) => '<button type="button" class="ss-piano-key ' + (black ? 'ss-bkey is-black' : 'ss-wkey') + '" data-audition="' + Math.min(127, base + offset) + '" aria-label="' + esc(tr('preview') + ' ' + name) + '"><span>' + esc(name) + '</span></button>').join('') +
                '</div></footer>';
        }

        function renderInspector() {
            if (designer) { renderDesigner(); return; }
            designerEditor?.dispose(); designerEditor = null;
            const t = app.track(), pane = find('[data-inspector]');
            if (!t) {
                pane.innerHTML = '<div class="ss-inspector-empty ss-empty">' + icon('sound', 34) + '<strong>' + esc(tr('your_sound')) + '</strong><p>' + esc(tr('inspector_hint')) + '</p></div>';
                return;
            }
            const drum = app.isDrumTrack(t), audioTrack = app.isAudioTrack(t), speechTrack = app.isSpeechTrack(t), noSynth = audioTrack || speechTrack;
            const slider = (key, min, max, step, value) => '<label class="ss-parameter"><span>' + esc(tr(key)) + '</span><input data-param="' + key + '" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '" aria-label="' + esc(tr(key)) + '"><output>' + Number(value).toFixed(2) + '</output><button type="button" data-reset-param="' + key + '" title="' + esc(tr('reset')) + '">' + esc(tr('reset')) + '</button></label>';
            const sound = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] : [['tone', 0, 1, 0.01, t.params.tone], ['resonance', 0, 1, 0.01, t.params.resonance ?? 0], ['drive', 0, 1, 0.01, t.params.drive ?? 0], ['attack', 0, 2, 0.01, t.params.attack], ['release', 0.02, 3, 0.01, t.params.release]])];
            const sends = [['reverb', 0, 1, 0.01, t.params.reverb], ['delay', 0, 1, 0.01, t.params.delay]];
            const inserts = Array.isArray(t.fx?.inserts) ? t.fx.inserts : [];
            const slotKey = (hook, text, symbol, disabled) => '<button type="button" class="ss-key is-icon is-small" ' + hook + ' aria-label="' + esc(tr(text)) + '" title="' + esc(tr(text)) + '"' + (disabled ? ' disabled' : '') + '>' + icon(symbol, 14) + '</button>';
            const rack = inserts.map((ins, index) => {
                const def = M.FX_TYPES.find(x => x.id === ins.type); if (!def) return '';
                const rows = def.params.map(p => {
                    const label = FX_PARAM_LABELS[p.key] || p.key;
                    return '<label class="ss-parameter"><span>' + esc(tr(label)) + '</span><input data-fx-param="' + index + ':' + p.key + '" type="range" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + ins[p.key] + '" aria-label="' + esc(tr(label)) + '"><output>' + Number(ins[p.key]).toFixed(2) + '</output></label>';
                }).join('');
                return '<section class="ss-fx-slot" data-fx-slot="' + index + '" data-fx="' + esc(ins.type) + '"><header><select class="ss-field" data-fx-type="' + index + '" aria-label="' + esc(tr('fx_chain')) + '">' + M.FX_TYPES.map(x => '<option value="' + x.id + '"' + (x.id === ins.type ? ' selected' : '') + '>' + esc(tr(FX_LABELS[x.id] || x.id)) + '</option>').join('') + '</select>' +
                    slotKey('data-fx-move="' + index + ':-1"', 'fx_move_up', 'up', index === 0) + slotKey('data-fx-move="' + index + ':1"', 'fx_move_down', 'down', index === inserts.length - 1) + slotKey('data-fx-remove="' + index + '"', 'fx_remove', 'close', false) +
                    '</header><div class="ss-fx-params">' + rows + '</div></section>';
            }).join('');
            const fxPresetOpts = Object.keys(FX_CHAIN_PRESETS).map(pid => '<option value="' + pid + '">' + esc(tr('fx_preset_' + pid)) + '</option>').join('') + (inserts.length ? '<option value="clear">' + esc(tr('fx_preset_clear')) + '</option>' : '');

            pane.innerHTML = '<div class="ss-insp-shell">' +
                '<header class="ss-insp-head">' +
                '<input class="ss-field" data-track-name type="text" inputmode="text" enterkeyhint="done" maxlength="80" value="' + esc(t.name) + '" aria-label="' + esc(tr('name')) + '">' +
                (audioTrack ? '<span class="ss-insp-audio-tag">RB-338 Audio</span>' : speechTrack ? app.speechTag(t) : instrumentSelect(app, t, 'data-instrument')) +
                (!drum && !noSynth ? designKey(app) : '') +
                '<select data-fx-preset class="ss-field ss-fx-preset" aria-label="' + esc(tr('fx_presets')) + '"><option value="">' + esc(tr('fx_presets')) + '</option>' + fxPresetOpts + '</select>' +
                (inserts.length < M.MAX_INSERTS ? '<button type="button" data-fx-add class="ss-key ss-fx-add">' + icon('plus', 14) + '<span>' + esc(tr('fx_add')) + '</span></button>' : '') +
                '<button type="button" data-action="deleteTrack" class="ss-key is-icon is-danger ss-delete-track" title="' + esc(tr('delete_track')) + '" aria-label="' + esc(tr('delete_track')) + '">' + icon('trash', 16) + '</button>' +
                '</header>' +
                '<div class="ss-insp-grid">' +
                '<div class="ss-insp-left">' +
                '<section class="ss-insp-card ss-insp-sound"><h4>' + esc(tr('your_sound')) + '</h4><div class="ss-param-grid">' + sound.map(p => slider(...p)).join('') + '</div></section>' +
                '<section class="ss-insp-card ss-insp-sends"><h4>' + esc(tr('fx_send')) + '</h4><div class="ss-param-grid">' + sends.map(p => slider(...p)).join('') + '</div></section>' +
                '</div>' +
                '<section class="ss-insp-card ss-insp-fx"><h4>' + esc(tr('fx_chain')) + ' (' + inserts.length + '/' + M.MAX_INSERTS + ')</h4><div class="ss-fx-rack">' + (rack || '<div class="ss-fx-empty"><p class="ss-muted">' + esc(tr('fx_empty')) + '</p></div>') + '</div></section>' +
                '</div>' +
                (noSynth ? '' : auditionDock(drum)) +
                '</div>';

            pane.querySelectorAll('input,select,[data-reset-param],[data-action="deleteTrack"],[data-action="design"],[data-fx-add],[data-fx-remove]').forEach(el => el.disabled = app.blocked() && !app.liveEditable(el.dataset.param));
            if (app.blocked()) pane.querySelectorAll('[data-fx-move]').forEach(el => el.disabled = true);
        }

        function renderDesigner() {
            const pane = find('[data-inspector]');
            designerEditor?.dispose(); designerEditor = null;
            if (!designer || !D) { designer = null; renderInspector(); return; }
            try {
                designerEditor = D.createEditor({
                    host: pane, tr, esc, signal, state: designer, blocked: app.blocked,
                    onChange: () => { D.setPreview(designer.patch); if (designer.isUser) D.live(designer.sourceId, designer.patch); },
                    onPreview: pitch => { D.setPreview(designer.patch); app.audition(pitch, D.PREVIEW_ID); },
                    onAction: action => { designerAction(action).catch(app.fail); }
                });
            } catch (error) { designer = null; app.fail(error); renderInspector(); }
        }

        // Leaves the designer without redrawing (the caller redraws).
        function closeDesigner() {
            if (!designer) return;
            designer = null;
            D.setPreview(null);
        }

        function openDesigner(sourceId, applyTrackId) {
            if (!D || !sourceId || sourceId === 'user-preview') return;
            const base = D.describe(sourceId);
            if (!base.canEdit) { app.notice(tr('designer_drum_hint')); return; }
            designer = { sourceId, sourceName: base.name, name: base.name, isUser: base.isUser, patch: base.patch, base: JSON.parse(JSON.stringify(base.patch)), applyTrackId: applyTrackId || null };
            D.setPreview(designer.patch);
            if (app.currentPanel() !== 'sound') app.panel('sound');
            app.refresh();
        }

        async function designerAction(action) {
            const d = designer;
            if (!d || !D) return;
            if (action === 'close') { closeDesigner(); app.refresh(); return; }
            if (action === 'mutate' || action === 'randomize') {
                d.patch = action === 'mutate' ? D.mutatePatch(d.patch) : D.randomPatch();
                D.setPreview(d.patch); if (d.isUser) D.live(d.sourceId, d.patch);
                app.refresh(); app.audition(60, D.PREVIEW_ID); return;
            }
            if (app.blocked() && action !== 'reset') return;
            if (action === 'reset') { d.patch = D.normalize(d.base); d.name = d.isUser ? d.name : d.sourceName; D.setPreview(d.patch); if (d.isUser) D.live(d.sourceId, d.patch); app.refresh(); return; }
            if (action === 'save' && d.isUser) {
                const entry = D.update(d.sourceId, d.name || d.sourceName, d.patch);
                if (!entry) return;
                d.sourceName = entry.name; d.name = entry.name; d.base = JSON.parse(JSON.stringify(entry.patch)); d.patch = D.normalize(entry.patch);
                D.live(d.sourceId, d.patch); D.setPreview(d.patch);
                app.notice(tr('designer_saved')); app.refresh(); return;
            }
            if (action === 'saveAs') {
                let name = (d.name || d.sourceName || tr('designer')).slice(0, D.MAX_NAME);
                const answer = await app.prompt(tr('designer_prompt'), name);
                if (answer == null || !answer.trim()) return;
                name = answer.trim().slice(0, D.MAX_NAME);
                const entry = D.create(name, d.patch);
                if (!entry) { app.notice(tr('designer_full')); return; }
                d.sourceId = entry.id; d.sourceName = entry.name; d.name = entry.name; d.isUser = true; d.base = JSON.parse(JSON.stringify(entry.patch)); d.patch = D.normalize(entry.patch);
                if (d.applyTrackId) {
                    app.mutate(p => {
                        const t = p.tracks.find(x => x.id === d.applyTrackId);
                        if (t && !app.isDrumTrack(t)) { t.instrument = entry.id; t.params = M.defaultParamsFor(entry.id); }
                    });
                    app.notice(tr('designer_saved_track'));
                } else app.notice(tr('designer_saved'));
                D.setPreview(d.patch); app.refresh(); return;
            }
            if (action === 'remove') {
                if (!d.isUser) return;
                if (await app.confirm(tr('designer_delete'), tr('designer_delete_confirm')) === false) return;
                D.remove(d.sourceId); closeDesigner(); app.notice(tr('designer_deleted')); app.refresh();
            }
        }

        const inserts = fn => app.mutate(p => { const t = p.tracks.find(t => t.id === app.track()?.id); if (t) fn(t); }, 'mix');
        const fx = {
            add: (type = 'chorus') => inserts(t => { if (!t.fx) t.fx = { inserts: [] }; if (t.fx.inserts.length >= M.MAX_INSERTS) return; t.fx.inserts.push(M.insertSpec(type, type === 'chorus' ? { mix: 0.3 } : {})); }),
            move: (index, to) => inserts(t => { const list = t.fx?.inserts; if (!list || index < 0 || to < 0 || index >= list.length || to >= list.length) return; const [item] = list.splice(index, 1); list.splice(to, 0, item); }),
            remove: index => inserts(t => t.fx?.inserts?.splice(index, 1)),
            setType: (index, type) => inserts(t => { if (t.fx?.inserts?.[index]) t.fx.inserts[index] = M.insertSpec(type, {}); }),
            applyChain: id => {
                if (id === 'clear') inserts(t => { t.fx = { inserts: [] }; });
                else if (FX_CHAIN_PRESETS[id]) inserts(t => { t.fx = { inserts: FX_CHAIN_PRESETS[id].slice(0, M.MAX_INSERTS).map(([type, values]) => M.insertSpec(type, values)) }; });
            }
        };

        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            const data = target.dataset;
            if (data.resetParam) { const key = data.resetParam, t = app.track(); if (t) app.mutate(p => app.setParameter(p, { id: t.id, key, value: key === 'pan' ? 0 : M.defaultParamsFor(t.instrument)[key] }), 'mix'); }
            else if (data.inspOct) { octave = Math.max(1, Math.min(6, octave + Number(data.inspOct))); renderInspector(); app.upgrade(); }
            else if (data.railTrack) app.selectTrack(data.railTrack);
            else if (data.railMute) app.toggleTrack(data.railMute, 'mute');
            else if (data.railSolo) app.toggleTrack(data.railSolo, 'solo');
            // data-fx-add is a valueless marker; test with hasAttribute, never truthy dataset.
            else if (target.hasAttribute('data-fx-add')) fx.add();
            else if (data.fxMove) { const [at, step] = data.fxMove.split(':').map(Number); fx.move(at, at + step); }
            else if (data.fxRemove) fx.remove(Number(data.fxRemove));
            else if (data.audition) app.audition(Number(data.audition));
        }, { signal });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.hasAttribute('data-track-name')) app.mutate(p => { p.tracks.find(t => t.id === app.track().id).name = el.value; });
            if ((el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) && !app.isSpeechTrack(app.track()) && !String(el.value).startsWith('speech-')) app.mutate(p => { const t = p.tracks.find(t => t.id === app.track().id); t.instrument = el.value; if (M.defaultParamsFor) t.params = M.defaultParamsFor(el.value); });
            if (el.hasAttribute('data-fx-type')) fx.setType(Number(el.dataset.fxType), el.value);
            if (el.hasAttribute('data-fx-preset')) { const id = el.value; el.value = ''; fx.applyChain(id); }
        }, { signal });

        return {
            render() { renderRail(); renderInspector(); },
            renderRail,
            renderInspector,
            openDesigner,
            closeDesigner,
            // Closes the designer when it edits the sound of a track that goes away or has no synth.
            forgetTrack(id) { if (designer?.applyTrackId === id) closeDesigner(); },
            designing: () => !!designer,
            fx,
            dispose() { designerEditor?.dispose(); designerEditor = null; }
        };
    }

    window.SynthStudioSound = { create, quick };
})();

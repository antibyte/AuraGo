(function () {
    'use strict';
    // The Sound view: track list and preset browser (synth-studio-sound-browser.js), preset bar, one panel for the
    // sound of the selected track (the synth panel of synth-studio-designer.js or the panels of
    // synth-studio-sound-kinds.js), the FX rack (synth-studio-sound-rack.js), the piano (synth-studio-keyboard.js),
    // and the quick sound controls of the dock.
    const PIANO_LOW = 48, PIANO_HIGH = 84;

    const clone = value => JSON.parse(JSON.stringify(value));
    const instrumentSelect = (app, t, hook) => '<select class="ss-field" ' + hook + ' aria-label="' + app.esc(app.tr('instrument')) + '">' +
        app.instrumentOptions(t).map(i => '<option value="' + app.esc(i.id) + '"' + (i.id === t.instrument ? ' selected' : '') + '>' + app.esc(i.id === 'drums-kit' ? 'Synth Studio Kit' : i.name) + '</option>').join('') + '</select>';

    // Quick sound controls of the selected track (the dock's Sound tab).
    const QUICK = [['pan', -1, 1, 'pan'], ['tone', 0, 1, 'pct'], ['resonance', 0, 1, 'pct'], ['drive', 0, 1, 'pct'], ['attack', 0, 2, 'sec'], ['release', 0.02, 3, 'sec'], ['reverb', 0, 1, 'pct'], ['delay', 0, 1, 'pct']];
    const quickState = new WeakMap();
    function paintQuick(app, host) {
        const curves = window.SynthStudioCurves, t = app.track(), filter = host.querySelector('[data-curve="filter"]');
        if (!t || !filter) return;
        const now = key => Number(host.querySelector('[data-quick-param="' + key + '"]')?.value ?? t.params[key] ?? 0);
        const sound = curves.channelFilter(now('tone'), now('resonance'), app.presets.get(t.instrument)?.patch?.cutoff);
        curves.setPaths(filter, curves.responsePaths('lowpass', sound.hz, sound.q));
        curves.paintAdsr(host.querySelector('[data-curve="adsr"]'), now('attack'), 0.01, 1, now('release'));
    }
    function quick(app, host) {
        const { tr, esc, icon } = app, t = app.track(), curves = window.SynthStudioCurves;
        let state = quickState.get(host);
        if (!state) {
            quickState.set(host, state = { html: '' });
            host.addEventListener('input', () => paintQuick(app, host), { signal: app.signal });
            host.addEventListener('click', e => {
                const step = e.target.closest('[data-quick-step]');
                if (step) { stepInstrument(app, Number(step.dataset.quickStep)); return; }
                const open = e.target.closest('[data-quick-open]');
                if (open && app.track()) app.openSound(app.track().id);
            }, { signal: app.signal });
        }
        let html;
        if (!t) html = '<div class="ss-quick-empty ss-empty">' + icon('sound', 24) + '<p>' + esc(tr('inspector_hint')) + '</p></div>';
        else {
            const drum = app.isDrumTrack(t), audioTrack = app.isAudioTrack(t), speechTrack = app.isSpeechTrack(t), noSynth = audioTrack || speechTrack;
            const knobs = QUICK.filter(k => !noSynth || ['pan', 'reverb', 'delay'].includes(k[0])).map(([key, min, max, format]) => {
                const v = key === 'pan' ? t.pan : t.params[key] ?? 0, text = curves.format(format, v);
                return '<label class="ss-k"><span class="ss-eng">' + esc(tr(key)) + '</span><input data-quick-param="' + key + '" data-ss-kind="knob" data-ss-format="' + format + '" type="range" min="' + min + '" max="' + max + '" step="0.01" value="' + v + '" aria-label="' + esc(tr(key)) + '"><output class="ss-val">' + esc(text) + '</output></label>';
            }).join('');
            const fxCount = Array.isArray(t.fx?.inserts) ? t.fx.inserts.length : 0;
            const step = (direction, label, symbol) => '<button type="button" class="ss-key is-icon is-small" data-quick-step="' + direction + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(symbol, 14) + '</button>';
            html = '<header class="ss-quick-head">' + icon(window.SynthStudioSoundBrowser.trackIcon(app, t), 20) +
                '<strong data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</strong>' +
                (audioTrack ? '<span class="ss-quick-tag">RB-338 Audio</span>' : speechTrack ? app.speechTag(t) :
                    '<span class="ss-quick-inst">' + step(-1, tr('snd_prev'), 'left') + instrumentSelect(app, t, 'data-quick-instrument') + step(1, tr('snd_next'), 'right') +
                    '<button type="button" class="ss-key is-icon is-small" data-action="library" aria-label="' + esc(tr('library')) + '" title="' + esc(tr('library')) + '">' + icon('library', 14) + '</button></span>') +
                '</header>' +
                '<div class="ss-quick-grid">' + knobs + '</div>' +
                (noSynth ? '' : '<div class="ss-glass ss-disp ss-quick-display"><figure>' + curves.filterMarkup(esc(tr('filter_curve'))) + '<figcaption class="ss-disp-cap is-tl">' + esc(tr('grp_filter')) + '</figcaption></figure><figure>' + curves.adsrMarkup(esc(tr('env_shape'))) + '<figcaption class="ss-disp-cap is-tl">' + esc(tr('grp_envelope')) + '</figcaption></figure></div>') +
                '<div class="ss-quick-actions"><button type="button" class="ss-key is-small" data-quick-open>' + icon('sound', 14) + '<span>' + esc(tr('snd_open')) + '</span></button>' +
                '<button type="button" class="ss-key is-small" data-action="inspector">' + icon('fx', 14) + '<span>' + esc(tr('fx_chain')) + ' (' + fxCount + ')</span></button>' +
                (!drum && !noSynth ? '<button type="button" class="ss-key is-small ss-design-open" data-action="design">' + icon('sparkle', 14) + '<span>' + esc(tr('designer_open')) + '</span></button>' : '') +
                '</div>';
        }
        if (state.html !== html || !host.firstChild) { state.html = html; host.innerHTML = html; }
        host.querySelectorAll('input,select,[data-quick-step],button[data-action="design"]').forEach(el => el.disabled = app.blocked());
        paintQuick(app, host);
    }
    // The previous or next instrument of the track's own list (the dock).
    function stepInstrument(app, direction) {
        const t = app.track();
        if (!t || app.blocked()) return;
        const list = app.instrumentOptions(t).filter(i => !String(i.id).startsWith('speech-'));
        const at = list.findIndex(i => i.id === t.instrument);
        const next = list[(at + direction + list.length) % list.length];
        if (next) { app.applyInstrument(next.id); app.audition(app.presets.get(next.id)?.drumNote || 60, next.id); }
    }

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M, presets: P } = app, D = window.SynthStudioDesigner;
        const browser = window.SynthStudioSoundBrowser.create(app), rack = window.SynthStudioSoundRack.create(app), kinds = window.SynthStudioSoundKinds.create(app);
        // Drafts survive switching tracks: one per track and instrument. `pinned` is a user synth opened from the library.
        const drafts = new Map(), forced = new Set(), held = new Map(), written = new Map();
        let pinned = null, active = null, editor = null, piano = null, pane = null, rail = null;
        let octave = 4, holding = false, shownTrack = '', unticked = null, lit = new Set(), padNotes = new Map();

        function makeState(sourceId, applyTrackId) {
            const base = D.describe(sourceId);
            const patch = D.normalize(base.patch);
            return { sourceId, sourceName: base.name, name: base.name, isUser: base.isUser, patch, base: clone(patch), applyTrackId: applyTrackId || null };
        }
        const unsaved = state => !!state && (D.dirty(state) || state.name !== state.sourceName);
        function kindOf(t) {
            if (!t) return 'empty';
            if (app.isDrumTrack(t)) return 'drum';
            if (app.isAudioTrack(t)) return 'audio';
            if (app.isSpeechTrack(t)) return 'speech';
            return P.get(t.instrument)?.category === 'gm' && !forced.has(t.id) ? 'sample' : 'synth';
        }
        function draftOf(t) {
            const key = t.id + ':' + t.instrument;
            let state = drafts.get(key);
            // An untouched draft follows its source (a saved patch changed elsewhere).
            if (state && !unsaved(state) && JSON.stringify(D.compact(D.normalize(D.describe(t.instrument).patch || {}))) !== JSON.stringify(D.compact(state.base))) state = null;
            if (!state) drafts.set(key, state = makeState(t.instrument, t.id));
            return state;
        }
        // The instrument the piano and the computer keys play in this view while a draft differs from the track's sound.
        function liveTrack(t) {
            if (app.currentPanel() !== 'sound' || !active || (!pinned && (!unsaved(active) || active.isUser))) return t;
            D.setPreview(active.patch);
            return { ...t, instrument: D.PREVIEW_ID };
        }

        function mount() {
            const target = find('[data-inspector]');
            if (target !== pane) {
                pane = target;
                written.clear();
                pane.innerHTML = '<div class="ss-snd-bar ss-plate" data-snd-bar></div><div class="ss-snd-panel" data-snd-panel></div>' +
                    '<div class="ss-plate is-rack ss-snd-rack" data-snd-rack></div>' +
                    '<footer class="ss-audition-dock ss-snd-piano ss-plate" data-snd-piano><div class="ss-piano-tools">' +
                    '<span class="ss-eng">' + esc(tr('audition_octave')) + '</span><div class="ss-octave-shift">' + octaveKey(-1, 'minus') + '<output class="ss-val" data-snd-octave>C' + octave + '</output>' + octaveKey(1, 'plus') + '</div>' +
                    '<button type="button" class="ss-key is-small" data-piano-hold aria-pressed="false">' + icon('hold', 14) + '<span>' + esc(tr('snd_hold')) + '</span></button></div></footer>';
                piano?.dispose();
                // A finger needs wider keys: two octaves from the middle one instead of three.
                const coarse = window.matchMedia('(pointer: coarse)').matches;
                piano = window.SynthStudioKeyboard.create({
                    host: pane.querySelector('[data-snd-piano]'), low: coarse ? PIANO_LOW + 12 : PIANO_LOW, high: PIANO_HIGH,
                    labels: { group: tr('snd_keys'), key: name => tr('preview') + ' ' + name },
                    onDown: (midi, velocity) => app.noteOn(midi, velocity),
                    onUp: midi => app.noteOff(midi)
                });
                piano.octave(octave - 4);
                pane.addEventListener('click', onClick, { signal });
                pane.addEventListener('input', onInput, { signal });
                pane.addEventListener('pointerdown', onPad, { signal });
                kinds.drag(pane, signal);
            }
            const column = app.soundRailHost();
            if (column && column !== rail) {
                rail = column;
                browser.mount(rail);
                rail.addEventListener('click', e => { const button = e.target.closest('button'); if (button) browser.handle(button); }, { signal });
                rail.addEventListener('input', e => { if (e.target.hasAttribute('data-preset-search')) browser.filter(); }, { signal });
                const section = rail.closest('.ss-sound-workbench');
                if (section && !unticked) unticked = app.ticker.add(lights, { root: section });
            }
        }
        const octaveKey = (step, symbol) => '<button type="button" class="ss-key is-icon is-small" data-insp-oct="' + step + '" aria-label="' + esc(tr('audition_octave') + ' ' + (step < 0 ? '−1' : '+1')) + '" title="' + esc(tr('audition_octave') + ' ' + (step < 0 ? '−1' : '+1')) + '">' + icon(symbol, 14) + '</button>';

        function write(name, el, html) {
            if (written.get(name) === html && el.firstChild) return false;
            const focused = el.contains(document.activeElement) ? selectorOf(document.activeElement) : null;
            written.set(name, html);
            el.innerHTML = html;
            if (focused) el.querySelector(focused)?.focus({ preventScroll: true });
            return true;
        }
        function selectorOf(node) {
            const attribute = [...node.attributes].find(a => a.name.startsWith('data-') && !a.name.startsWith('data-ss'));
            return attribute ? '[' + attribute.name + (attribute.value ? '="' + CSS.escape(attribute.value) + '"' : '') + ']' : null;
        }

        function bar(t, kind) {
            const off = app.blocked() ? ' disabled' : '';
            const key = (hook, label, symbol, text, classes = '') => '<button type="button" class="ss-key is-small' + (text ? '' : ' is-icon') + classes + '" ' + hook + ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(symbol, 14) + (text ? '<span>' + esc(text) + '</span>' : '') + '</button>';
            const synth = kind === 'synth' || !!pinned, user = synth && active?.isUser;
            const category = P.get(t?.instrument)?.category;
            const tag = pinned ? tr('user') : kind === 'audio' || kind === 'drum' ? '' : category === 'gm' ? 'GM' : category ? app.libraryCategories().find(c => c.id === category)?.name || '' : '';
            const source = user ? '<input class="ss-preset-title" data-designer-name type="text" maxlength="' + D.MAX_NAME + '" value="' + esc(active.name) + '" aria-label="' + esc(tr('designer_name')) + '"' + off + '>'
                : kind === 'audio' ? '<span class="ss-preset-title">RB-338 Audio</span>'
                    : kind === 'speech' ? '<span class="ss-preset-title">' + app.speechTag(t) + '</span>' : '';
            const select = pinned || kind === 'audio' || kind === 'speech' ? '' : instrumentSelect(app, t, 'data-instrument');
            const step = (direction, label, symbol) => '<button type="button" class="ss-key is-icon is-small" data-snd-step="' + direction + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(symbol, 14) + '</button>';
            return (pinned ? key('data-designer-action="close"', tr('designer_close'), 'left', tr('designer_close'))
                : kind === 'audio' || kind === 'speech' ? '' : '<div class="ss-bar-steps">' + step(-1, tr('snd_prev'), 'left') + step(1, tr('snd_next'), 'right') + '</div>') +
                '<div class="ss-preset-glass ss-lcd' + (user ? ' is-user' : '') + '">' + source + select + '<span class="ss-preset-tag">' + esc(tag) + '</span></div>' +
                '<span class="ss-bar-state" data-snd-state role="status"></span>' +
                (synth ? '<div class="ss-bar-actions">' +
                    key('data-designer-action="mutate"', tr('designer_mutate'), 'mutate', tr('designer_mutate')) +
                    key('data-designer-action="randomize"', tr('designer_randomize'), 'dice', tr('designer_randomize')) +
                    key('data-designer-action="reset"', tr('designer_reset'), 'reset', tr('reset')) +
                    (user ? key('data-designer-action="save"', tr('save'), 'save', tr('save')) : '') +
                    key('data-designer-action="saveAs"', tr('designer_save_as'), 'saveas', tr('snd_save_as')) +
                    (user ? key('data-designer-action="remove"', tr('designer_delete'), 'trash', '', ' is-danger') : '') +
                    (pinned ? '' : key('data-action="design"', tr('designer_open'), 'sparkle', '', ' ss-design-open')) + '</div>' : '') +
                (t ? '<div class="ss-bar-track"><i class="ss-bar-chip" aria-hidden="true" style="--ss-track-color:' + app.trackColor(app.project().tracks.indexOf(t)) + '"></i>' +
                    '<input class="ss-field" data-track-name type="text" inputmode="text" enterkeyhint="done" maxlength="80" value="' + esc(t.name) + '" aria-label="' + esc(tr('name')) + '" title="' + esc(t.name) + '">' +
                    '<button type="button" data-action="deleteTrack" class="ss-key is-icon is-small is-danger ss-delete-track" title="' + esc(tr('delete_track')) + '" aria-label="' + esc(tr('delete_track')) + '">' + icon('trash', 14) + '</button></div>' : '');
        }
        // Marks a draft that is not saved: the status text, and which keys can act.
        function markDraft() {
            const state = pane?.querySelector('[data-snd-state]');
            if (!state) return;
            const changed = unsaved(active);
            const text = !changed ? '' : active.isUser ? tr('snd_unsaved') : tr('snd_draft');
            if (state.textContent !== text) { state.textContent = text; state.title = changed && !active.isUser ? tr('snd_draft_hint') : ''; }
            const saveAs = pane.querySelector('[data-designer-action="saveAs"]');
            saveAs?.classList.toggle('is-primary', changed && !active.isUser);
            const save = pane.querySelector('[data-designer-action="save"]');
            if (save) { save.classList.toggle('is-primary', changed); save.disabled = app.blocked() || !changed; }
            const reset = pane.querySelector('[data-designer-action="reset"]');
            if (reset) reset.disabled = !changed;
        }

        function disposeEditor() { editor?.dispose(); editor = null; }
        function renderPanel(t, kind) {
            const host = pane.querySelector('[data-snd-panel]');
            const layout = pinned ? 'synth' : kind;
            if (host.dataset.layout !== layout) { disposeEditor(); written.delete('panel'); written.delete('channel'); host.textContent = ''; host.dataset.layout = layout; }
            if (layout === 'empty') {
                write('panel', host, '<div class="ss-empty ss-snd-empty ss-plate is-rack">' + icon('sound', 34) + '<strong>' + esc(tr('your_sound')) + '</strong><p>' + esc(tr('inspector_hint')) + '</p><button type="button" class="ss-key is-primary" data-rail-add>' + icon('plus', 14) + '<span>' + esc(tr('add_track')) + '</span></button></div>');
                return;
            }
            if (layout === 'synth') {
                if (!editor) {
                    host.innerHTML = '<div class="ss-snd-synth" data-snd-synth></div>' + (t ? '<div class="ss-snd-synth" data-snd-channel></div>' : '');
                    try {
                        editor = D.createEditor({
                            host: host.querySelector('[data-snd-synth]'), tr, esc, icon, signal, blocked: app.blocked,
                            state: () => active, sync: () => app.upgrade(host),
                            onChange: () => { D.setPreview(active.patch); if (active.isUser) D.live(active.sourceId, active.patch); markDraft(); }
                        });
                    } catch (error) { app.fail(error); return; }
                }
                editor.render();
                const strip = host.querySelector('[data-snd-channel]');
                if (strip) { if (t) write('channel', strip, kinds.channel(t, 's')); else strip.textContent = ''; }
                return;
            }
            const channel = kinds.channel(t, app.isAudioTrack(t) || app.isSpeechTrack(t) ? 'l' : 'm');
            write('panel', host, (layout === 'drum' ? kinds.pads(t) : layout === 'sample' ? kinds.sample(t) : layout === 'audio' ? kinds.audio(t) : kinds.speech(t)) + channel);
            if (layout === 'sample') kinds.paint(host, t);
        }

        function render() {
            mount();
            const t = app.track(), kind = kindOf(t);
            active = pinned || (kind === 'synth' ? draftOf(t) : null);
            D.setPreview(active ? active.patch : null);
            pane.dataset.kind = pinned ? 'synth' : kind;
            browser.render();
            // The drawer's "apply to track" keys depend on the selected track.
            const selected = t ? t.id + ':' + t.instrument : '';
            if (selected !== shownTrack) { shownTrack = selected; app.library?.render(); }
            const header = pane.querySelector('[data-snd-bar]');
            header.hidden = !t && !pinned;
            if (!header.hidden) write('bar', header, bar(t, kind));
            renderPanel(t, kind);
            const rackPlate = pane.querySelector('[data-snd-rack]');
            rackPlate.hidden = !t;
            if (t) write('rack', rackPlate, rack.markup());
            const pianoPlate = pane.querySelector('[data-snd-piano]');
            const playable = !!pinned || kind === 'synth' || kind === 'sample';
            pianoPlate.hidden = !playable;
            pianoPlate.classList.toggle('ss-audition-dock', playable);
            if (!playable) piano.release();
            padNotes = new Map([...pane.querySelectorAll('[data-pad]')].map(el => [Number(el.dataset.audition), el]));
            guard();
            markDraft();
            app.upgrade(pane);
        }

        // A read-only project or a running take blocks every edit; playing the keys stays possible.
        function guard() {
            const blocked = app.blocked();
            pane.querySelectorAll('[data-snd-bar] input, [data-snd-bar] select, [data-snd-bar] button, [data-snd-panel] input, [data-snd-panel] select, [data-snd-panel] button[data-set], [data-snd-panel] button[data-snd-mute], [data-snd-panel] button[data-snd-solo], [data-snd-panel] button[data-reset-param], [data-snd-rack] input, [data-snd-rack] select, [data-snd-rack] button').forEach(el => {
                if (el.dataset.designerAction === 'save' || el.dataset.designerAction === 'reset') return;
                if (el.dataset.fxMove) { if (blocked) el.disabled = true; return; }
                el.disabled = blocked && !app.liveEditable(el.dataset.param || el.dataset.resetParam);
            });
        }

        function closeDesigner() {
            if (!pinned) return;
            pinned = null;
            D.setPreview(null);
        }

        function openDesigner(sourceId, applyTrackId) {
            if (!D || !sourceId || sourceId === D.PREVIEW_ID) return;
            if (!D.describe(sourceId).canEdit) { app.notice(tr('designer_drum_hint')); return; }
            const t = applyTrackId ? app.project().tracks.find(x => x.id === applyTrackId) : null;
            if (t && t.instrument === sourceId) {
                pinned = null;
                forced.add(t.id);
            } else {
                pinned = makeState(sourceId, applyTrackId);
            }
            if (app.currentPanel() !== 'sound') app.panel('sound');
            app.refresh();
            // Show and focus the synth panel.
            pane?.querySelector('[data-designer] [data-set], [data-designer] input')?.focus({ preventScroll: false });
        }

        async function designerAction(action) {
            const d = active;
            if (!d) return;
            if (action === 'close') { closeDesigner(); app.refresh(); return; }
            const live = () => { D.setPreview(d.patch); if (d.isUser) D.live(d.sourceId, d.patch); };
            if (app.blocked() && action !== 'reset') return;
            if (action === 'mutate' || action === 'randomize') {
                d.patch = action === 'mutate' ? D.mutatePatch(d.patch) : D.randomPatch();
                live(); app.refresh(); app.audition(60, D.PREVIEW_ID); return;
            }
            if (action === 'reset') { d.patch = D.normalize(d.base); d.name = d.sourceName; live(); app.refresh(); return; }
            if (action === 'save' && d.isUser) {
                const entry = D.update(d.sourceId, d.name || d.sourceName, d.patch);
                if (!entry) return;
                d.sourceName = entry.name; d.name = entry.name; d.base = clone(entry.patch); d.patch = D.normalize(entry.patch);
                live(); app.notice(tr('designer_saved')); app.refresh(); return;
            }
            if (action === 'saveAs') {
                let name = (d.name || d.sourceName || tr('designer')).slice(0, D.MAX_NAME);
                const answer = await app.prompt(tr('designer_prompt'), name);
                if (answer == null || !answer.trim()) return;
                name = answer.trim().slice(0, D.MAX_NAME);
                const entry = D.create(name, d.patch);
                if (!entry) { app.notice(tr('designer_full')); return; }
                // The draft moved into the new patch; its source goes back to the stored sound.
                for (const [key, state] of drafts) if (state === d) drafts.delete(key);
                if (pinned) pinned = makeState(entry.id, d.applyTrackId);
                if (d.applyTrackId) {
                    app.mutate(p => {
                        const t = p.tracks.find(x => x.id === d.applyTrackId);
                        if (t && !app.isDrumTrack(t)) { t.instrument = entry.id; t.params = M.defaultParamsFor(entry.id); }
                    });
                    app.notice(tr('designer_saved_track'));
                } else app.notice(tr('designer_saved'));
                app.refresh(); return;
            }
            if (action === 'remove') {
                if (!d.isUser) return;
                if (await app.confirm(tr('designer_delete'), tr('designer_delete_confirm')) === false) return;
                D.remove(d.sourceId);
                for (const [key, state] of drafts) if (state.sourceId === d.sourceId) drafts.delete(key);
                closeDesigner(); app.notice(tr('designer_deleted')); app.refresh();
            }
        }

        function setOctave(value) {
            octave = Math.max(1, Math.min(6, value));
            piano.octave(octave - 4);
            pane.querySelector('[data-snd-octave]').textContent = 'C' + octave;
        }
        // The pitch of a computer key (semitones above A), following the octave of the piano while the view is shown.
        const keyNote = offset => offset == null ? null
            : app.currentPanel() === 'sound' ? Math.min(127, (octave + 1) * 12 + offset) : offset <= 12 ? 60 + offset : null;

        // Drum pads: struck with the pointer, held as long as it is down.
        function strikePad(pad, velocity) {
            const pitch = Number(pad.dataset.audition), t = app.track();
            // A track that is one drum sound plays itself for every note, so the other pads are only heard.
            if (t && t.instrument.startsWith('drum-') && pad.dataset.pad !== t.instrument) { app.audition(pitch, pad.dataset.pad); flash(pad); return () => {}; }
            app.noteOn(pitch, velocity);
            return () => app.noteOff(pitch);
        }
        const flash = pad => { pad.classList.add('is-lit'); setTimeout(() => pad.classList.remove('is-lit'), 140); };
        function onPad(e) {
            const pad = e.target.closest('[data-pad]');
            if (!pad || e.button !== 0) return;
            e.preventDefault();
            pad.focus({ preventScroll: true });
            const box = pad.getBoundingClientRect();
            const release = strikePad(pad, Math.round((0.55 + 0.4 * Math.max(0, Math.min(1, (e.clientY - box.top) / (box.height || 1)))) * 100) / 100);
            // Only the finger that struck the pad lets it go.
            const done = up => { if (up.pointerId !== e.pointerId) return; window.removeEventListener('pointerup', done); window.removeEventListener('pointercancel', done); release(); };
            window.addEventListener('pointerup', done, { signal });
            window.addEventListener('pointercancel', done, { signal });
        }

        function onClick(e) {
            const target = e.target.closest('button'); if (!target) return;
            const data = target.dataset;
            if (data.pad) { if (e.detail === 0) { const release = strikePad(target, 0.8); setTimeout(release, 200); } }
            else if (data.designerAction) designerAction(data.designerAction).catch(app.fail);
            else if (data.inspOct) setOctave(octave + Number(data.inspOct));
            else if (target.hasAttribute('data-piano-hold')) { holding = !holding; piano.hold(holding); target.setAttribute('aria-pressed', String(holding)); }
            else if (data.sndStep) browser.step(Number(data.sndStep));
            else if (data.sndMute) app.toggleTrack(data.sndMute, 'mute');
            else if (data.sndSolo) app.toggleTrack(data.sndSolo, 'solo');
            else if (data.sndPanelOpen) app.panel(data.sndPanelOpen);
            else rack.handle(target);
        }
        function onInput(e) {
            const el = e.target;
            if (el.hasAttribute('data-designer-name') && active) { active.name = el.value; markDraft(); }
            else if (pane.dataset.kind === 'sample' && el.dataset.param) kinds.paint(pane.querySelector('[data-snd-panel]'), app.track());
        }

        // ---- lamps: notes from keys, MIDI and the sequencer ------------------
        const sounding = new Set();
        function light(pitch, on) {
            piano?.light(pitch, on);
            padNotes.get(pitch)?.classList.toggle('is-lit', on);
        }
        root.addEventListener('ss-note', e => {
            const { key, pitch, on } = e.detail;
            if (on) { held.set(key, pitch); light(pitch, true); return; }
            const note = held.get(key);
            if (note == null) return;
            held.delete(key);
            if (![...held.values()].includes(note)) light(note, sounding.has(note));
        }, { signal });
        // Once a frame: the notes of the selected track under the playhead.
        function lights() {
            const next = new Set(), t = app.playing() ? app.track() : null;
            if (t) {
                const tick = app.audio.currentTick();
                for (const clip of t.clips) {
                    if (tick < clip.start || tick >= clip.start + clip.length) continue;
                    const at = tick - clip.start;
                    for (const note of clip.notes || []) if (at >= note.start && at < note.start + note.duration) next.add(note.pitch);
                }
            }
            for (const pitch of sounding) if (!next.has(pitch) && ![...held.values()].includes(pitch)) light(pitch, false);
            for (const pitch of next) if (!sounding.has(pitch)) light(pitch, true);
            sounding.clear();
            for (const pitch of next) sounding.add(pitch);
        }

        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            const data = target.dataset;
            if (data.resetParam) { const key = data.resetParam, t = app.track(); if (t) app.mutate(p => app.setParameter(p, { id: t.id, key, value: key === 'pan' ? 0 : M.defaultParamsFor(t.instrument)[key] ?? 0 }), 'mix'); }
            else if (data.railTrack) app.selectTrack(data.railTrack);
            else if (data.railMute) app.toggleTrack(data.railMute, 'mute');
            else if (data.railSolo) app.toggleTrack(data.railSolo, 'solo');
        }, { signal });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.hasAttribute('data-track-name')) app.mutate(p => { p.tracks.find(t => t.id === app.track().id).name = el.value; });
            if ((el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) && !app.isSpeechTrack(app.track()) && !String(el.value).startsWith('speech-')) app.mutate(p => { const t = p.tracks.find(t => t.id === app.track().id); t.instrument = el.value; if (M.defaultParamsFor) t.params = M.defaultParamsFor(el.value); });
            rack.change(el);
        }, { signal });

        return {
            render,
            openDesigner,
            closeDesigner,
            // Drops the drafts of a track that goes away.
            forgetTrack(id) {
                if (pinned?.applyTrackId === id) closeDesigner();
                for (const key of [...drafts.keys()]) if (key.startsWith(id + ':')) drafts.delete(key);
                forced.delete(id);
            },
            fx: rack.fx,
            liveTrack,
            keyNote,
            dispose() { unticked?.(); unticked = null; disposeEditor(); piano?.dispose(); piano = null; }
        };
    }

    window.SynthStudioSound = { create, quick };
})();

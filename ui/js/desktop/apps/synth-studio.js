(function () {
    'use strict';
    const instances = new Map(), BAR = 1920, PPQ = 480, MAX_TICK = 10000000, MAX_EVENTS = 50000, MAX_CLIPS = 256, MAX_PROJECT_BYTES = 5 * 1024 * 1024, RECORDING_TICKS = BAR * 64;
    const escape = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function utf8ByteLength(value) {
        if (typeof TextEncoder === 'function') return new TextEncoder().encode(value).byteLength;
        let bytes = 0;
        for (const character of value) {
            const code = character.codePointAt(0);
            bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
        }
        return bytes;
    }

    function render(host, id, context) {
        dispose(id);
        const ctx = context || {}, M = window.SynthStudioModel, P = window.SynthStudioPresets, D = window.SynthStudioDesigner, life = new AbortController(), signal = life.signal;
        D?.install?.();
        const tr = (key, params) => ctx.t?.('synthStudio.' + key, params) || key, esc = ctx.esc || escape;
        const icon = (name, size) => window.SynthStudioIcons?.svg(name, size) || '';

        let clips; // synth-studio-clips.js, created with the other modules
        const clipBuffer = clip => clips.clipBuffer(clip), speechClipBuffer = (track, clip, timing) => clips.speechClipBuffer(track, clip, timing);
        const prepareClips = p => clips.prepareClips(p), flushSpeechText = () => clips.flushSpeechText(), scheduleSpeechPrepare = () => clips.scheduleSpeechPrepare();
        const sendToArrange = payload => clips.sendToArrange(payload), renderAudioClip = info => clips.renderAudioClip(info);
        const renderSpeechClip = info => clips.renderSpeechClip(info), speechClipOpen = info => clips.speechClipOpen(info);
        const waitForSpeech = epoch => clips.waitForSpeech(epoch), speechProblem = p => clips.speechProblem(p);
        let history = M.history(M.create(tr('untitled'))), currentProject = history.current(), audio = window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer }), storage, editor, disposed = false, busy = false, playing = false, recording = null, cursor = 0;
        let revoked = false, selectedInstrument = 'bass-sub', countIn = true, quantize = 120, latency = 0, metronome = false;

        const MODE_HINTS = { notes: 'shortcuts', sound: 'shortcuts_sound', performance: 'shortcuts_stage', mix: 'shortcuts_mix', strudel: 'shortcuts_strudel', rb338: 'shortcuts_rb338', tracker: 'shortcuts_tracker', sid: 'shortcuts_sid', speech: 'shortcuts_speech' };

        let workspace, composer, stage, strudel, rb338, tracker, sid, speech;
        let shell, library, sound, mixer, dock, overview; // the panel modules (documentation/synth-studio.md, "Surface modules")
        let spLive = null; // the page-wide Retro Speech live engine (SynthStudioSpeechHost.live()), set on the first live speech note
        let live = new Map(), storageState = {}, midiState = {}, generation = 0, ready = false;
        const timers = new Set(), later = (fn, delay) => { const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay); timers.add(timer); };
        const eventCount=p => p.tracks.reduce((total, t) => total + (t.automation?.length || 0) + t.clips.reduce((clipTotal, c) => clipTotal + c.notes.length + c.controllers.length, 0), 0);
        const readonly = () => !!ctx.readonly || revoked, blocked = () => disposed || !ready || readonly() || busy || !!storageState.loading || !!recording || !!stage?.active();
        const project = () => currentProject, track = () => project().tracks.find(t => t.id === editor?.selection().trackId);
        const isDrumTrack = t => !!t && (t.instrument === 'drums-kit' || t.instrument === 'gm-drums' || t.instrument.startsWith('drum-'));
        const isAudioTrack = t => !!t && t.instrument === 'audio';
        const isSpeechTrack = t => !!t && t.instrument === 'speech';
        const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });
        const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);
        const isDrumInstrumentId = inst => inst === 'drums-kit' || inst === 'gm-drums' || String(inst || '').startsWith('drum-');
        const speechTag = t => '<span class="ss-insp-audio-tag ss-rs-tag">' + esc(speechChipLabel(t)) + '</span>';
        const trackColor = index => 'var(--ss-color-' + (Math.max(0, index) % 6) + ')';
        const libraryCategories = () => [{ id: 'all', name: tr('all') }, { id: 'favourites', name: tr('lib_favourites') }, { id: 'recent', name: tr('lib_recent') }, { id: 'user', name: tr('user') }, ...P.categories.map(c => ({ id: c.id, name: tr(c.id) })), { id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }];

        window.AuraDesktopEmail?.attach(id, '.ss-file-actions', () => ({
            key: currentProject, signal, disabled: blocked(), subject: project().name, formats: ['wav', 'midi', { id: 'project', label: 'Synth Studio (.aurasynth)' }],
            createFiles: async format => format === 'project' ? [new File([JSON.stringify(M.validate(M.clone(project())))], (project().name.replace(/[<>:"/\\|?*]/g, '_') || 'Synth Studio') + '.aurasynth', { type: 'application/json' })] : exportFile(format, true)
        }));

        const fail = error => {
            if (disposed) return;
            let code = typeof error === 'string' ? error : error?.code;
            if (code?.startsWith('E_PROJECT_')) code = code === 'E_PROJECT_LIMIT' ? 'too_many_tracks' : 'invalid_project';
            else if (code === 'E_MIDI_DENIED') code = 'denied';
            else if (code === 'E_MIDI_UNSUPPORTED') code = 'unsupported';
            else if (code?.startsWith('E_MIDI_DEVICE')) code = 'no_device';
            else if (code?.startsWith('E_MIDI_')) code = 'unsupported_midi';
            else if (code === 'SYNTH_STUDIO_RENDER_BUDGET') code = 'export_limit';
            notice(tr(['unsupported', 'denied', 'no_device', 'invalid_project', 'unsupported_midi', 'too_many_tracks', 'export_limit', 'readonly'].includes(code) ? code : 'error'));
        };
        function notice(text) { const n = host.querySelector('[data-notice]'); if (n) { n.textContent = text || ''; n.hidden = !text; } }

        host.innerHTML = window.SynthStudioShell.markup({ tr, esc, icon });

        const root = host.firstElementChild, find = q => root.querySelector(q);
        const upgrade = (scope = root) => { window.SynthStudioControls?.upgradeAll?.(scope); window.SynthStudioControls?.sync?.(scope); };
        window.SynthStudioControls?.observe(root, signal);

        // The one object every panel module receives.
        const app = {
            root, find, tr, esc, icon, signal, model: M, presets: P, audio,
            ticker: window.SynthStudioTicker.create({ root, signal }),
            controls: window.SynthStudioControls,
            project, track, blocked, readonly, mutate, refresh, notice, fail, upgrade,
            selection: () => editor.selection(),
            select: (trackId, clipId) => editor.select(trackId, clipId),
            selectTrack,
            toggleTrack: (trackId, key) => mutate(p => { const t = p.tracks.find(x => x.id === trackId); if (t) t[key] = !t[key]; }, 'mix'),
            setParameter: (p, change) => params.setParameter(p, change),
            liveEditable: param => !!stage?.active() && ['tone', 'reverb'].includes(param),
            playing: () => playing,
            cursor: () => cursor,
            seek,
            audition: (pitch, instrument) => audition(pitch, instrument),
            previewProject,
            openSound,
            openLibrary: force => openLibrary(force),
            insert,
            instrument: () => selectedInstrument,
            setInstrument: instrumentId => { selectedInstrument = instrumentId; library.markRecent(instrumentId); },
            applyInstrument,
            design: patchId => sound.openDesigner(patchId, null),
            get fx() { return sound.fx; },
            get sound() { return sound; },
            trackMenu,
            panel: name => workspace.panel(name),
            currentPanel: () => workspace?.currentPanel(),
            soundRailHost: () => workspace?.soundRail,
            mixerHost: () => workspace?.mixer,
            setSnap: value => { quantize = value; editor.setSnap(quantize); },
            setZoom: value => editor.setZoom(value),
            arrange: () => editor,
            isDrumTrack, isAudioTrack, isSpeechTrack, isDrumInstrumentId, instLabel, speechTag, trackColor, libraryCategories, patternName,
            instrumentOptions: instrumentOptionsFor,
            finish: () => root.dataset.finish,
            confirm: (title, text) => ctx.confirmDialog ? ctx.confirmDialog(title, text) : Promise.resolve(true),
            prompt: (title, value) => ctx.promptDialog ? ctx.promptDialog(title, value) : Promise.resolve(value)
        };
        clips = window.SynthStudioClips.create({
            id, ctx, M, tr, esc, signal, root, find, project, mutate, blocked, readonly, notice, fail, refresh, later, isSpeechTrack,
            ensureRb338: () => ensureRb338(), ensureTracker: () => ensureTracker(), ensureSid: () => ensureSid(), ensureSpeech: () => ensureSpeech(),
            disposed: () => disposed, generation: () => generation, current: () => currentProject, cursor: () => cursor,
            editor: () => editor, speech: () => speech, panel: name => workspace.panel(name), save: as => storage.save(as).catch(fail)
        });
        shell = window.SynthStudioShell.create(app);
        library = window.SynthStudioLibrary.create(app);
        sound = window.SynthStudioSound.create(app);
        // The Sound view plays notes like the computer keys (record, snap, MIDI lamp) and shares the drawer's state.
        Object.assign(app, { library, noteOn: (pitch, velocity) => noteOn(pitch, velocity, performance.now(), 18), noteOff: pitch => noteOff(pitch, performance.now(), 18) });
        mixer = window.SynthStudioMixer.create(app);
        const params = window.SynthStudioParams.create({
            root, signal, audio, project, track, mutate, blocked, refresh, stage: () => stage,
            showMaster: value => shell.showMaster(value), previewMaster: key => mixer.preview(key), readout: mixer.readout
        });

        editor = window.SynthStudioEditor.create(find('[data-editor-host]'), {
            getProject: project,
            readonly: blocked,
            tr,
            mutate,
            onTrackVolume: true,
            isExpanded: () => workspace?.isNoteExpanded?.(),
            toolHost: () => dock?.element.querySelector('[data-dock-tools]'),
            playing: () => playing,
            instLabel,
            ticker: app.ticker,
            level: trackId => audio.trackLevel?.(trackId),
            clipBuffer,
            onLibrary: () => openLibrary(true),
            onExpand: () => workspace?.toggleNoteExpanded?.(),
            onOpenSound: openSound,
            onAudioClip: renderAudioClip,
            onSpeechClip: info => { renderSpeechClip(info); speechClipOpen(info); },
            onSelect: () => {
                workspace?.setClip(!!editor?.selection().clipId);
                dock?.setClip(editor?.selection().clipId);
                sound.render();
                dock?.render();
                mixer?.select?.();
                status();
                composer?.refresh();
                stage?.refresh();
                speech?.refresh?.();
                upgrade();
            },
            onAdd: button => window.SynthStudioLibrary.trackMenu(app, button),
            onDrop: insert,
            onNewClip: newClip,
            onSeek: seek,
            onAudition: p => audition(p),
            onNoteOn: p => noteOn(p, 0.8, performance.now(), 17),
            onNoteOff: p => noteOff(p, performance.now(), 17),
            onError: fail,
            onTrackMenu: trackMenu
        });
        dock = window.SynthStudioDock.create(app);
        overview = window.SynthStudioOverview.create(app);

        workspace = window.SynthStudioWorkspace.create(root, {
            tr, icon, signal, project, blocked, dock,
            onTour: () => shell.tour('start'),
            onMix: () => mixer.render(),
            onPanel: () => { refreshFooterHint(); upgrade(); },
            onRb338: active => { if (active) ensureRb338(); rb338?.activate?.(active); },
            onTracker: active => { if (active) ensureTracker(); tracker?.activate?.(active); },
            onSid: active => { if (active) ensureSid(); sid?.activate?.(active); },
            onSpeech: active => { if (active) ensureSpeech(); speech?.activate?.(active); }
        });
        workspace.setClip(!!editor.selection().clipId);
        dock.setClip(editor.selection().clipId);

        strudel = window.SynthStudioStrudel.create(workspace.strudel, {
            tr, signal, blocked, readonly,
            beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); generation++; composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
            confirm: () => ctx.confirmDialog?.(tr('workspace_strudel'), tr('strudel_replace'))
        });

        // RB-338 and Tracker drafts are keyed by the window's session, so they survive a reload.
        const sessionKey = () => ctx.sessionKey || ctx.state?.windows?.get(id)?.sessionKey || id;
        function ensureRb338() {
            if (!rb338 && !disposed && window.SynthStudioRB338) {
                rb338 = window.SynthStudioRB338.create(workspace.rb338, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
                    sendToArrange
                });
            }
            return rb338;
        }
        if (workspace.isRb338?.()) ensureRb338()?.activate?.(true, { restored: true });
        function ensureTracker() {
            if (!tracker && !disposed && window.SynthStudioTracker) {
                tracker = window.SynthStudioTracker.create(workspace.tracker, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); sid?.stop?.(); speech?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                    onView: refreshFooterHint,
                    sendToArrange
                });
            }
            return tracker;
        }
        if (workspace.isTracker?.()) ensureTracker()?.activate?.(true, { restored: true });
        function ensureSid() {
            if (!sid && !disposed && window.SynthStudioSid) {
                sid = window.SynthStudioSid.create(workspace.sid, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); speech?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                    onView: refreshFooterHint,
                    sendToArrange
                });
            }
            return sid;
        }
        if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });
        function ensureSpeech() {
            if (!speech && !disposed && window.SynthStudioSpeech) {
                speech = window.SynthStudioSpeech.create(workspace.speech, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                    audio: { unlock: () => audio.unlock(), playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts) },
                    project, selection: () => editor.selection(), mutate, select: (t, c) => editor.select(t, c),
                    // Ctrl/Cmd+S in the tab (D5): the typed text is committed first, then the project is saved (as = Save as).
                    save: as => { flushSpeechText(); return storage.save(!!as).catch(fail); },
                    newSpeechTrack, replaceProject,
                    // Demo songs of the Speech tab: show Arrange and play from the start.
                    showArrange: () => workspace.panel('notes'), play: at => play(at ?? 0)
                });
            }
            return speech;
        }
        if (workspace.isSpeech?.()) ensureSpeech()?.activate?.(true, { restored: true });
        // Plan 6: the Tracker Player hands PSID/RSID files to the SID Player.
        root.addEventListener('aurago:synth-studio-open-sid', e => {
            const d = e.detail || {};
            if (disposed || !d.bytes) return;
            root.querySelector('[data-work-tab="sid"]')?.click();
            ensureSid()?.openBytes(d.bytes, d.name || 'tune.sid', { view: 'player', path: d.path || '' });
        }, { signal });

        composer = window.SynthStudioCompose.create(workspace.performance, {
            tr, esc, signal, project,
            selection: () => editor.selection(),
            cursor: () => cursor,
            blocked, readonly, mutate, audio, fail,
            stopTransport: () => stop(false, true),
            showNotes: () => workspace.panel('notes'),
            showCompose: () => workspace.performTab('compose'),
            onSelectClip: (tid, cid) => editor.select(tid, cid),
            onArpNote: captureArp
        });

        const midi = window.SynthStudioMIDI.create({
            onNoteOn: e => noteOn(e.pitch, e.velocity, e.time, e.channel),
            onNoteOff: e => noteOff(e.pitch, e.time, e.channel),
            onController: e => controller(e),
            onState: s => { midiState = s; if (s.status !== 'connected') { if (recording) stop(); else panic(); } renderMIDI(); }
        });

        stage = window.SynthStudioStage.create(workspace.performStage, {
            tr, esc, signal, audio, project, track, mutate,
            playing: () => playing,
            cursor: () => cursor,
            editable: () => !disposed && ready && !readonly() && !busy && !storageState.loading && !recording,
            canPlay: () => !disposed && ready && !busy && !storageState.loading,
            play, stop, refresh, fail,
            prompt: (title, value) => ctx.promptDialog?.(title, value),
            confirm: (title, message) => ctx.confirmDialog?.(title, message),
            adopt: p => storage.newDocument(p, { dirty: true }),
            transport: find('[data-transport-meters]'),
            ticker: app.ticker, readonly, showArrange: () => workspace.panel('notes'),
            whenReady: () => storage.ready,
            sessionKey: sessionKey()
        });

        storage = window.SynthStudioStorage.create({ ...ctx, windowId: id }, {
            serialize: project,
            validate: M.validate,
            beforeLoad: () => stop(),
            onLoaded: p => { if (p) loadProject(p); },
            onState: s => { const loaded = storageState.loading && !s.loading; storageState = s; if (loaded) refresh(); else status(); }
        });

        function refreshFooterHint() {
            if (!workspace) return;
            const panel = workspace.currentPanel();
            const device = panel === 'tracker' ? tracker : panel === 'sid' ? sid : null;
            const key = device?.view?.() === 'player' ? 'shortcuts_player' : MODE_HINTS[panel] || 'shortcuts';
            const text = tr(key);
            shell.hint(text === key ? tr('shortcuts') : text);
        }

        function instrumentOptionsFor(t) {
            const drum = isDrumTrack(t);
            const items = drum ? [{ id: 'drums-kit', name: tr('drums') }, { id: 'gm-drums', name: tr('gm_drums') }, ...P.drums] : [...P.presets.filter(x => x.category !== 'drums'), ...P.gm];
            if (!items.some(i => i.id === t.instrument)) items.unshift({ id: t.instrument, name: P.get(t.instrument)?.name || tr('designer_missing') });
            return items;
        }

        function status() {
            if (disposed) return;
            const loading = !!storageState.loading;
            shell.status({
                ready, busy, loading, playing, recording: !!recording, canUndo: history.canUndo(), canRedo: history.canRedo(),
                exporting: busy || !!recording || !!stage?.active(),
                dirty: !!storageState.dirty, saved: !storageState.dirty && !!storageState.path,
                saveState: readonly() ? tr('readonly') : storageState.legacyCopy ? tr('legacy_copy') : storageState.error ? tr('save_error') : storageState.saving ? tr('saving') : storageState.dirty ? tr('unsaved') : storageState.path ? tr('saved') : tr('local_draft'),
                failed: readonly() || !!storageState.error
            });
            overview?.render();
            const item = ctx.state?.windows?.get(id);
            if (item) {
                item.context = { ...(item.context || {}), path: storageState.path || '' };
                if (item.element) item.element.classList.toggle('ss-dirty', !!storageState.dirty);
            }
            refreshFooterHint();
        }

        function refresh() {
            const active = document.activeElement;
            const attrs = ['data-console-master', 'data-param', 'data-quick-param', 'data-mix-param', 'data-mix-volume', 'data-track-name', 'data-instrument', 'data-quick-instrument', 'data-track-volume', 'data-velocity', 'data-master-param', 'data-designer-param', 'data-designer-name', 'data-rs-cliptext'];
            const attr = attrs.find(a => active?.hasAttribute(a)), value = attr ? active.getAttribute(attr) : '';
            editor.render();
            sound.render();
            dock?.render();
            mixer.render();
            library.render();
            status();
            workspace?.refresh();
            composer?.refresh();
            stage?.refresh();
            strudel?.refresh();
            speech?.refresh?.();
            if (attr) root.querySelectorAll('[' + attr + ']').forEach(el => { if (el.getAttribute(attr) === value) el.focus({ preventScroll: true }); });
            upgrade();
        }

        // The text a live note sings when the Speech tab is not loaded: the selected speech clip, else the free text.
        function selectedClipText(t) {
            const sel = editor.selection(), c = t && sel.trackId === t.id ? t.clips.find(x => x.id === sel.clipId) : null;
            if (c && c.speech) return { text: String(c.speech.text || ''), lang: c.speech.lang === 'de' ? 'de' : 'en' };
            const f = window.SynthStudioSpeech?.readFree?.();
            return f ? { text: f.text, lang: f.lang } : { text: '', lang: 'en' };
        }

        // Plan 5: live speech notes (computer keyboard, MIDI, auditions) sing through SynthStudioSpeechHost.live().
        // Keys start with this window's sessionKey() and '|' (the Speech tab's panel keys do too), so stop() and dispose() silence exactly this window's notes.
        function speechNoteOn(t, pitch, velocity, key, voice = t?.speech) {
            const H = window.SynthStudioSpeechHost;
            if (!H?.live || !voice) return null;
            spLive = spLive || H.live();
            const src = liveText(t);
            const target = isSpeechTrack(t) ? t : null;
            // The track is looked up when the sound starts, so that mute, solo and volume are current.
            return spLive.noteOn({ key: sessionKey() + '|' + key, voice, pitch, velocity, text: src.text, lang: src.lang, play: (b, opts) => audio.playBuffer((target && project().tracks.find(x => x.id === target.id)) || target, b, opts) });
        }
        // C4: a live note of a speech track sings the words of that track: the clip shown in the Speech tab (with typed text), the selected
        // clip, the clip under the playhead, the first clip with text; the free text only when the track has none (or is no speech track).
        function liveText(t) {
            const own = isSpeechTrack(t) ? speech?.liveSource?.(t.id) : null;
            if (own) return own;
            const cur = t && project().tracks.find(x => x.id === t.id);
            if (!isSpeechTrack(cur)) return selectedClipText(t);
            const sel = editor.selection(), tick = playing ? audio.currentTick() : cursor, has = x => !!x.speech && String(x.speech.text || '') !== '';
            const c = cur.clips.find(x => x.id === sel.clipId && sel.trackId === cur.id && x.speech) || cur.clips.find(x => has(x) && tick >= x.start && tick < x.start + x.length) || cur.clips.find(has);
            return c ? { text: String(c.speech.text || ''), lang: c.speech.lang === 'de' ? 'de' : 'en' } : selectedClipText(t);
        }

        // Plan 5 (P13): "New speech track" adds a speech track and a 4-bar clip holding the text,
        // one quarter note per syllable (at most 16) at A3.
        async function newSpeechTrack({ chip, text, lang } = {}) {
            if (blocked()) return null;
            const song = history, H = window.SynthStudioSpeechHost, value = String(text ?? ''), language = lang === 'de' ? 'de' : 'en';
            let count = 1;
            try {
                const parsed = await H?.parse?.(value, language);
                count = Math.max(1, Math.min(16, parsed?.syllables?.filter(s => !s.melisma).length || 1));
            } catch (_) { count = 1; }
            // Another song may have been opened while the text was parsed.
            if (disposed || blocked() || history !== song) return null;
            let trackId = '', clipId = '';
            const ok = mutate(p => {
                const t = M.addTrack(p, 'speech');
                t.name = tr('rs_instrument');
                if (M.SPEECH_CHIPS.includes(chip)) t.speech.chip = chip;
                const c = M.createClip('speech', 0);
                c.name = tr('clip');
                c.length = BAR * 4;
                c.speech = { text: value, lang: language };
                c.notes = Array.from({ length: count }, (_, i) => ({ id: M.newID('note'), pitch: 57, start: i * PPQ, duration: PPQ, velocity: 0.8 }));
                t.clips.push(c);
                trackId = t.id;
                clipId = c.id;
            });
            if (!ok || !trackId) return null;
            editor.select(trackId, clipId);
            return { trackId, clipId };
        }

        function loadProject(p) {
            stop(); sound.closeDesigner();
            history = M.history(M.upgrade(p)); currentProject = history.current(); cursor = 0;
            editor.select(p.tracks[0]?.id || '', p.tracks[0]?.clips[0]?.id || '');
            workspace.performance.scrollTop = 0;
            refresh();
            prepareClips(currentProject);
        }

        function mutate(fn, kind = 'timeline') {
            if (blocked()) return false;
            if (!clips.committing()) flushSpeechText();
            try {
                const next = M.clone(project());
                fn(next);
                M.validate(next);
                if (playing) {
                    if (kind === 'mix') audio.updateTracks(next);
                    else if (kind === 'automation') audio.setAutomation(next);
                    else if (kind !== 'metadata') {
                        audio.queueProject({ ...stage.runtime(next), metronome }, undefined, () => { notice(''); stage.sceneApplied(); });
                        notice(tr('change_queued'));
                    }
                }
                history.commit(next);
                currentProject = history.current();
                storage.changed();
                refresh();
                if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();
                return true;
            } catch (error) { fail(error); return false; }
        }

        // Undo/redo can bring back a deleted audio clip whose buffer was pruned: prepare renders it again.
        function updatedHistory(direction) { if (blocked()) return; flushSpeechText(); stop(); history[direction](); currentProject = history.current(); storage.changed(); refresh(); prepareClips(currentProject); }

        function insert(data, tid, tick) {
            if (blocked()) return;
            let cid = '', chosen = tid;
            mutate(p => {
                if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {
                    const chip = data.id.slice(7);
                    if (!M.SPEECH_CHIPS.includes(chip)) throw Error('invalid_project');
                    // The lane takes the chip's clip only when its chip is the same (amends P14); another chip makes a new track.
                    let t = p.tracks.find(x => x.id === tid && isSpeechTrack(x) && (x.speech?.chip || 'al2') === chip);
                    if (!t) { t = M.addTrack(p, 'speech'); t.name = tr('rs_instrument'); t.speech.chip = chip; }
                    const c = M.createClip('speech', tick); c.name = tr('clip'); t.clips.push(c); chosen = t.id; cid = c.id; return;
                }
                const pattern = data.type === 'pattern' ? M.patterns.find(x => x.id === data.id) : null, inst = pattern?.instrument || data.id;
                if (!pattern && !P.get(inst) && !['drums-kit', 'gm-drums'].includes(inst)) throw Error('invalid_project');
                const drum = isDrumInstrumentId(inst);
                // P14: a speech lane takes a melodic pattern (the speech sings its melody); anything else makes a new track.
                const laneId = isSpeechTrack(p.tracks.find(x => x.id === tid)) && (!pattern || drum) ? '' : tid;
                let t = p.tracks.find(t => t.id === laneId);
                if (!t) {
                    t = drum ? p.tracks.find(t => isDrumTrack(t)) : null;
                    if (!t) { t = M.addTrack(p, drum ? 'drums-kit' : inst); t.name = drum ? tr('drums') : P.get(inst)?.name || tr('track'); }
                }
                const isDrum = isDrumTrack(t);
                if (drum !== isDrum && pattern) throw Error('invalid_project');
                const c = pattern ? M.cloneClip(pattern.clip, tick) : M.createClip(t.instrument, tick);
                c.name = pattern ? patternName(pattern) : P.get(inst)?.name || tr('clip');
                if (!pattern && inst.startsWith('drum-')) c.notes = [{ id: M.newID('note'), pitch: P.get(inst).drumNote, start: 0, duration: 120, velocity: 0.8 }];
                t.clips.push(c); chosen = t.id; cid = c.id;
            });
            if (cid) editor.select(chosen, cid);
        }

        function newClip(tid, tick) {
            let cid = '';
            mutate(p => { const t = p.tracks.find(t => t.id === tid), c = M.createClip(t.instrument, tick); c.name = tr('clip'); t.clips.push(c); cid = c.id; });
            editor.select(tid, cid);
        }

        async function deleteTrackById(trackId) {
            const t = project().tracks.find(x => x.id === trackId);
            if (!t || blocked()) return;
            const ok = ctx.confirmDialog ? await ctx.confirmDialog(tr('delete_track'), tr('delete_track_confirm')) : true;
            if (!ok) return;
            sound.forgetTrack(trackId);
            mutate(p => { p.tracks = p.tracks.filter(x => x.id !== trackId); });
            const next = project().tracks[0];
            editor.select(next ? next.id : '', next?.clips[0]?.id || '');
        }

        function duplicateTrackById(trackId) {
            let created = '';
            mutate(p => {
                const src = p.tracks.find(t => t.id === trackId); if (!src) return;
                const copy = M.addTrack(p, src.instrument);
                copy.name = src.name; copy.volume = src.volume; copy.pan = src.pan; copy.mute = src.mute; copy.solo = src.solo;
                copy.params = { ...(src.params || {}) };
                if (src.fx) copy.fx = JSON.parse(JSON.stringify(src.fx));
                if (src.automation) copy.automation = JSON.parse(JSON.stringify(src.automation));
                if (src.speech) copy.speech = { ...src.speech };
                copy.clips = src.clips.map(c => M.cloneClip(c, c.start));
                created = copy.id;
            });
            if (created) { const t = project().tracks.find(x => x.id === created); editor.select(created, t?.clips[0]?.id || ''); }
        }

        function patternName(pattern) { return tr('pattern_' + pattern.id); }

        // Closing the drawer hands the focus back to its key when the focus was inside.
        function openLibrary(force) {
            const inside = find('[data-library]').contains(document.activeElement);
            workspace.toggleLibrary(force);
            if (inside && !root.classList.contains('ss-library-open')) find('.ss-header [data-action="library"]').focus();
        }
        function openSound(trackId) {
            const t = project().tracks.find(x => x.id === trackId);
            if (!t) return;
            sound.closeDesigner();
            editor.select(t.id, t.clips[0]?.id || '');
            workspace.panel('sound');
        }
        // Picks a track for the sound views; the designer closes for a track without a synth.
        function selectTrack(trackId) {
            const t = project().tracks.find(x => x.id === trackId);
            if (!t) return;
            if (isDrumTrack(t) || isAudioTrack(t) || isSpeechTrack(t)) sound.closeDesigner();
            editor.select(t.id, t.clips[0]?.id || '');
        }
        function trackMenu(action, trackId) {
            if (action === 'delete') deleteTrackById(trackId);
            else if (action === 'duplicate') duplicateTrackById(trackId);
        }
        function applyInstrument(instId) {
            const t = track();
            if (!t || isAudioTrack(t) || isSpeechTrack(t) || instId.startsWith('speech-') || isDrumTrack(t) !== isDrumInstrumentId(instId)) return;
            app.setInstrument(instId);
            mutate(p => { const targetTrack = p.tracks.find(x => x.id === t.id); targetTrack.instrument = instId; if (M.defaultParamsFor) targetTrack.params = M.defaultParamsFor(instId); });
        }
        // Plays a one-off preview project (library patterns) without touching the song.
        function previewProject(p) {
            stop();
            audio.play(p, 0, () => {}, () => { playing = false; status(); }).catch(fail);
        }

        function renderMIDI() {
            if (!disposed) shell.renderMidi(midi.inputs(), midiState);
        }

        function position(tick, meta) {
            if (meta) stage?.onTick(tick, meta);
            if (recording?.phase === 'record' && tick >= recording.start + recording.maxLength) { const limited = recording.timelineLimited; stop(); if (limited) fail({ code: 'E_PROJECT_LIMIT' }); return; }
            cursor = Math.max(0, tick);
            editor.setPlayhead(cursor);
            // Bar . beat . sixteenth; written only when it changes (this runs every frame while playing).
            const readout = String(Math.floor(cursor / BAR) + 1).padStart(3, '0') + '<small>.</small>' + (Math.floor(cursor % BAR / PPQ) + 1) + '<small>.</small>' + (Math.floor(cursor % PPQ / (PPQ / 4)) + 1), output = find('[data-position]');
            if (output.ssTick !== readout) { output.ssTick = readout; output.innerHTML = readout; output.classList?.remove('is-count'); }
        }
        async function play(at = cursor, override, onStarted) {
            flushSpeechText();
            strudel?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.();
            if (disposed || busy) return;
            composer?.stop();
            const epoch = ++generation;
            try {
                await audio.unlock();
                if (disposed || epoch !== generation) return;
                if (project().tracks.some(isSpeechTrack)) { await waitForSpeech(epoch); if (disposed || epoch !== generation) return; }
                playing = true; status();
                const running = audio.play({ ...(override || stage.runtime(project())), metronome }, at, position, () => {
                    if (epoch === generation) { if (recording) finishRecording(); stage?.stop(); playing = false; refresh(); }
                });
                await Promise.resolve();
                if (epoch === generation && audio.running()) { onStarted?.(); const problem = speechProblem(project()); if (problem) notice(problem); }
                await running;
            } catch (error) { stage?.stop(); playing = false; fail(error); refresh(); }
        }
        function panic() { for (const [key, n] of [...live.entries()]) noteOff(Number(key.split(':')[1]), performance.now(), n.channel); audio.panic?.(); }
        function stop(reset = false, keepPreview = false) {
            strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); speech?.stop?.(); spLive?.allOff(sessionKey() + '|'); generation++;
            if (!keepPreview) composer?.stop();
            stage?.stop();
            const tick = audio.stop();
            notice('');
            if (recording) finishRecording();
            panic();
            playing = false;
            position(reset ? 0 : tick || cursor);
            refresh();
        }
        function seek(tick) { const resume = playing; stop(); position(tick); if (resume) play(tick); }
        // Plan 5: a speech track, or a speech-* library id, sings one live syllable instead of a synth note.
        async function speechAudition(pitch, instrument) {
            const epoch = generation;
            try {
                await audio.unlock();
                if (disposed || epoch !== generation) return;
                const sel = track(), name = String(instrument || (sel ? '' : selectedInstrument) || ''), chip = name.startsWith('speech-') ? name.slice(7) : '';
                const own = !instrument && isSpeechTrack(sel);
                const voice = own ? sel.speech : M.SPEECH_CHIPS?.includes(chip) ? { ...M.SPEECH_DEFAULTS, chip } : null;
                const release = voice ? speechNoteOn(own ? sel : null, pitch, 0.7, 'audition:' + pitch, voice) : null;
                later(() => release?.(), 300);
            } catch (error) { fail(error); }
        }
        async function audition(pitch = 60, instrument) {
            if (stage?.active()) return;
            // Plan 5: the same guard as plan 4 (a speech-* id, or a speech track or speech default selected), now routed to the live renderer.
            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) { await speechAudition(pitch, instrument); return; }
            const epoch = generation;
            try {
                await audio.unlock();
                if (disposed || epoch !== generation) return;
                const targetInst = instrument || selectedInstrument;
                const presetParams = M.defaultParamsFor?.(targetInst) || { tone: 0.5, resonance: 0, drive: 0, attack: 0.01, release: 0.3, reverb: 0.1, delay: 0 };
                const presetInserts = M.defaultInsertsFor?.(targetInst) || [];
                const t = track() || { id: 'audition', instrument: targetInst, volume: 0.65, pan: 0, params: presetParams, fx: { inserts: presetInserts } };
                const release = audio.noteOn(instrument ? { ...t, id: 'audition-' + instrument, instrument, params: presetParams, fx: { inserts: presetInserts } } : t, pitch, 0.7);
                later(() => release?.(), 300);
            } catch (error) { fail(error); }
        }
        function recordTick(time) { const r = recording; if (!r || r.phase !== 'record') return 0; return Math.min(r.start + r.maxLength, Math.max(r.start, audio.currentTick() + (time - performance.now() - latency) / 1000 * project().tempo / 60 * PPQ)); }
        function stopForRecordingLimit() { if (!recording) return; stop(); fail({ code: 'E_PROJECT_LIMIT' }); }
        function eventBytes(value) { return JSON.stringify(value).length; }

        async function noteOn(pitch, velocity = 0.8, time = performance.now(), channel = 16) {
            if (stage?.active()) return;
            const t = recording ? project().tracks.find(t => t.id === recording.trackId) : track();
            if (!t || disposed) return;
            const epoch = generation, key = channel + ':' + pitch;
            noteOff(pitch, time, channel);
            if (project().harmony.snap && !M.isDrumInstrument?.(t.instrument) && !t.instrument.includes('drum')) pitch = window.SynthStudioMusic.fit(pitch, project().harmony);
            root.dispatchEvent(new CustomEvent('ss-note', { detail: { key, pitch, on: true } }));
            if (composer?.enabled()) { composer.hold(key, pitch, velocity); return; }
            const r = recording && recording.phase === 'record' ? recording : null, start = r ? recordTick(time) : null;
            if (r) {
                if (start >= r.start + r.maxLength || r.used >= r.capacity) { stopForRecordingLimit(); return; }
                const q = r.quantizeStep, relativeStart = Math.min(r.maxLength - q, Math.max(0, Math.round((start - r.start) / q) * q)), noteID = M.newID('note'), separatorBytes = r.noteCount ? 1 : 0;
                const reservedBytes = eventBytes({ id: noteID, pitch, start: relativeStart, duration: r.maxLength - relativeStart, velocity }) + separatorBytes;
                if (r.bytesUsed + reservedBytes > r.byteCapacity) { stopForRecordingLimit(); return; }
                r.used++; r.noteCount++; r.bytesUsed += reservedBytes;
                live.set(key, { id: noteID, pitch, channel, release: null, start, velocity, recording: r, reservedBytes, separatorBytes });
            } else {
                live.set(key, { pitch, channel, release: null, start: null, velocity });
            }
            const note = live.get(key);
            try {
                await audio.unlock();
                if (disposed || epoch !== generation || live.get(key) !== note) return;
                note.release = t.instrument === 'speech' ? speechNoteOn(t, pitch, velocity, key) : audio.noteOn(sound.liveTrack(t), pitch, velocity);
                root.querySelectorAll('[data-midi-led]').forEach(el => el.classList.add('is-on'));
            } catch (error) {
                if (live.get(key) === note) {
                    live.delete(key);
                    if (note.recording === recording) { recording.used--; recording.noteCount--; recording.bytesUsed -= note.reservedBytes; }
                }
                fail(error);
            }
        }
        function noteOff(pitch, time = performance.now(), channel = 16) {
            const key = channel + ':' + pitch, n = live.get(key);
            composer?.release(key);
            root.dispatchEvent(new CustomEvent('ss-note', { detail: { key, on: false } }));
            if (!n) return;
            n.release?.(); live.delete(key);
            if (!live.size) root.querySelectorAll('[data-midi-led]').forEach(el => el.classList.remove('is-on'));
            if (recording?.phase === 'record' && n.recording === recording && n.start !== null) {
                const r = recording, end = Math.min(recordTick(time), r.start + r.maxLength), q = r.quantizeStep, maxEnd = r.start + r.maxLength;
                const absoluteStart = Math.min(maxEnd - q, Math.max(r.start, Math.round(n.start / q) * q)), start = absoluteStart - r.start;
                const duration = Math.min(Math.max(q, Math.round((end - n.start) / q) * q), maxEnd - absoluteStart);
                const note = { id: n.id, pitch: n.pitch, start, duration, velocity: n.velocity };
                r.bytesUsed += eventBytes(note) + n.separatorBytes - n.reservedBytes;
                r.notes.push(note);
            }
        }
        function captureArp(trackItem, pitch, velocity, at, duration) {
            const r = recording; if (!r || r.phase !== 'record' || r.trackId !== trackItem.id) return;
            const seconds = 60 / project().tempo / PPQ, q = r.quantizeStep;
            const raw = audio.currentTick() + (at - audio.clock()) / seconds - r.start;
            if (raw < 0) return;
            const start = Math.max(0, Math.round(raw / q) * q);
            if (start >= r.maxLength) { stopForRecordingLimit(); return; }
            const note = { id: M.newID('note'), pitch, start, duration: Math.min(r.maxLength - start, Math.max(q, Math.round(duration / seconds / q) * q)), velocity };
            const bytes = eventBytes(note) + (r.noteCount ? 1 : 0);
            if (r.used >= r.capacity || r.bytesUsed + bytes > r.byteCapacity) { stopForRecordingLimit(); return; }
            r.notes.push(note); r.used++; r.noteCount++; r.bytesUsed += bytes;
        }
        function controller(e) {
            const t = recording ? project().tracks.find(t => t.id === recording.trackId) : track(); if (!t) return;
            const r = recording?.phase === 'record' ? recording : null;
            if (r) {
                const tick = recordTick(e.time) - r.start;
                if (tick >= r.maxLength || r.used >= r.capacity) { stopForRecordingLimit(); return; }
                const event = { tick: Math.min(r.maxLength - 1, Math.max(0, Math.round(tick))), type: e.type, value: e.value }, bytes = eventBytes(event) + (r.controllerCount ? 1 : 0);
                if (r.bytesUsed + bytes > r.byteCapacity) { stopForRecordingLimit(); return; }
                r.used++; r.controllerCount++; r.bytesUsed += bytes; r.controllers.push(event);
            }
            audio.addController?.(t, e.type, e.value);
        }
        async function startRecording() {
            if (!ready || readonly() || busy || storageState.loading) return;
            if (recording) { stop(); return; }
            const existingEvents = eventCount(project());
            if (existingEvents >= MAX_EVENTS) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
            const start = Math.floor(cursor / BAR) * BAR, availableLength = Math.floor((MAX_TICK - start) / BAR) * BAR, maxLength = Math.min(RECORDING_TICKS, availableLength);
            if (!Number.isFinite(start) || start < 0 || maxLength < BAR) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
            if (!track()) {
                const isDrum = isDrumInstrumentId(selectedInstrument);
                const drumTrack = isDrum ? project().tracks.find(t => isDrumTrack(t)) : null;
                const insertEvents = selectedInstrument.startsWith('drum-') ? 1 : 0;
                if (existingEvents + insertEvents >= MAX_EVENTS || (drumTrack && drumTrack.clips.length >= MAX_CLIPS - 1)) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
                insert({ type: 'instrument', id: selectedInstrument }, '', cursor);
            }
            const selected = track(); if (!selected) return;
            if (selected.clips.length >= MAX_CLIPS) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
            const capacity = MAX_EVENTS - eventCount(project()); if (capacity <= 0) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
            const clip = M.createClip(selected.instrument, start); clip.name = tr('recording'); clip.length = maxLength;
            const serializedProject = JSON.stringify(project()), byteCapacity = MAX_PROJECT_BYTES - utf8ByteLength(serializedProject) - utf8ByteLength(JSON.stringify(clip)) - (selected.clips.length ? 1 : 0);
            if (byteCapacity < eventBytes({ tick: 0, type: 'bend', value: 0 })) { if (playing) stop(); fail({ code: 'E_PROJECT_LIMIT' }); return; }
            stop();
            const pending = ++generation, quantized = find('[data-record-quantize]').checked;
            const session = { trackId: selected.id, start, maxLength, phase: 'starting', notes: [], controllers: [], quantize: quantized, quantizeStep: quantized ? quantize : 1, capacity, used: 0, noteCount: 0, controllerCount: 0, bytesUsed: 0, byteCapacity, clip, timelineLimited: availableLength < RECORDING_TICKS };
            recording = session; refresh();
            try { await audio.unlock(); } catch (error) { if (recording === session) { recording = null; refresh(); } fail(error); return; }
            if (disposed || pending !== generation || readonly()) { if (recording === session) { recording = null; refresh(); } return; }
            recording.phase = countIn ? 'countin' : 'record';
            const epoch = ++generation;
            const begin = () => {
                if (disposed || epoch !== generation || !recording) return;
                recording.phase = 'record';
                const p = M.clone(project()); p.loop.enabled = false; p.metronome = metronome;
                const t = p.tracks.find(t => t.id === selected.id), silent = M.createClip(t.instrument, start); silent.notes = []; silent.length = maxLength; t.clips.push(silent);
                playing = true;
                audio.play(p, start, position, () => { if (recording) { const limited = recording.timelineLimited; stop(); if (limited) fail({ code: 'E_PROJECT_LIMIT' }); } }).catch(error => { if (recording) stop(); fail(error); });
                refresh();
            };
            playing = true; refresh();
            if (countIn) {
                const p = M.create('Count in'), t = M.addTrack(p, 'drums-kit'), c = M.createClip('drums-kit', 0); c.notes = []; c.length = BAR; t.clips.push(c); p.tempo = project().tempo; p.metronome = true;
                try { await audio.play(p, 0, tick => { const output = find('[data-position]'); output.ssTick = ''; output.classList?.add('is-count'); output.textContent = tr('count_in') + ' ' + (Math.floor(tick / PPQ) + 1); }, begin); } catch (error) { if (recording === session) stop(); fail(error); }
            } else begin();
        }
        function finishRecording() {
            if (!recording) return;
            const r = recording;
            for (const n of [...live.values()]) noteOff(n.pitch, performance.now(), n.channel);
            recording = null;
            if (r.phase === 'record' && (r.notes.length || r.controllers.length)) {
                try {
                    const p = M.clone(project()), t = p.tracks.find(t => t.id === r.trackId), c = r.clip;
                    c.notes = r.notes; c.controllers = r.controllers;
                    c.length = Math.max(BAR, Math.ceil(Math.max(...r.notes.map(n => n.start + n.duration), ...r.controllers.map(c => c.tick + 1), 1) / BAR) * BAR);
                    t.clips.push(c);
                    history.commit(M.validate(p)); currentProject = history.current(); storage.changed(); editor.select(t.id, c.id);
                } catch (error) { fail(error); }
            }
            refresh();
        }
        async function replaceProject(p) { flushSpeechText(); stop(); return storage.newDocument(p, { dirty: true }); }
        async function exportFile(type, asFile = false) {
            if (busy || recording || stage.active()) return;
            flushSpeechText();
            busy = true; stop(); status(); notice(tr('export') + ' ' + type.toUpperCase() + '…');
            const snapshot = M.clone(project()), epoch = ++generation; snapshot.loop.enabled = false;
            try {
                let blob, extension;
                if (type === 'stems') {
                    await prepareClips(snapshot);
                    blob = await window.SynthStudioExport.exportStems(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress: (done, total, trackName) => notice(tr('export') + ' ' + tr('stems') + ' ' + done + '/' + total + ' · ' + trackName) });
                    extension = '-stems.zip';
                } else if (type === 'wav') {
                    await prepareClips(snapshot);
                    blob = await window.SynthStudioAudio.renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer });
                    extension = '.wav';
                } else {
                    blob = new Blob([window.SynthStudioMIDI.exportFile(snapshot)], { type: 'audio/midi' });
                    extension = '.mid';
                }
                if (disposed || epoch !== generation) return [];
                const name = (snapshot.name.replace(/[<>:"/\\|?*]/g, '_') || 'Synth Studio') + extension;
                if (asFile) return [new File([blob], name, { type: blob.type })];
                const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
                notice(type === 'midi' ? tr('midi_export_hint') + ' ' + tr('midi_automation_hint') : speechProblem(snapshot));
            } catch (error) { if (asFile) throw error; fail(error); } finally { busy = false; status(); }
        }

        function loadDemo(id) {
            const p = M.demo(id);
            if (!id || id === 'neon-sketch') {
                p.tracks.forEach(t => { const pat = M.patterns.find(x => x.instrument === t.instrument); if (pat) { t.name = patternName(pat); t.clips.forEach(c => c.name = patternName(pat)); } });
            }
            return replaceProject(p);
        }

        const actions = {
            play: () => playing ? stop() : play(),
            pause: () => stop(),
            stop: () => stop(true),
            record: startRecording,
            new: () => replaceProject(M.create(tr('untitled'))),
            demo: () => loadDemo('neon-sketch'),
            open: () => { flushSpeechText(); stop(); return storage.open(); },
            save: () => { flushSpeechText(); return storage.save(false); },
            saveAs: () => { flushSpeechText(); return storage.save(true); },
            undo: () => updatedHistory('undo'),
            redo: () => updatedHistory('redo'),
            library: () => { openLibrary(); if (root.classList.contains('ss-library-open')) library.focus(); },
            quickStrip: () => dock.toggle('sound'),
            inspector: () => { sound.closeDesigner(); workspace.panel('sound'); refresh(); },
            midi: () => shell.toggleMidi(),
            connect: async () => { await midi.connect(); renderMIDI(); },
            importMidi: () => find('[data-midi-file]').click(),
            master: () => {
                const panel = find('[data-master-panel]');
                if (!panel) return;
                if (workspace.currentPanel() === 'mix') { panel.hidden = false; return; }
                const inside = panel.contains(document.activeElement);
                panel.hidden = !panel.hidden;
                const toggle = find('[data-action="master"]');
                if (toggle) toggle.setAttribute('aria-expanded', String(!panel.hidden));
                if (inside && panel.hidden) toggle?.focus();
            },
            tour: () => shell.tour('start'),
            tourNext: () => shell.tour('next'),
            tourBack: () => shell.tour('back'),
            tourSkip: () => shell.tour('skip'),
            rename: async () => { if (blocked()) return; const value = await ctx.promptDialog?.(tr('name'), project().name); if (value?.trim()) mutate(p => { p.name = value.trim().slice(0, 80); }); },
            deleteTrack: async () => { await deleteTrackById(track()?.id || ''); },
            design: () => { const t = track(); sound.openDesigner(t?.instrument, t?.id || null); }
        };

        // Hooks of the frame and of the song; each panel module handles its own hooks.
        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            if (target.dataset.template) { replaceProject(M.template(target.dataset.template, tr('template_' + target.dataset.template))).catch(fail); return; }
            if (target.dataset.demo) { loadDemo(target.dataset.demo).catch(fail); return; }
            if (target.parentElement?.hasAttribute('data-export')) { exportFile(target.value); return; }
            if (target.dataset.action) { Promise.resolve().then(() => actions[target.dataset.action]?.()).catch(fail); return; }
            if (target.hasAttribute('data-rail-add')) { window.SynthStudioLibrary.trackMenu(app, target); return; }
            if (target.dataset.openTrackFx) { openSound(target.dataset.openTrackFx); return; }
            if (target.hasAttribute('data-global-mute')) { const t = track(); if (t) app.toggleTrack(t.id, 'mute'); return; }
            if (target.hasAttribute('data-global-solo')) { const t = track(); if (t) app.toggleTrack(t.id, 'solo'); }
        }, { signal });

        root.addEventListener('change', e => {
            const el = e.target;
            if (el.hasAttribute('data-tempo')) mutate(p => { p.tempo = Number(el.value); });
            if (el.hasAttribute('data-loop')) mutate(p => { p.loop.enabled = el.checked; });
            if (el.hasAttribute('data-loop-start') || el.hasAttribute('data-loop-end')) mutate(p => { p.loop.start = (Number(find('[data-loop-start]').value) - 1) * BAR; p.loop.end = (Number(find('[data-loop-end]').value) - 1) * BAR; });
            if (el.hasAttribute('data-metronome')) metronome = el.checked;
            if (el.hasAttribute('data-global-track')) { selectTrack(el.value); return; }
            if (el.hasAttribute('data-midi-input')) { panic(); midi.select(el.value).catch(fail); }
            if (el.hasAttribute('data-count-in')) countIn = el.checked;
            if (el.hasAttribute('data-latency')) latency = Math.max(-200, Math.min(200, Number(el.value) || 0));
            if (el.hasAttribute('data-midi-file')) {
                const file = el.files[0]; el.value = '';
                if (file) {
                    if (file.size > 10 * 1024 * 1024) { fail('invalid_project'); return; }
                    file.arrayBuffer().then(bytes => window.SynthStudioMIDI.importFile(bytes)).then(replaceProject).catch(fail);
                }
            }
        }, { signal });

        // Escape closes what lies over the work area, also while a knob or checkbox has the focus. The device modes
        // hide these panels (CSS data-mode rules), so an invisible panel must not swallow Escape there.
        root.addEventListener('keydown', e => {
            if (e.key !== 'Escape' || e.defaultPrevented || e.target.matches(window.SynthStudioShell.TEXT_INPUT)) return;
            if (workspace.isRb338?.() || workspace.isTracker?.() || workspace.isSid?.() || workspace.isSpeech?.()) return;
            const masterPanel = find('[data-master-panel]');
            if (shell.tourOpen()) shell.tour('skip');
            else if (shell.midiOpen()) shell.toggleMidi(false);
            else if (!masterPanel.hidden && workspace.currentPanel() !== 'mix') actions.master();
            else if (root.classList.contains('ss-library-open')) openLibrary(false);
            else return;
            e.preventDefault();
        }, { signal });
        // Computer keys (SynthStudioKeyboard.offset): the pitch a key started is the pitch it releases.
        const typed = new Map();
        const MODE_KEYS = { '1': 'notes', '2': 'sound', '3': 'performance', '4': 'mix', '5': 'strudel', '6': 'rb338', '7': 'tracker', '8': 'sid', '9': 'speech' };
        root.addEventListener('keydown', e => {
            if (e.defaultPrevented || e.target.matches('input,textarea,select') || e.repeat) return;
            if (e.altKey && !e.ctrlKey && !e.metaKey) {
                const k = e.key.toLowerCase();
                if (MODE_KEYS[k]) { e.preventDefault(); workspace.panel(MODE_KEYS[k]); return; }
                if (k === 'l') { e.preventDefault(); workspace.toggleLibrary(); return; }
            }
            // The RB-338 rack owns the keyboard while its tab is shown.
            if (workspace.isRb338?.()) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault(); return; }
            // The Tracker panel owns the keyboard, including Ctrl+S, while its tab is shown.
            if (workspace.isTracker?.()) return;
            // SID Studio owns the keyboard, including Ctrl+S, while its tab is shown.
            if (workspace.isSid?.()) return;
            // The Speech tab owns the keyboard (Space, Esc and the note keys) while it is shown.
            // Ctrl/Cmd keys (save, undo, redo) still reach the common lines below; text fields never get here, so the browser keeps its own text undo.
            if (workspace.isSpeech?.() && !(e.ctrlKey || e.metaKey)) return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); flushSpeechText(); storage.save(e.shiftKey).catch(fail); return; }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); updatedHistory(e.shiftKey ? 'redo' : 'undo'); return; }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); actions.play(); return; }
            const pitch = sound.keyNote(window.SynthStudioKeyboard.offset(e));
            if (pitch != null) { e.preventDefault(); typed.set(e.code || e.key.toLowerCase(), pitch); noteOn(pitch, 0.8); }
        }, { signal });
        window.addEventListener('keyup', e => { const id = e.code || e.key.toLowerCase(), pitch = typed.get(id); if (pitch != null) { typed.delete(id); noteOff(pitch); } }, { signal });
        window.addEventListener('blur', () => { if (recording) stop(); else { composer?.stop(); panic(); } }, { signal });
        document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }, { signal });
        document.addEventListener('aurago:desktop-policy', e => { if (typeof e.detail?.readonly === 'boolean') { revoked = e.detail.readonly; ctx.readonly = revoked; if (revoked) stop(); refresh(); } }, { signal });
        document.addEventListener('aurago:auth-ended', () => dispose(id), { signal });
        window.addEventListener('beforeunload', e => { if (storage.state.dirty || rb338?.isModified?.() || tracker?.isModified?.() || sid?.isModified?.()) { e.preventDefault(); e.returnValue = ''; } }, { signal });
        window.addEventListener('pagehide', () => dispose(id), { signal });

        const guard = async () => {
            flushSpeechText(); stop(); await stage?.guard();
            if (rb338?.guardClose && !(await rb338.guardClose())) return false;
            if (tracker?.guardClose && !(await tracker.guardClose())) return false;
            if (sid?.guardClose && !(await sid.guardClose())) return false;
            const ok = await storage.guard();
            if (!ok) sid?.cancelClose?.(); // SID's guard already passed: undo its "discarded" mark so dispose still saves the draft
            return ok;
        };
        ctx.setWindowBeforeClose?.(id, guard);
        const sessionRevision = () => JSON.stringify([storage.state.revision, !!stage?.active(), stage?.readyTake?.() || null]);
        ctx.registerSessionAction?.(id, {
            inspect: () => ({ dirty: !!storage.state.dirty || !!stage?.active() || !!stage?.readyTake?.(), revision: sessionRevision(), label: storage.state.name || tr('untitled') }),
            decide: snapshot => ctx.decideSessionAction?.({ title: snapshot.title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expected => {
                if (!disposed && flushSpeechText()) expected = sessionRevision(); // the typed text is part of what is saved
                if (disposed || busy || recording || stage?.active() || sessionRevision() !== expected) return false;
                if (stage?.guard && await stage.guard() === false) return false;
                if (sessionRevision() !== expected) return false;
                const saved = storage.state.dirty ? await storage.save(false) : true;
                return saved === true && !storage.state.dirty && sessionRevision() === expected ? { revision: expected } : false;
            }
        });
        ctx.registerWindowCleanup?.(id, () => dispose(id));

        const instance = {
            guard,
            dispose() {
                if (disposed) return;
                try { flushSpeechText(); } catch (_) { /* the window is going away */ }
                stage?.stop(); disposed = true; generation++;
                audio.stop(); composer?.stop(); sound.dispose(); mixer.dispose(); overview.dispose(); library.dispose(); rb338?.dispose?.(); tracker?.dispose?.(); sid?.dispose?.(); speech?.dispose?.(); spLive?.allOff(sessionKey() + '|'); spLive = null; clips.dispose();
                panic(); timers.forEach(clearTimeout); timers.clear(); life.abort(); midi.dispose(); audio.dispose(); storage.dispose(); editor.dispose();
            },
            project: () => M.clone(project()),
            editor, storage, stage, audio,
            tracker: () => tracker,
            sid: () => sid,
            speech: () => speech
        };
        instances.set(id, instance);
        refresh();
        Promise.resolve(storage.ready).catch(fail).finally(() => { if (!disposed) { ready = true; refresh(); } });
        return instance;
    }

    function dispose(id) { const instance = instances.get(id); if (instance) { instances.delete(id); instance.dispose(); } }
    window.SynthStudioApp = { render, dispose, instances };
})();

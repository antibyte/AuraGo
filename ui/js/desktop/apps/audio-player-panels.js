(function (rootScope) {
    'use strict';

    // Side panel of the music player with four tabs: queue, lyrics, sound
    // (equalizer, effects, playback) and visuals.

    const TABS = Object.freeze([['queue', 'queue'], ['lyrics', 'lyrics'], ['sound', 'sound'], ['visuals', 'visuals']]);
    const QUEUE_ROW = 54;
    const CURVE = Object.freeze({ width: 280, height: 84 });
    const SLEEP = Object.freeze([0, 15, 30, 45, 60, 90, 'track']);
    const CHANGE = Object.freeze([0, 30, 60, 120]);
    const QUALITIES = Object.freeze(['auto', 'low', 'medium', 'high', 'ultra']);
    const HANDS_OFF_MS = 4000;

    function stamp(seconds) {
        const total = Math.max(0, seconds);
        const minutes = Math.floor(total / 60);
        return `[${String(minutes).padStart(2, '0')}:${(total - minutes * 60).toFixed(2).padStart(5, '0')}]`;
    }

    function create(p, host) {
        const { icon, esc, tr, kit, prefs } = p;
        const eqApi = rootScope.AudioPlayerEQ;
        const state = { tab: '', closed: false, queue: null, lyrics: { track: null, lines: [], synced: false, index: -1, mode: 'view', touched: 0, text: '' }, status: 0 };

        host.innerHTML = `
<div class="vd-player-tabs" role="tablist" aria-label="${esc(tr('panel'))}">
  ${TABS.map(([id, symbol]) => `<button type="button" role="tab" data-tab="${id}" id="${p.uid}-tab-${id}" aria-controls="${p.uid}-pane-${id}" title="${esc(tr(id))}">${icon(symbol)}<span>${esc(tr(id))}</span></button>`).join('')}
  <button type="button" class="vd-player-icon vd-player-panel-close" data-panel-close aria-label="${esc(tr('close_panel'))}" title="${esc(tr('close_panel'))}">${icon('close')}</button>
</div>
${TABS.map(([id]) => `<section class="vd-player-pane vd-player-pane-${id}" role="tabpanel" id="${p.uid}-pane-${id}" aria-labelledby="${p.uid}-tab-${id}" data-pane="${id}" hidden></section>`).join('')}`;
        const pane = id => host.querySelector(`[data-pane="${id}"]`);
        const one = selector => host.querySelector(selector);
        const built = new Set();

        // ---- small form parts

        const slider = (id, label, min, max, step) => `<label class="vd-player-slider" data-row="${id}"><span>${esc(label)}</span><output></output><input type="range" min="${min}" max="${max}" step="${step}" data-set="${id}"></label>`;
        const toggle = (id, label, hint) => `<button type="button" class="vd-player-switch" role="switch" data-switch="${id}" aria-checked="false"><span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span><i aria-hidden="true"></i></button>`;
        const select = (id, label, choices) => `<label class="vd-player-choice"><span>${esc(label)}</span><select data-choice="${id}">${choices.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join('')}</select></label>`;

        function setSlider(id, value, text) {
            const row = one(`[data-row="${id}"]`);
            if (!row) return;
            const input = row.querySelector('input');
            if (Number(input.value) !== value) input.value = String(value);
            input.style.setProperty('--fill', ((value - input.min) / (input.max - input.min) * 100).toFixed(1) + '%');
            row.querySelector('output').textContent = text;
            input.setAttribute('aria-valuetext', text);
        }

        function setSwitch(id, on) {
            const button = one(`[data-switch="${id}"]`);
            if (button) button.setAttribute('aria-checked', String(!!on));
        }

        function setChoice(id, value) {
            const field = one(`[data-choice="${id}"]`);
            if (field && field.value !== String(value)) field.value = String(value);
        }

        // ---- queue

        function buildQueue(root) {
            root.innerHTML = `
<header class="vd-player-pane-head"><h3>${esc(tr('up_next'))}</h3><span data-queue-count></span>
  <button type="button" class="vd-player-icon" data-queue-save aria-label="${esc(tr('save_playlist'))}" title="${esc(tr('save_playlist'))}">${icon('save')}</button>
  <button type="button" class="vd-player-icon" data-queue-clear aria-label="${esc(tr('clear_queue'))}" title="${esc(tr('clear_queue'))}">${icon('trash')}</button>
</header>
<div class="vd-player-queue vd-scroll" data-queue></div>
<p class="vd-player-queue-empty" data-queue-empty hidden>${esc(tr('queue_empty'))}</p>
${toggle('endless', tr('endless'), tr('endless_hint'))}`;
            const row = rootScope.AudioPlayerViews.songRow(p, { grip: true, slim: true });
            const at = index => state.queue.items[index].track;
            const menuAt = (index, x, y) => p.menu(x, y, p.songMenu(at(index), {
                from: 'queue', extra: [{ id: 'remove', label: tr('remove'), icon: 'trash', action: () => p.removeAt(index) }]
            }));
            state.queue = rootScope.AudioPlayerList.create({
                host: one('[data-queue]'), rowHeight: QUEUE_ROW, label: tr('queue'), build: row.build, paint: row.paint,
                onPlay: index => (index === p.queue.index ? p.toggle() : p.playAt(index)),
                onAction(name, index, element) {
                    if (name === 'heart') p.toggleFavourite(at(index));
                    else { const box = element.getBoundingClientRect(); menuAt(index, box.left - 160, box.bottom + 4); }
                },
                onMenu: menuAt, onMove: (from, to) => p.moveInQueue(from, to), onRemove: index => p.removeAt(index)
            });
            one('[data-queue-save]').hidden = p.readonly;
            one('[data-queue-save]').addEventListener('click', () => p.newPlaylist(p.queue.items.map(entry => entry.track)));
            one('[data-queue-clear]').addEventListener('click', () => p.clearQueue());
        }

        function drawQueue(changed) {
            if (state.tab !== 'queue' || !state.queue) return;
            const { items, index } = p.queue;
            if (changed) state.queue.setItems(items.slice()); else state.queue.refresh();
            state.queue.setCurrent(index);
            if (index >= 0 && changed !== 'moved' && (changed || state.shown !== index)) state.queue.reveal(index, changed === true);
            state.shown = index;
            one('[data-queue-count]').textContent = tr('queue_count', { count: items.length });
            one('[data-queue-empty]').hidden = items.length > 0;
            one('[data-queue-save]').disabled = one('[data-queue-clear]').disabled = !items.length;
            setSwitch('endless', prefs.endless);
        }

        // ---- lyrics

        function buildLyrics(root) {
            root.innerHTML = '<div class="vd-player-lyrics vd-scroll" data-lyrics tabindex="0"></div><footer class="vd-player-pane-foot" data-lyrics-tools></footer>';
            const box = one('[data-lyrics]');
            const touched = () => { state.lyrics.touched = Date.now(); };
            box.addEventListener('wheel', touched, { passive: true });
            box.addEventListener('pointerdown', touched);
            box.addEventListener('click', event => {
                const line = event.target.closest('[data-line]');
                if (!line) return;
                if (state.lyrics.mode === 'sync') return tapLine();
                const entry = state.lyrics.lines[Number(line.dataset.line)];
                if (entry && state.lyrics.synced) { state.lyrics.touched = 0; p.engine.seek(entry.time); if (!p.engine.playing) p.toggle(); }
            });
            root.addEventListener('click', event => {
                const button = event.target.closest('[data-lyrics-do]');
                if (button) lyricsAction(button.dataset.lyricsDo);
            });
            root.addEventListener('keydown', event => {
                if (state.lyrics.mode === 'sync' && event.key === ' ') { event.preventDefault(); event.stopPropagation(); tapLine(); }
            });
        }

        async function loadLyrics() {
            const track = p.currentTrack();
            const lyrics = state.lyrics;
            lyrics.track = track;
            lyrics.lines = [];
            lyrics.synced = false;
            lyrics.index = -1;
            lyrics.text = '';
            lyrics.mode = 'view';
            lyrics.loading = !!track;
            p.stageLyric('');
            drawLyrics();
            if (!track) return;
            const found = await p.lib.lyricsOf(track).catch(() => ({ text: '' }));
            if (state.closed || lyrics.track !== track) return;
            const parsed = kit.parseLyrics(found.text);
            Object.assign(lyrics, { loading: false, text: found.text, lines: parsed.lines, synced: parsed.synced });
            drawLyrics();
        }

        const wantsLyrics = () => state.tab === 'lyrics' || prefs.stageLyrics;

        function drawLyrics() {
            const box = one('[data-lyrics]');
            if (!box || state.tab !== 'lyrics') return;
            const lyrics = state.lyrics;
            const tools = one('[data-lyrics-tools]');
            const button = (id, label, symbol, primary) => `<button type="button" class="${primary ? 'vd-player-primary' : 'vd-player-button'}" data-lyrics-do="${id}">${symbol ? icon(symbol) : ''}<span>${esc(tr(label))}</span></button>`;
            box.className = 'vd-player-lyrics vd-scroll is-' + (lyrics.mode === 'view' ? (lyrics.synced ? 'synced' : 'plain') : lyrics.mode);
            if (lyrics.mode === 'edit') {
                box.innerHTML = `<textarea data-lyrics-text spellcheck="false" aria-label="${esc(tr('lyrics'))}" placeholder="${esc(tr('lyrics_placeholder'))}"></textarea>`;
                const area = one('[data-lyrics-text]');
                area.value = lyrics.text;
                area.focus();
                tools.innerHTML = button('save', 'save', 'save', true) + button('cancel', 'cancel');
                return;
            }
            if (!lyrics.track || lyrics.loading || !lyrics.lines.length) {
                box.innerHTML = `<div class="vd-player-empty"><span class="vd-player-empty-art">${icon('lyrics')}</span><h3>${esc(tr(!lyrics.track ? 'no_track' : lyrics.loading ? 'loading' : 'no_lyrics'))}</h3>${lyrics.track && !lyrics.loading ? `<p>${esc(tr('no_lyrics_hint'))}</p>` : ''}</div>`;
                tools.innerHTML = lyrics.track && !lyrics.loading && !p.readonly ? button('edit', 'add_lyrics', 'plus', true) : '';
                return;
            }
            box.innerHTML = lyrics.lines.map((line, i) => `<p data-line="${i}">${esc(line.text) || '<span aria-hidden="true">♪</span>'}</p>`).join('');
            tools.innerHTML = lyrics.mode === 'sync' ? button('tap', 'sync_tap', 'clock', true) + button('cancel', 'cancel')
                : p.readonly ? '' : button('edit', 'edit', 'edit') + button('sync', lyrics.synced ? 'sync_again' : 'sync_lyrics', 'clock');
            lyrics.index = -1;
            if (lyrics.mode === 'sync') markLine(0); else followLyrics(p.engine.time);
        }

        function markLine(index) {
            const box = one('[data-lyrics]');
            if (!box || state.tab !== 'lyrics') return;
            const old = box.querySelector('.is-now');
            if (old) old.classList.remove('is-now');
            const line = box.querySelector(`[data-line="${index}"]`);
            box.querySelectorAll('.is-past').forEach(item => { if (Number(item.dataset.line) >= index) item.classList.remove('is-past'); });
            for (let item = line && line.previousElementSibling; item && !item.classList.contains('is-past'); item = item.previousElementSibling) item.classList.add('is-past');
            if (!line) return;
            line.classList.add('is-now');
            if (Date.now() - state.lyrics.touched < HANDS_OFF_MS) return;
            box.scrollTo({ top: line.offsetTop - box.clientHeight * 0.38 + line.offsetHeight / 2, behavior: p.calm() ? 'auto' : 'smooth' });
        }

        function followLyrics(time) {
            const lyrics = state.lyrics;
            if (!lyrics.synced || lyrics.mode !== 'view') return;
            const index = kit.lyricIndex(lyrics.lines, time + 0.18);
            if (index === lyrics.index) return;
            lyrics.index = index;
            p.stageLyric(index >= 0 ? lyrics.lines[index].text : '');
            markLine(index);
        }

        function tapLine() {
            const lyrics = state.lyrics;
            if (!p.engine.playing) { p.toggle(); return; }
            lyrics.times.push(Math.max(0, p.engine.time - 0.12));
            if (lyrics.times.length < lyrics.lines.length) { lyrics.touched = 0; markLine(lyrics.times.length); return; }
            saveLyrics(lyrics.lines.map((line, i) => stamp(lyrics.times[i]) + line.text).join('\n') + '\n');
        }

        async function saveLyrics(text) {
            const track = state.lyrics.track;
            if (await p.guard(p.lib.saveLyrics(track, text))) { p.say(tr('lyrics_saved')); if (state.lyrics.track === track) loadLyrics(); }
        }

        function lyricsAction(action) {
            const lyrics = state.lyrics;
            if (action === 'edit') lyrics.mode = 'edit';
            else if (action === 'cancel') lyrics.mode = 'view';
            else if (action === 'save') { saveLyrics(one('[data-lyrics-text]').value.trim() + '\n'); return; }
            else if (action === 'tap') { tapLine(); return; } else if (action === 'sync') {
                lyrics.mode = 'sync';
                lyrics.times = [];
                lyrics.lines = lyrics.lines.filter(line => line.text.trim());
                p.engine.seek(0);
                if (!p.engine.playing) p.toggle();
            }
            drawLyrics();
            if (action === 'sync') { const tap = one('[data-lyrics-do="tap"]'); if (tap) tap.focus(); }
        }

        // ---- sound

        function buildSound(root) {
            const bands = eqApi.BANDS.map((band, i) => `<div class="vd-player-band">
    <button type="button" class="vd-player-band-db" data-eq-db="${i}" title="${esc(tr('eq_reset'))}">0.0</button>
    <input type="range" min="${eqApi.MIN_GAIN}" max="${eqApi.MAX_GAIN}" step="${eqApi.GAIN_STEP}" value="0" data-eq-band="${i}" aria-label="${esc(tr('eq_band', { freq: band.label }))}">
    <span>${esc(band.label)}</span></div>`).join('');
            root.innerHTML = `<div class="vd-player-sound vd-scroll" data-eq-panel>
<section class="vd-player-group" data-eq-group>
  <header><h3>${esc(tr('eq'))}</h3><button type="button" class="vd-player-switch is-small" role="switch" data-eq-enabled aria-checked="true" aria-label="${esc(tr('eq_enable'))}"><i aria-hidden="true"></i></button></header>
  <div class="vd-player-eq-choice"><select data-eq-select aria-label="${esc(tr('eq_presets'))}"></select><button type="button" class="vd-player-icon" data-eq-reset aria-label="${esc(tr('eq_reset'))}" title="${esc(tr('eq_reset'))}">${icon('reset')}</button></div>
  <svg class="vd-player-curve" viewBox="0 0 ${CURVE.width} ${CURVE.height}" preserveAspectRatio="none" aria-hidden="true"><path class="vd-player-curve-zero" d="M0 ${CURVE.height / 2}H${CURVE.width}"/><path class="vd-player-curve-fill" data-eq-curve-fill/><path class="vd-player-curve-line" data-eq-curve-line/></svg>
  <div class="vd-player-bands">${bands}</div>
  <div class="vd-player-eq-save"><input type="text" maxlength="40" autocomplete="off" data-eq-profile-name placeholder="${esc(tr('eq_profile_placeholder'))}" aria-label="${esc(tr('eq_profile_placeholder'))}"><button type="button" class="vd-player-icon" data-eq-save aria-label="${esc(tr('eq_save'))}" title="${esc(tr('eq_save'))}">${icon('save')}</button><button type="button" class="vd-player-icon" data-eq-delete aria-label="${esc(tr('eq_delete'))}" title="${esc(tr('eq_delete'))}">${icon('trash')}</button></div>
  <p class="vd-player-status" data-eq-status role="status"></p>
</section>
<section class="vd-player-group"><h3>${esc(tr('character'))}</h3>
  ${slider('bass', tr('fx_bass'), 0, 100, 1)}${slider('air', tr('fx_air'), 0, 100, 1)}${slider('width', tr('fx_width'), 0, 200, 5)}
  ${select('space', tr('fx_space'), rootScope.AudioPlayerEngine.SPACES.map(id => [id, tr('space_' + id)]))}${slider('wet', tr('fx_wet'), 0, 100, 1)}
  ${toggle('night', tr('fx_night'), tr('fx_night_hint'))}
</section>
<section class="vd-player-group"><h3>${esc(tr('playback'))}</h3>
  ${slider('crossfade', tr('crossfade'), 0, 12, 1)}${slider('speed', tr('speed'), 0.5, 2, 0.05)}
  ${toggle('keepPitch', tr('keep_pitch'))}${toggle('normalize', tr('normalize'), tr('normalize_hint'))}${toggle('skipSilence', tr('skip_silence'))}
  ${select('sleep', tr('sleep'), SLEEP.map(value => [value, value === 0 ? tr('off') : value === 'track' ? tr('sleep_track') : tr('minutes', { count: value })]))}
</section></div>`;
            const store = p.eq;
            root.querySelectorAll('[data-eq-band]').forEach(input => input.addEventListener('input', () => { store.setBand(Number(input.dataset.eqBand), Number(input.value)); syncEq(); }));
            root.querySelectorAll('[data-eq-db]').forEach(button => button.addEventListener('click', () => { store.setBand(Number(button.dataset.eqDb), 0); syncEq(); }));
            one('[data-eq-enabled]').addEventListener('click', () => { store.setEnabled(!store.snapshot().enabled); syncEq(); });
            one('[data-eq-select]').addEventListener('change', event => { if (event.target.value) store.selectProfile(event.target.value); syncEq(); });
            one('[data-eq-reset]').addEventListener('click', () => { store.reset(); syncEq(); });
            one('[data-eq-delete]').addEventListener('click', () => {
                const active = store.activeProfile();
                if (active && store.deleteProfile(active.id).ok) { eqStatus('eq_deleted'); syncEq(); }
            });
            const save = () => {
                const field = one('[data-eq-profile-name]');
                const result = store.saveProfile(field.value);
                if (!result.ok) { eqStatus(result.reason === 'limit_reached' ? 'eq_limit_reached' : 'eq_name_required', true); field.focus(); return; }
                field.value = '';
                syncEq();
                eqStatus('eq_saved');
            };
            one('[data-eq-save]').addEventListener('click', save);
            one('[data-eq-profile-name]').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); save(); } });
        }

        function eqStatus(key, bad) {
            const line = one('[data-eq-status]');
            line.textContent = tr(key);
            line.classList.toggle('is-error', !!bad);
            clearTimeout(state.status);
            state.status = setTimeout(() => { line.textContent = ''; }, 3200);
        }

        function syncEq() {
            p.applyEq();
            if (!built.has('sound')) return;
            const now = p.eq.snapshot();
            const named = eqApi.PRESETS.concat(now.profiles).some(entry => entry.id === now.activeId);
            one('[data-eq-group]').classList.toggle('is-bypassed', !now.enabled);
            one('[data-eq-enabled]').setAttribute('aria-checked', String(now.enabled));
            const list = one('[data-eq-select]');
            const option = (id, label) => `<option value="${esc(id)}"${now.activeId === id ? ' selected' : ''}>${esc(label)}</option>`;
            list.innerHTML = (named ? '' : `<option value="" selected>${esc(tr('eq_custom'))}</option>`)
                + `<optgroup label="${esc(tr('eq_presets'))}">${eqApi.PRESETS.map(preset => option(preset.id, p.t(preset.labelKey))).join('')}</optgroup>`
                + (now.profiles.length ? `<optgroup label="${esc(tr('eq_profiles'))}">${now.profiles.map(profile => option(profile.id, profile.name)).join('')}</optgroup>` : '');
            one('[data-eq-delete]').disabled = !p.eq.activeProfile();
            now.bands.forEach((db, i) => {
                const input = one(`[data-eq-band="${i}"]`);
                if (Number(input.value) !== db) input.value = String(db);
                input.style.setProperty('--at', ((db - eqApi.MIN_GAIN) / (eqApi.MAX_GAIN - eqApi.MIN_GAIN)).toFixed(3));
                const label = one(`[data-eq-db="${i}"]`);
                label.textContent = (db > 0 ? '+' : '') + db.toFixed(1);
                label.classList.toggle('is-set', db !== 0);
            });
            const curve = eqApi.computeCurve(now.bands, now.enabled, CURVE.width, CURVE.height, 96);
            const d = curve.points.map(([x, y], i) => (i ? 'L' : 'M') + (x - 12) * CURVE.width / (CURVE.width - 24) + ' ' + y).join('');
            one('[data-eq-curve-line]').setAttribute('d', d);
            one('[data-eq-curve-fill]').setAttribute('d', d + `L${CURVE.width} ${curve.zeroY}L0 ${curve.zeroY}Z`);
        }

        function syncSound() {
            if (!built.has('sound')) return;
            const fx = p.engine.effects;
            const set = p.engine.settings;
            const percent = value => Math.round(value) + ' %';
            setSlider('bass', fx.bass, percent(fx.bass));
            setSlider('air', fx.air, percent(fx.air));
            setSlider('width', fx.width, percent(fx.width));
            setSlider('wet', fx.wet, percent(fx.wet));
            setChoice('space', fx.space);
            setSwitch('night', fx.night);
            setSlider('crossfade', set.crossfade, set.crossfade ? tr('seconds', { count: set.crossfade }) : tr('gapless'));
            setSlider('speed', set.speed, kit.formatSpeed(set.speed));
            setSwitch('keepPitch', set.keepPitch);
            setSwitch('normalize', set.normalize);
            setSwitch('skipSilence', set.skipSilence);
            const sleep = p.engine.sleep;
            setChoice('sleep', !sleep ? 0 : sleep.atEnd ? 'track' : sleep.minutes);
        }

        // ---- visuals

        function buildVisuals(root) {
            const modes = rootScope.AudioPlayerVisualizer.MODES;
            root.innerHTML = `<div class="vd-player-sound vd-scroll">
<div class="vd-player-scenes" role="group" aria-label="${esc(tr('visualizer'))}">${modes.map((mode, i) => `<button type="button" class="vd-player-scene" data-viz-pill="${mode}" aria-pressed="false" title="${esc(tr('mode_' + mode))} (${(i + 1) % 10})"><img src="${esc(p.asset('/img/audio-player/' + mode + '.webp'))}" alt="" width="240" height="135" decoding="async" draggable="false"><span>${esc(tr('mode_' + mode))}</span></button>`).join('')}</div>
<section class="vd-player-group">
  ${toggle('motion', tr('motion'), tr('motion_hint'))}
  ${slider('intensity', tr('intensity'), 40, 170, 5)}
  ${select('change', tr('scene_change'), CHANGE.map(value => [value, value ? tr('seconds', { count: value }) : tr('off')]))}
  ${select('quality', tr('quality'), QUALITIES.map(id => [id, tr('quality_' + id)]))}
  ${toggle('stageLyrics', tr('stage_lyrics'))}${toggle('stageInfo', tr('stage_info'))}
</section></div>`;
        }

        function syncVisuals() {
            if (!built.has('visuals')) return;
            const mode = p.viz ? p.viz.mode() : prefs.mode;
            host.querySelectorAll('[data-viz-pill]').forEach(button => {
                const active = button.dataset.vizPill === mode;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', String(active));
            });
            const asks = !rootScope.AudioPlayerVisualizer.motionAllowed();
            one('[data-switch="motion"]').hidden = !asks;
            setSwitch('motion', prefs.forceMotion);
            setSlider('intensity', Math.round(prefs.intensity * 100), Math.round(prefs.intensity * 100) + ' %');
            setChoice('change', prefs.sceneChange);
            setChoice('quality', prefs.quality);
            setSwitch('stageLyrics', prefs.stageLyrics);
            setSwitch('stageInfo', prefs.stageInfo);
        }

        // ---- shared events

        host.addEventListener('input', event => {
            const id = event.target.dataset && event.target.dataset.set;
            if (!id) return;
            p.change(id, id === 'intensity' ? Number(event.target.value) / 100 : Number(event.target.value));
        });
        host.addEventListener('dblclick', event => {
            // A double click brings a slider back to neutral.
            const id = event.target.dataset && event.target.dataset.set;
            if (id) p.change(id, { width: 100, speed: 1, intensity: 1 }[id] || 0);
        });
        host.addEventListener('change', event => {
            const id = event.target.dataset && event.target.dataset.choice;
            if (id) p.change(id, /^\d+$/.test(event.target.value) ? Number(event.target.value) : event.target.value);
        });
        host.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button) return;
            if (button.dataset.tab) p.openPanel(button.dataset.tab);
            else if (button.hasAttribute('data-panel-close')) p.openPanel('');
            else if (button.dataset.switch) p.change(button.dataset.switch, button.getAttribute('aria-checked') !== 'true');
            else if (button.dataset.vizPill) p.setScene(button.dataset.vizPill);
        });
        one('[role="tablist"]').addEventListener('keydown', event => {
            const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
            const at = TABS.findIndex(([id]) => id === event.target.dataset.tab);
            if (!step || at < 0) return;
            event.preventDefault();
            event.stopPropagation();
            const next = TABS[(at + step + TABS.length) % TABS.length][0];
            p.openPanel(next);
            one(`[data-tab="${next}"]`).focus();
        });

        const builders = { queue: buildQueue, lyrics: buildLyrics, sound: buildSound, visuals: buildVisuals };

        function sync() {
            syncSound();
            syncVisuals();
            setSwitch('endless', prefs.endless);
        }

        return {
            get tab() { return state.tab; },
            open(tab) {
                state.tab = tab;
                TABS.forEach(([id]) => {
                    const button = one(`[data-tab="${id}"]`);
                    button.setAttribute('aria-selected', String(id === tab));
                    button.tabIndex = id === tab ? 0 : -1;
                    pane(id).hidden = id !== tab;
                });
                if (!tab) return;
                if (!built.has(tab)) { built.add(tab); builders[tab](pane(tab)); }
                if (tab === 'queue') drawQueue(true);
                if (tab === 'lyrics') { if (state.lyrics.track !== p.currentTrack()) loadLyrics(); else drawLyrics(); }
                if (tab === 'sound') { syncEq(); syncSound(); }
                if (tab === 'visuals') syncVisuals();
            },
            queue: drawQueue,
            track() { if (wantsLyrics()) loadLyrics(); else state.lyrics.track = null; },
            time: followLyrics,
            sync,
            stageLyrics() { if (prefs.stageLyrics && state.lyrics.track !== p.currentTrack()) loadLyrics(); },
            close() { state.closed = true; clearTimeout(state.status); if (state.queue) state.queue.close(); }
        };
    }

    rootScope.AudioPlayerPanels = Object.freeze({ create, TABS: TABS.map(([id]) => id), stamp });
})(window);

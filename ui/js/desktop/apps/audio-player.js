(function () {
    'use strict';

    // AuraGo music player. This file owns the window: the queue, the transport
    // and everything that connects the parts:
    //   audio-player-engine.js    plays (two decks, equalizer, effects)
    //   audio-player-library.js   finds songs, tags, covers, playlists
    //   audio-player-views.js     library pages
    //   audio-player-panels.js    queue, lyrics, sound, visuals
    //   audio-player-wave.js      seek bar
    //   audio-player-visualizer.js and audio-player-viz-*.js   the stage

    const instances = new Map();
    const LIBRARY_FOLDER = 'Music';
    const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
    const REPEAT = ['off', 'all', 'one'];
    const NAV = [['now', 'visuals'], ['songs', 'music'], ['albums', 'disc'], ['artists', 'artist'], ['folders', 'folder'], ['favourites', 'heart'], ['history', 'history']];
    const PANEL_MIN_WIDTH = 940;
    const IDLE_MS = 2600;
    const SESSION_SONGS = 400;
    const FALLBACK_PALETTE = [[88, 166, 255], [139, 92, 246], [236, 72, 153], [251, 146, 60], [45, 212, 191]];
    const DEFAULTS = Object.freeze({
        view: { name: 'albums' }, panel: '', sort: 'folder', volume: 0.8, muted: false, speed: 1, keepPitch: true,
        crossfade: 0, normalize: true, skipSilence: true, effects: null, shuffle: false, repeat: 'off', endless: true,
        mode: 'singularity', intensity: 1, quality: 'auto', sceneChange: 0, forceMotion: false, stageLyrics: true, stageInfo: true, session: null
    });

    function readPrefs(kit) {
        const saved = kit.loadPrefs();
        const prefs = Object.assign({}, DEFAULTS);
        Object.keys(DEFAULTS).forEach(key => { if (saved[key] !== undefined && saved[key] !== null) prefs[key] = saved[key]; });
        prefs.mode = window.AudioPlayerVisualizer.normalizeMode(prefs.mode) || DEFAULTS.mode;
        if (!REPEAT.includes(prefs.repeat)) prefs.repeat = 'off';
        if (!prefs.view || typeof prefs.view !== 'object') prefs.view = DEFAULTS.view;
        prefs.volume = kit.clamp(Number(prefs.volume), 0, 1);
        prefs.intensity = kit.clamp(Number(prefs.intensity) || 1, 0.4, 1.7);
        return prefs;
    }

    function render(host, windowId, ctx) {
        const context = ctx || {};
        const kit = window.AudioPlayerKit;
        const { esc, api, t } = context;
        const { icon } = kit;
        const tr = (key, vars) => t('desktop.audio_player_' + key, vars);
        const prefs = readPrefs(kit);
        const cleanup = [];
        const uid = 'vd-player-' + String(windowId || '0').replace(/[^a-zA-Z0-9_-]/g, '');
        const state = { disposed: false, dark: true, palette: FALLBACK_PALETTE, view: 'now', cinema: false, idle: 0, busy: 0, counted: false, errors: 0, peek: null, scanTimer: 0, menus: 0 };
        const queue = { items: [], index: -1, order: [], serial: 0 };

        const previous = instances.get(windowId);
        if (previous) previous.dispose();

        const button = (attribute, symbol, label, extra) => `<button type="button" class="vd-player-icon${extra ? ' ' + extra : ''}" ${attribute} aria-label="${esc(label)}" title="${esc(label)}">${icon(symbol)}</button>`;
        host.classList.add('vd-player-shell');
        host.innerHTML = `
<div class="vd-player" tabindex="-1" data-player>
  <aside class="vd-player-rail">
    <label class="vd-player-search">${icon('search')}<input type="search" data-search placeholder="${esc(tr('search'))}" aria-label="${esc(tr('search'))}" autocomplete="off" spellcheck="false"></label>
    <nav class="vd-player-nav vd-scroll" aria-label="${esc(tr('library'))}">
      ${NAV.map(([id, symbol]) => `<button type="button" data-nav="${id}" title="${esc(tr(id))}">${icon(symbol)}<span>${esc(tr(id))}</span><small data-count="${id}"></small></button>`).join('')}
      <div class="vd-player-playlists"><header><h3>${esc(tr('playlists'))}</h3>${button('data-new-playlist', 'plus', tr('new_playlist'))}</header><div data-playlists></div></div>
    </nav>
    <footer class="vd-player-rail-foot">
      <p data-scan role="status"></p>
      ${button('data-reload', 'refresh', tr('reload'))}
      <button type="button" class="vd-player-button" data-import>${icon('plus')}<span>${esc(tr('add_music'))}</span></button>
    </footer>
  </aside>
  <main class="vd-player-stage" data-stage>
    <div class="vd-player-glow"></div>
    <canvas class="vd-player-canvas" data-visualizer aria-label="${esc(tr('visualizer'))}" role="img"></canvas>
    <div class="vd-player-stage-top">
      <div class="vd-player-scene-switch">${button('data-scene="-1"', 'back', tr('scene_previous'))}<button type="button" class="vd-player-scene-name" data-visualizer-mode title="${esc(tr('visuals'))}"></button>${button('data-scene="1"', 'forward', tr('scene_next'))}</div>
      ${button('data-cinema', 'expand', tr('cinema'))}
    </div>
    <button type="button" class="vd-player-motion" data-motion hidden>${icon('play')}<span>${esc(tr('motion_start'))}</span><small>${esc(tr('motion_hint'))}</small></button>
    <p class="vd-player-lyric" data-stage-lyric aria-hidden="true"></p>
    <div class="vd-player-now" data-now>
      <span class="vd-player-cover"><img alt="" data-stage-cover draggable="false"></span>
      <div><h2 class="vd-player-title" data-title></h2><p class="vd-player-artist" data-artist></p><p class="vd-player-facts" data-facts></p></div>
    </div>
  </main>
  <section class="vd-player-library" data-library hidden></section>
  <aside class="vd-player-panel" data-side hidden></aside>
  <footer class="vd-player-bar">
    <div class="vd-player-timeline"><span data-current>0:00</span><div data-seek></div><span data-duration>0:00</span></div>
    <div class="vd-player-controls">
      <div class="vd-player-song">
        <button type="button" class="vd-player-song-art" data-open-stage aria-label="${esc(tr('now'))}" title="${esc(tr('now'))}"><img alt="" data-bar-cover draggable="false">${icon('expand')}</button>
        <div class="vd-player-song-text"><strong data-bar-title></strong><span data-bar-artist></span></div>
        ${button('data-heart', 'heart', tr('like'), 'vd-player-heart')}
      </div>
      <div class="vd-player-transport">
        ${button('data-shuffle aria-pressed="false"', 'shuffle', tr('shuffle'))}
        ${button('data-prev', 'prev', tr('previous'))}
        <button type="button" class="vd-player-play" data-play aria-label="${esc(tr('play'))}">${icon('play')}</button>
        ${button('data-next', 'next', tr('next'))}
        ${button('data-repeat', 'repeat', tr('repeat_off'))}
      </div>
      <div class="vd-player-tools">
        <button type="button" class="vd-player-chip" data-sleep-chip hidden>${icon('moon')}<span></span></button>
        <button type="button" class="vd-player-chip" data-speed aria-label="${esc(tr('speed'))}" title="${esc(tr('speed'))}">1×</button>
        <span class="vd-player-volume">${button('data-mute', 'volume', tr('mute'))}<input type="range" min="0" max="1" step="0.01" data-volume aria-label="${esc(tr('volume'))}"></span>
        ${button('data-panel="queue" aria-pressed="false"', 'queue', tr('queue'))}
        ${button('data-panel="lyrics" aria-pressed="false"', 'lyrics', tr('lyrics'))}
        ${button('data-panel="sound" data-eq-toggle aria-pressed="false"', 'sound', tr('sound'))}
        ${button('data-panel="visuals" aria-pressed="false"', 'visuals', tr('visuals'))}
      </div>
    </div>
  </footer>
  <div class="vd-player-toast" data-toast role="status" aria-live="polite" hidden></div>
  <audio data-deck="0" preload="auto"></audio>
  <audio data-deck="1" preload="auto"></audio>
</div>`;

        const root = host.querySelector('[data-player]');
        const find = selector => root.querySelector(selector);
        const els = {
            stage: find('[data-stage]'), library: find('[data-library]'), panel: find('[data-side]'), canvas: find('[data-visualizer]'),
            glow: host.querySelector('.vd-player-glow'), title: find('[data-title]'), artist: find('[data-artist]'), facts: find('[data-facts]'),
            cover: find('[data-stage-cover]'), barCover: find('[data-bar-cover]'), barTitle: find('[data-bar-title]'), barArtist: find('[data-bar-artist]'),
            play: find('[data-play]'), current: find('[data-current]'), duration: find('[data-duration]'), search: find('[data-search]'), heart: find('[data-heart]'),
            shuffle: find('[data-shuffle]'), repeat: find('[data-repeat]'), volume: find('[data-volume]'), mute: find('[data-mute]'), speed: find('[data-speed]'),
            scan: find('[data-scan]'), playlists: find('[data-playlists]'), lyric: find('[data-stage-lyric]'), motion: find('[data-motion]'), toast: find('[data-toast]'),
            sceneName: find('[data-visualizer-mode]'), sleep: find('[data-sleep-chip]'), now: find('[data-now]')
        };
        const on = (target, name, handler, options) => { target.addEventListener(name, handler, options); cleanup.push(() => target.removeEventListener(name, handler, options)); };

        function mediaURL(file) {
            if (typeof context.mediaPreviewURL === 'function') { const url = context.mediaPreviewURL(file); if (url) return url; }
            return file.web_path || file.url || '/api/desktop/download?path=' + encodeURIComponent(file.path || '') + '&inline=1';
        }

        const calm = () => !prefs.forceMotion && !window.AudioPlayerVisualizer.motionAllowed();

        let saveTimer = 0;
        function savePrefs() {
            clearTimeout(saveTimer);
            saveTimer = setTimeout(() => kit.savePrefs(prefs), 250);
        }

        let toastTimer = 0;
        function say(text, bad) {
            els.toast.textContent = text;
            els.toast.hidden = false;
            els.toast.classList.toggle('is-error', !!bad);
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { els.toast.hidden = true; }, bad ? 5200 : 2600);
        }

        // Runs a change on the server; false means it was refused.
        async function guard(work) {
            try {
                await work;
                return true;
            } catch (error) {
                if (!state.disposed) say(tr('save_failed'), true);
                return false;
            }
        }

        // ---- queue

        const currentTrack = () => (queue.items[queue.index] ? queue.items[queue.index].track : null);
        const entry = track => ({ id: ++queue.serial, track });

        function shuffled(items) {
            const out = items.slice();
            for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; }
            return out;
        }

        function setQueue(tracks, index) {
            const items = tracks.map(entry);
            queue.order = items.slice();
            if (prefs.shuffle && items.length > 1) {
                const first = items[Math.max(0, index)];
                queue.items = [first].concat(shuffled(items.filter(item => item !== first)));
                queue.index = 0;
            } else {
                queue.items = items;
                queue.index = Math.max(0, index);
            }
        }

        // index -1 plays the songs in random order.
        function playList(tracks, index) {
            if (!tracks || !tracks.length) return;
            const track = tracks[index];
            if (track && track === currentTrack()) { toggle(); return; }
            const quiet = !engine.playing;
            if (index < 0) { prefs.shuffle = true; syncModes(); index = Math.floor(Math.random() * tracks.length); }
            setQueue(tracks, index);
            // Starting from silence leads to the stage; while music plays, the
            // reader stays where they are.
            if (quiet) show({ name: 'now' });
            playAt(queue.index);
            panels.queue(true);
        }

        function playAt(index, paused, at) {
            const item = queue.items[index];
            if (!item) return Promise.resolve();
            queue.index = index;
            state.peek = null;
            return engine.load(item.track, !paused, at);
        }

        function enqueue(tracks, next) {
            const items = tracks.map(entry);
            const idle = !queue.items.length;
            queue.items.splice(next ? queue.index + 1 : queue.items.length, 0, ...items);
            queue.order.push(...items);
            engine.refreshNext();
            if (idle) playAt(0); else say(tr(next ? 'added_next' : 'added_queue', { count: tracks.length }));
            panels.queue('moved');
        }

        function moveInQueue(from, to) {
            const current = queue.items[queue.index];
            queue.items.splice(to, 0, queue.items.splice(from, 1)[0]);
            queue.index = queue.items.indexOf(current);
            engine.refreshNext();
            panels.queue('moved');
        }

        function removeAt(index) {
            const [gone] = queue.items.splice(index, 1);
            queue.order = queue.order.filter(item => item !== gone);
            if (index < queue.index) queue.index -= 1;
            else if (index === queue.index) {
                if (!queue.items.length) { clearQueue(); return; }
                playAt(Math.min(index, queue.items.length - 1), !engine.playing);
            } else engine.refreshNext();
            panels.queue('moved');
        }

        function clearQueue() {
            queue.items = [];
            queue.order = [];
            queue.index = -1;
            engine.stop();
            panels.queue(true);
        }

        // What follows on its own. Endless play adds fitting songs at the end.
        function following() {
            if (!queue.items.length) return -1;
            if (prefs.repeat === 'one') return queue.index;
            if (queue.index + 1 < queue.items.length) return queue.index + 1;
            if (prefs.repeat === 'all') return 0;
            if (!prefs.endless || !lib.scanned) return -1;
            // Once everything has been heard, only the later half stays out.
            const heard = queue.items.slice(-200).map(item => item.track.path);
            const pick = skip => lib.similar(currentTrack(), new Set(skip), 12);
            let more = pick(heard);
            if (!more.length) more = pick(heard.slice(-Math.ceil(lib.tracks.length / 2)));
            more = more.map(entry);
            if (!more.length) return -1;
            queue.items.push(...more);
            queue.order.push(...more);
            panels.queue('moved');
            return queue.index + 1;
        }

        function next() {
            if (!queue.items.length) return;
            let index = prefs.repeat === 'one' ? queue.index + 1 : following();
            if (index >= queue.items.length) index = 0;
            if (index < 0) { engine.seek(engine.duration); return; }
            playAt(index);
        }

        function previousSong() {
            if (!queue.items.length) return;
            if (engine.time > 4 || (queue.index === 0 && prefs.repeat !== 'all')) { engine.seek(0); return; }
            playAt((queue.index - 1 + queue.items.length) % queue.items.length);
        }

        function setShuffle(value) {
            prefs.shuffle = value;
            const current = queue.items[queue.index];
            if (current) {
                if (value) queue.items = [current].concat(shuffled(queue.items.filter(item => item !== current)));
                else { const alive = new Set(queue.items); queue.items = queue.order.filter(item => alive.has(item)); }
                queue.index = queue.items.indexOf(current);
                engine.refreshNext();
                panels.queue('moved');
            }
            syncModes();
            savePrefs();
        }

        function toggle() {
            if (currentTrack()) { engine.toggle(); return; }
            const tracks = state.view !== 'now' && lib.tracks.length ? lib.tracks : lib.search('');
            if (tracks.length) playList(tracks, prefs.shuffle ? -1 : 0);
        }

        // ---- engine and library

        const eq = window.AudioPlayerEQ.createStore();
        const engine = window.AudioPlayerEngine.create({
            decks: [find('[data-deck="0"]'), find('[data-deck="1"]')], eq: window.AudioPlayerEQ,
            canMix: track => kit.isSameOrigin(track.url),
            onState: onStatus, onTime, onTrack, onGraph: applyEq,
            async next() {
                const index = following();
                const item = queue.items[index];
                if (!item) return null;
                await lib.prepare(item.track).catch(() => {});
                await Promise.race([lib.analysisOf(item.track), new Promise(resolve => setTimeout(resolve, 5000))]);
                if (queue.items.indexOf(item) < 0) return null;
                state.peek = item;
                return item.track;
            },
            advance() { if (state.peek) queue.index = queue.items.indexOf(state.peek); state.peek = null; },
            onSleep: () => { say(tr('sleep_done')); panels.sync(); syncSleep(); }
        });
        const lib = window.AudioPlayerLibrary.create({ api, mediaURL, onChange: onLibrary });

        function onLibrary(kind, detail) {
            if (state.disposed) return;
            if (kind === 'favourites') {
                if (state.view === 'favourites') views.refresh(); else views.repaint();
                panels.queue(false);
                syncHeart();
                if (detail === currentTrack()) syncHeart();
            } else if (kind === 'stats') { if (state.view === 'history') views.refresh(); } else {
                views.refresh();
                if (kind === 'tags') { panels.queue(false); renderSong(); }
            }
            renderRail();
        }

        function applyEq() {
            if (engine.chain) window.AudioPlayerEQ.applyToChain(engine.chain, engine.context, eq.snapshot(), !engine.playing);
            find('[data-eq-toggle]').classList.toggle('is-lit', eq.isEffective() || isShaped(engine.effects));
        }

        const isShaped = fx => fx.bass > 0 || fx.air > 0 || fx.width !== 100 || fx.wet > 0 || fx.night;

        function onStatus(status) {
            const playing = engine.playing;
            const track = currentTrack();
            root.classList.toggle('is-playing', playing);
            clearTimeout(state.busy);
            if (status === 'buffering') state.busy = setTimeout(() => root.classList.add('is-buffering'), 400);
            else root.classList.remove('is-buffering');
            if (state.shownPlaying !== playing) {
                state.shownPlaying = playing;
                els.play.innerHTML = icon(playing ? 'pause' : 'play');
                els.play.setAttribute('aria-label', tr(playing ? 'pause' : 'play'));
                els.play.title = tr(playing ? 'pause' : 'play');
            }
            if (state.viz) state.viz.setPlaying(playing);
            if (status === 'playing') state.errors = 0;
            if (status === 'paused' || status === 'ended') saveSession();
            if (status === 'error' && track) {
                say(tr('play_failed', { title: track.title }), true);
                // A broken file must not end the evening.
                if (engine.failed && (state.errors += 1) < 4 && queue.items.length > 1) setTimeout(() => { if (engine.status === 'error' && currentTrack() === track) next(); }, 1400);
            }
            wakeUp();
            claimSession();
            updateMenus();
        }

        function onTime(time, duration) {
            const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
            wave.setTime(time, length);
            const now = kit.formatTime(time);
            const total = kit.formatTime(length);
            if (els.current.textContent !== now) els.current.textContent = now;
            if (els.duration.textContent !== total) els.duration.textContent = total;
            const track = currentTrack();
            if (track && length && !track.duration) { track.duration = length; panels.queue(false); views.repaint(); }
            if (track && !state.counted && length && time > Math.min(60, length / 2)) { state.counted = true; lib.played(track); }
            panels.time(time);
            if (engine.sleep) syncSleep();
        }

        function onTrack(track) {
            state.counted = false;
            views.markCurrent();
            panels.queue(false);
            panels.track();
            wave.setLoop(null);
            wave.setData(track && track.analysis ? track.analysis : null);
            renderSong(true);
            saveSession();
            if (!track) return;
            const still = () => !state.disposed && currentTrack() === track;
            lib.prepare(track).catch(() => {}).then(() => { if (still()) paintCover(track, still); });
            lib.analysisOf(track).then(analysis => {
                if (!still() || !analysis) return;
                wave.setData(analysis);
                engine.refreshTrack(track);
                renderFacts(track);
            });
        }

        // ---- song on stage and in the bar

        async function paintCover(track, still) {
            renderSong();
            const small = await lib.coverOf(track);
            if (!still()) return;
            setImage(els.barCover, small.url);
            setPalette(small.palette);
            claimSession(small.url);
            const large = await lib.largeCover(track);
            if (!still()) return;
            setImage(els.cover, large ? large.src : small.url);
            if (large && state.viz) { state.coverImage = large; state.viz.setCover(large); }
        }

        function setImage(image, url) {
            if (image.getAttribute('src') !== url) image.src = url;
        }

        function renderSong(fresh) {
            const track = currentTrack();
            const title = track ? track.title : tr('no_track');
            const artist = track ? track.artist : '';
            root.classList.toggle('has-song', !!track);
            [els.title, els.barTitle].forEach(element => { if (element.textContent !== title) element.textContent = title; });
            els.artist.textContent = track ? [track.artist, track.album].filter(Boolean).join(' · ') : '';
            els.barArtist.textContent = artist || (track ? kit.baseName(track.folder) : '');
            els.barTitle.title = title;
            renderFacts(track);
            syncHeart();
            if (!fresh) return;
            if (!track) { els.cover.removeAttribute('src'); els.barCover.removeAttribute('src'); setPalette(null); }
            if (!calm()) { els.now.classList.remove('is-new'); void els.now.offsetWidth; els.now.classList.add('is-new'); }
        }

        function renderFacts(track) {
            const facts = [];
            if (track) {
                const info = track.info || {};
                if (track.year) facts.push(track.year);
                if (track.genre) facts.push(track.genre);
                if (info.codec) facts.push([info.codec, info.sampleRate ? String(info.sampleRate / 1000).slice(0, 5) + ' kHz' : '', info.bits ? info.bits + ' bit' : ''].filter(Boolean).join(' '));
                if (track.analysis && track.analysis.bpm) facts.push(Math.round(track.analysis.bpm) + ' BPM');
            }
            els.facts.textContent = facts.join('   ');
        }

        function setPalette(palette) {
            state.palette = palette && palette.length ? palette : FALLBACK_PALETTE;
            applyColours();
            if (state.viz) state.viz.setPalette(state.palette);
        }

        // The cover colours the controls; readable() keeps every use legible on
        // the surface of the active theme.
        function applyColours() {
            const text = (getComputedStyle(root).color.match(/[\d.]+/g) || [255, 255, 255]).slice(0, 3).map(Number);
            state.dark = kit.luminance(text) > 0.35;
            const [first, second] = [state.palette[0], state.palette[1] || state.palette[0]].map(rgb => kit.readable(rgb, state.dark));
            const bright = kit.readable(state.palette[0], true);
            state.colours = { low: first, high: second, idle: `rgba(${text.join(',')},.3)` };
            const css = rgb => `rgb(${rgb.map(Math.round).join(' ')})`;
            root.style.setProperty('--pl-cover', css(first));
            root.style.setProperty('--pl-cover-2', css(second));
            root.style.setProperty('--pl-stage', css(bright));
            root.style.setProperty('--pl-on-cover', kit.luminance(first) > 0.3 ? '#0b0d10' : '#fff');
            wave.repaint();
        }

        function syncHeart() {
            const track = currentTrack();
            const loved = !!track && lib.isFavourite(track);
            els.heart.disabled = !track || readonly;
            els.heart.innerHTML = icon(loved ? 'heartFull' : 'heart');
            els.heart.classList.toggle('is-on', loved);
            els.heart.setAttribute('aria-label', tr(loved ? 'unlike' : 'like'));
            els.heart.title = tr(loved ? 'unlike' : 'like');
        }

        function syncModes() {
            els.shuffle.classList.toggle('is-lit', prefs.shuffle);
            els.shuffle.setAttribute('aria-pressed', String(prefs.shuffle));
            els.repeat.classList.toggle('is-lit', prefs.repeat !== 'off');
            els.repeat.dataset.repeatState = prefs.repeat;
            els.repeat.innerHTML = icon(prefs.repeat === 'one' ? 'repeatOne' : 'repeat');
            const label = tr('repeat_' + prefs.repeat);
            els.repeat.setAttribute('aria-label', label);
            els.repeat.title = label;
            els.speed.textContent = kit.formatSpeed(prefs.speed);
            els.speed.classList.toggle('is-lit', prefs.speed !== 1);
            const silent = prefs.muted || prefs.volume === 0;
            els.mute.innerHTML = icon(silent ? 'mute' : 'volume');
            els.mute.setAttribute('aria-label', tr(silent ? 'unmute' : 'mute'));
            els.mute.title = tr(silent ? 'unmute' : 'mute');
            els.volume.value = String(silent ? 0 : prefs.volume);
            els.volume.style.setProperty('--fill', (silent ? 0 : prefs.volume * 100).toFixed(0) + '%');
        }

        function syncSleep() {
            const sleep = engine.sleep;
            els.sleep.hidden = !sleep;
            if (!sleep) return;
            const text = sleep.atEnd ? tr('sleep_track') : tr('minutes', { count: Math.max(1, Math.ceil((sleep.until - Date.now()) / 60000)) });
            if (els.sleep.lastElementChild.textContent !== text) els.sleep.lastElementChild.textContent = text;
            els.sleep.title = tr('sleep');
        }

        function setVolume(value, muted) {
            prefs.volume = kit.clamp(value, 0, 1);
            prefs.muted = !!muted;
            engine.setVolume(prefs.volume);
            engine.setMuted(prefs.muted);
            syncModes();
            savePrefs();
        }

        // Every setting of the panels runs through here.
        function change(id, value) {
            if (['bass', 'air', 'width', 'wet', 'space', 'night'].includes(id)) {
                engine.setEffects(id === 'space' && engine.effects.wet === 0 ? { space: value, wet: 28 } : { [id]: value });
                prefs.effects = engine.effects;
                applyEq();
            } else if (id === 'sleep') {
                engine.setSleep(value);
                syncSleep();
                if (value) say(value === 'track' ? tr('sleep_track') : tr('sleep_set', { count: value }));
            } else if (id === 'change') {
                prefs.sceneChange = value;
                if (state.viz) state.viz.setAuto(value);
            } else if (id === 'motion') {
                prefs.forceMotion = value;
                if (state.viz) state.viz.setForceMotion(value);
                syncMotion();
            } else {
                prefs[id] = value;
                const apply = {
                    crossfade: engine.setCrossfade, speed: engine.setSpeed, keepPitch: engine.setKeepPitch, normalize: engine.setNormalize, skipSilence: engine.setSkipSilence,
                    endless: engine.refreshNext, intensity: v => state.viz && state.viz.setIntensity(v), quality: applyQuality,
                    stageLyrics: () => { stageLyric(''); panels.stageLyrics(); }, stageInfo: () => root.classList.toggle('hide-info', !value)
                }[id];
                if (apply) apply(value);
            }
            syncModes();
            panels.sync();
            savePrefs();
            updateMenus();
        }

        // ---- stage

        function buildStage() {
            state.viz = window.AudioPlayerVisualizer.create(els.canvas, {
                mode: prefs.mode, quality: prefs.quality, intensity: prefs.intensity, palette: state.palette, surface: els.stage, root,
                forceMotion: prefs.forceMotion, autoSeconds: prefs.sceneChange, getAnalyser: () => engine.analyser,
                onMode: syncScene, onMotion: syncMotion,
                onEnergy: (bass, energy) => {
                    const pulse = Math.max(0, Math.min(1, (Number(bass) || 0) * 0.78 + (Number(energy) || 0) * 0.30));
                    // The pulse belongs to the glow, not to the player root. An
                    // inherited custom property is written on every frame, and a
                    // write on the root invalidates the style of the whole
                    // player subtree, so the entire desktop stalls.
                    const pulseTarget = els.glow || root;
                    pulseTarget.style.setProperty('--pl-pulse', pulse.toFixed(3));
                }
            });
            p.viz = state.viz;
            root.dataset.renderer = state.viz.kind;
            state.viz.setPlaying(engine.playing);
            if (state.coverImage) state.viz.setCover(state.coverImage);
            if (state.view !== 'now') state.viz.stop();
            syncScene(prefs.mode);
            syncMotion();
        }

        // A canvas keeps the kind of its first context, so a change between
        // the GPU and the 2D renderer needs a new element.
        function applyQuality(quality) {
            if (state.viz.kind === 'webgl') { state.viz.setQuality(quality); return; }
            state.viz.destroy();
            const fresh = els.canvas.cloneNode(false);
            els.canvas.replaceWith(fresh);
            els.canvas = fresh;
            buildStage();
        }

        function syncScene(mode) {
            prefs.mode = mode;
            root.dataset.scene = mode;
            els.sceneName.textContent = tr('mode_' + mode);
            panels.sync();
            savePrefs();
            updateMenus();
        }

        function setScene(mode) {
            if (state.view !== 'now') show({ name: 'now' });
            state.viz.setMode(mode);
        }

        function stepScene(step) {
            const modes = window.AudioPlayerVisualizer.MODES;
            setScene(modes[(modes.indexOf(state.viz.mode()) + step + modes.length) % modes.length]);
        }

        function syncMotion() {
            els.motion.hidden = !state.viz || !state.viz.motionReduced();
            root.classList.toggle('is-calm', calm());
        }

        function stageLyric(text) {
            const value = prefs.stageLyrics ? text : '';
            if (els.lyric.textContent === value) return;
            els.lyric.textContent = value;
            els.lyric.classList.remove('is-new');
            if (value && !calm()) { void els.lyric.offsetWidth; els.lyric.classList.add('is-new'); }
        }

        function wakeUp() {
            root.classList.remove('is-idle');
            clearTimeout(state.idle);
            if (state.cinema && engine.playing) state.idle = setTimeout(() => { if (state.cinema && !root.matches(':has(:focus-visible)')) root.classList.add('is-idle'); }, IDLE_MS);
        }

        async function setCinema(wanted) {
            if (wanted === state.cinema) return;
            state.cinema = wanted;
            root.classList.toggle('is-cinema', wanted);
            find('[data-cinema]').innerHTML = icon(wanted ? 'shrink' : 'expand');
            if (wanted) {
                show({ name: 'now' });
                openPanel('', true);
                try { await root.requestFullscreen({ navigationUI: 'hide' }); } catch (_) { /* fills the window instead */ }
            } else if (document.fullscreenElement === root) await document.exitFullscreen().catch(() => {});
            wakeUp();
            applyColours();
            root.focus({ preventScroll: true });
        }

        // ---- navigation

        function show(view) {
            const stage = view.name === 'now';
            state.view = view.name;
            root.dataset.view = view.name;
            els.stage.hidden = !stage;
            els.library.hidden = stage;
            if (state.viz) { if (stage) state.viz.start(); else state.viz.stop(); }
            if (!stage) { state.library = view; views.show(view); }
            if (view.name !== 'search') {
                if (els.search.value) els.search.value = '';
                state.before = view;
                prefs.view = view;
                savePrefs();
            }
            renderRail();
        }

        function openPanel(tab, silent) {
            els.panel.hidden = !tab;
            root.classList.toggle('has-panel', !!tab);
            panels.open(tab);
            root.querySelectorAll('[data-panel]').forEach(item => {
                item.setAttribute('aria-pressed', String(item.dataset.panel === tab));
                item.classList.toggle('is-open', item.dataset.panel === tab);
            });
            if (silent) return;
            prefs.panel = tab || 'none';
            savePrefs();
        }

        const togglePanel = tab => openPanel(panels.tab === tab && !els.panel.hidden ? '' : tab);

        function renderRail() {
            const active = state.view === 'album' ? 'albums' : state.view === 'artist' ? 'artists' : state.view;
            root.querySelectorAll('[data-nav]').forEach(item => {
                if (item.dataset.nav === active) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
            });
            const count = (id, value) => { find(`[data-count="${id}"]`).textContent = value || ''; };
            count('songs', lib.tracks.length);
            count('favourites', lib.favourites().length);
            const open = state.view === 'playlist' ? views.view.key : '';
            const html = lib.playlists.map(list => `<button type="button" data-playlist="${esc(list.path)}"${list.path === open ? ' aria-current="page"' : ''} title="${esc(list.name)}">${icon('playlist')}<span>${esc(list.name)}</span><small>${list.paths ? lib.tracksOf(list).length : ''}</small></button>`).join('')
                || `<p>${esc(tr('no_playlists'))}</p>`;
            if (state.railHTML !== html) { state.railHTML = html; els.playlists.innerHTML = html; }
            els.scan.textContent = !lib.scanned ? tr('loading') : lib.pending ? tr('reading_tags', { count: lib.pending }) : lib.truncated ? tr('truncated', { count: lib.tracks.length }) : lib.tracks.length ? kit.formatTime(lib.tracks.reduce((sum, track) => sum + (track.duration || 0), 0)) : '';
        }

        // ---- menus

        const readonly = context.readonly === true;
        const canImport = !readonly && typeof context.importFilesFromHost === 'function';

        function menu(x, y, items) {
            if (typeof context.showContextMenu !== 'function') return;
            context.showContextMenu(x, y, items);
            // Only children of the fullscreen element are visible there.
            const open = document.fullscreenElement === root && document.querySelector('body > .vd-context-menu');
            if (open) root.appendChild(open);
        }

        function playlistItems(tracks) {
            return lib.playlists.map(list => ({ id: list.path, label: list.name, icon: 'music', action: async () => { if (await guard(lib.setPlaylist(list, paths => paths.concat(tracks.map(track => track.path))))) say(tr('added_playlist', { name: list.name })); } }))
                .concat([{ id: 'new', label: tr('new_playlist'), icon: 'plus', action: () => newPlaylist(tracks) }]);
        }

        function songMenu(track, options) {
            const from = options.from;
            const items = [
                { id: 'next', label: tr('play_next'), icon: 'play', action: () => enqueue([track], true) },
                { id: 'queue', label: tr('add_queue'), icon: 'plus', action: () => enqueue([track], false) }
            ];
            if (!readonly) {
                items.push({ id: 'playlist', label: tr('add_playlist'), icon: 'music', items: playlistItems([track]) });
                items.push({ id: 'heart', label: tr(lib.isFavourite(track) ? 'unlike' : 'like'), icon: 'star', action: () => toggleFavourite(track) });
            }
            items.push({ separator: true });
            const album = lib.albums().find(group => group.tracks.includes(track));
            const artist = track.artist && lib.artists().find(group => group.tracks.includes(track));
            if (album && from !== 'album') items.push({ id: 'album', label: tr('open_album'), icon: 'audio', action: () => show({ name: 'album', key: album.key }) });
            if (artist && from !== 'artist') items.push({ id: 'artist', label: tr('open_artist'), icon: 'user', action: () => show({ name: 'artist', key: artist.key }) });
            if (track.folder.startsWith(LIBRARY_FOLDER) && from !== 'folders') items.push({ id: 'folder', label: tr('open_folder'), icon: 'folder', action: () => show({ name: 'folders', key: track.folder }) });
            return items.concat(options.extra && options.extra.length ? [{ separator: true }].concat(options.extra) : []);
        }

        function groupMenu(tracks) {
            const items = [
                { id: 'play', label: tr('play_all'), icon: 'play', action: () => playList(tracks, 0) },
                { id: 'next', label: tr('play_next'), icon: 'play', action: () => enqueue(tracks, true) },
                { id: 'queue', label: tr('add_queue'), icon: 'plus', action: () => enqueue(tracks, false) }
            ];
            if (!readonly) items.push({ id: 'playlist', label: tr('add_playlist'), icon: 'music', items: playlistItems(tracks) });
            return items;
        }

        async function toggleFavourite(track) {
            if (track && !readonly) await guard(lib.toggleFavourite(track));
        }

        async function ask(title, value) {
            await setCinema(false);
            return typeof context.promptDialog === 'function' ? context.promptDialog(title, value || '') : null;
        }

        async function newPlaylist(tracks) {
            const name = await ask(tr('playlist_name'), '');
            if (!name || state.disposed) return;
            let list = null;
            if (await guard(lib.createPlaylist(name, (tracks || []).map(track => track.path)).then(made => { list = made; })) && list) {
                say(tr('playlist_created', { name: list.name }));
                if (!tracks || !tracks.length) show({ name: 'playlist', key: list.path });
            }
        }

        async function renamePlaylist(list) {
            const name = await ask(tr('playlist_name'), list.name);
            if (name && await guard(lib.renamePlaylist(list, name))) show({ name: 'playlist', key: list.path });
        }

        async function deletePlaylist(list) {
            const sure = typeof context.confirmDialog !== 'function' || await context.confirmDialog(tr('delete_playlist'), tr('delete_playlist_ask', { name: list.name }));
            if (sure && await guard(lib.deletePlaylist(list))) show({ name: 'songs' });
        }

        async function addMusic() {
            if (!canImport) return;
            const result = await context.importFilesFromHost({ path: LIBRARY_FOLDER, multiple: true, accept: 'audio/*,.flac,.opus,.ogg,.m4a,.lrc' }).catch(() => ({ failed: true }));
            if (state.disposed || !result || (result.canceled && !result.files?.length)) return;
            if (result.failed) say(tr('save_failed'), true); else await lib.scan({ afterImport: true });
        }

        function updateMenus() {
            clearTimeout(state.menus);
            state.menus = setTimeout(setMenus, 60);
        }

        function setMenus() {
            if (state.disposed || typeof context.setWindowMenus !== 'function') return;
            const item = (id, label, symbol, shortcut, action, checked) => ({ id, label, icon: symbol, shortcut, action, checked: !!checked });
            context.setWindowMenus(windowId, [
                { id: 'playback', labelKey: 'desktop.menu_playback', items: [
                    item('play-pause', tr(engine.playing ? 'pause' : 'play'), engine.playing ? 'pause' : 'play', 'K', toggle),
                    item('next', tr('next'), 'next', 'N', next), item('previous', tr('previous'), 'previous', 'P', previousSong), { type: 'separator' },
                    item('shuffle', tr('shuffle'), 'shuffle', 'S', () => setShuffle(!prefs.shuffle), prefs.shuffle),
                    item('repeat', tr('repeat_' + prefs.repeat), 'repeat', 'R', cycleRepeat, prefs.repeat !== 'off'),
                    item('loop', tr('loop'), 'repeat', 'B', cycleLoop, engine.loop), { type: 'separator' },
                    item('heart', tr('like'), 'star', 'H', () => toggleFavourite(currentTrack()), currentTrack() && lib.isFavourite(currentTrack()))
                ] },
                { id: 'view', labelKey: 'desktop.menu_view', items: [
                    item('cinema', tr('cinema'), 'monitor', 'F', () => setCinema(!state.cinema), state.cinema),
                    ...[['queue', 'Q'], ['lyrics', 'L'], ['sound', 'E'], ['visuals', 'G']].map(([id, key]) => item('panel-' + id, tr(id), '', key, () => togglePanel(id), panels.tab === id)),
                    { type: 'separator' },
                    ...window.AudioPlayerVisualizer.MODES.map((mode, i) => item('mode-' + mode, tr('mode_' + mode), '', String((i + 1) % 10), () => setScene(mode), prefs.mode === mode))
                ] },
                { id: 'library', label: tr('library'), items: [
                    ...NAV.slice(1).map(([id]) => item('go-' + id, tr(id), '', '', () => show({ name: id }), state.view === id)), { type: 'separator' },
                    ...(readonly ? [] : [item('new-playlist', tr('new_playlist'), 'plus', '', () => newPlaylist([]))]),
                    ...(canImport ? [item('import', tr('add_music'), 'upload', '', addMusic)] : []),
                    item('reload', tr('reload'), 'refresh', '', () => lib.scan())
                ] }
            ]);
        }

        function cycleRepeat() {
            prefs.repeat = REPEAT[(REPEAT.indexOf(prefs.repeat) + 1) % REPEAT.length];
            engine.refreshNext();
            syncModes();
            savePrefs();
            updateMenus();
        }

        function cycleLoop() {
            if (!currentTrack()) return;
            const loop = engine.cycleLoop();
            wave.setLoop(loop);
            say(tr(!loop ? 'loop_off' : loop.b ? 'loop_on' : 'loop_start'));
            updateMenus();
        }

        // ---- system integration

        let artwork = '';
        function claimSession(url) {
            if (url) artwork = url;
            const session = window.AuraDesktopMediaSession;
            if (!session) return;
            const track = currentTrack();
            try {
                session.claim(state, {
                    priority: 60,
                    activate: engine.playing,
                    playbackState: engine.playing ? 'playing' : track ? 'paused' : 'none',
                    status: engine.status,
                    metadata: track ? { title: track.title, artist: track.artist || '', album: track.album || '', artwork: artwork ? [{ src: artwork }] : [] } : null,
                    handlers: {
                        play: () => { if (!engine.playing) toggle(); },
                        pause: () => engine.pause(),
                        stop: () => { engine.pause(); engine.seek(0); },
                        previoustrack: previousSong,
                        nexttrack: next,
                        seekbackward: details => engine.seek(engine.time - (details && details.seekOffset ? details.seekOffset : 10)),
                        seekforward: details => engine.seek(engine.time + (details && details.seekOffset ? details.seekOffset : 10)),
                        seekto: details => { if (details && Number.isFinite(details.seekTime)) engine.seek(details.seekTime); }
                    }
                });
            } catch (_) { /* media session unavailable */ }
        }

        // Remembers queue and position, so the next start continues here.
        function saveSession() {
            if (!queue.items.length) { prefs.session = null; savePrefs(); return; }
            const from = Math.max(0, Math.min(queue.index - 50, queue.items.length - SESSION_SONGS));
            prefs.session = { paths: queue.items.slice(from, from + SESSION_SONGS).map(item => item.track.path), index: queue.index - from, time: Math.floor(engine.time) };
            savePrefs();
        }

        function restoreSession(session) {
            if (!session || !Array.isArray(session.paths) || queue.items.length) return;
            const wanted = session.paths[session.index];
            const tracks = session.paths.map(path => lib.byPath(path)).filter(Boolean);
            const index = tracks.findIndex(track => track.path === wanted);
            if (index < 0) return;
            queue.items = tracks.map(entry);
            queue.order = queue.items.slice();
            playAt(index, true, Math.max(0, Number(session.time) || 0));
            panels.queue(true);
        }

        async function openPath(path) {
            show({ name: 'now' });
            const folder = kit.folderOf(path);
            const same = track => track.path.toLowerCase() === path.toLowerCase();
            let tracks = folder === LIBRARY_FOLDER || folder.startsWith(LIBRARY_FOLDER + '/') ? lib.tracks.filter(track => track.folder === folder) : [];
            if (!tracks.some(same)) tracks = await lib.listFolder(folder).catch(() => []);
            if (state.disposed) return;
            let index = tracks.findIndex(same);
            if (index < 0) {
                const name = kit.baseName(path);
                const parts = kit.nameParts(name);
                tracks = [{ path, name, folder, url: mediaURL({ path, name, type: 'file' }), title: parts.title, artist: '', album: '', track: 0, disc: 0, duration: 0, info: {}, signature: '', size: 0 }];
                index = 0;
            }
            setQueue(tracks, index);
            playAt(queue.index);
            panels.queue(true);
        }

        // ---- wiring

        const p = {
            root, uid, t, tr, esc, icon, kit, lib, engine, eq, prefs, queue, readonly, canImport, viz: null, savePrefs, say, guard, calm, change, applyEq, toggle, show, menu,
            currentTrack, playList, playAt, removeAt, moveInQueue, clearQueue, songMenu, groupMenu, toggleFavourite, newPlaylist, renamePlaylist, deletePlaylist, addMusic, openPanel, setScene, stageLyric,
            asset: path => (window.AuraLazyAssets && window.AuraLazyAssets.versionedURL ? window.AuraLazyAssets.versionedURL(path) : path),
            cover(image, track) {
                if (image.track === track && image.wasTagged === !!track.tagged && image.getAttribute('src')) return;
                image.track = track;
                image.wasTagged = !!track.tagged;
                if (!lib.hasCover(track)) { image.removeAttribute('src'); return; }
                lib.coverOf(track).then(cover => { if (image.track === track && !state.disposed) setImage(image, cover.url); });
            }
        };
        const wave = window.AudioPlayerWave.create({ host: find('[data-seek]'), engine, kit, calm, label: tr('seek'), colours: () => state.colours || { low: [120, 160, 255], high: [200, 140, 255], idle: 'rgba(128,128,128,.4)' } });
        const views = window.AudioPlayerViews.create(p, els.library);
        const panels = window.AudioPlayerPanels.create(p, els.panel);

        on(root, 'click', event => {
            const target = event.target.closest('button');
            if (!target || !root.contains(target)) return;
            const data = target.dataset;
            if (data.nav) show({ name: data.nav });
            else if (data.playlist) show({ name: 'playlist', key: data.playlist });
            else if (data.panel) togglePanel(data.panel);
            else if (data.scene) stepScene(Number(data.scene));
            else if ('play' in data) toggle();
            else if ('next' in data) next();
            else if ('prev' in data) previousSong();
            else if ('shuffle' in data) setShuffle(!prefs.shuffle);
            else if ('repeat' in data) cycleRepeat();
            else if ('mute' in data) setVolume(prefs.volume || 0.5, !(prefs.muted || prefs.volume === 0));
            else if ('speed' in data) change('speed', SPEEDS[(SPEEDS.indexOf(prefs.speed) + 1) % SPEEDS.length]);
            else if ('heart' in data) toggleFavourite(currentTrack());
            else if ('openStage' in data) show(state.view === 'now' ? state.library || { name: 'albums' } : { name: 'now' });
            else if ('visualizerMode' in data) togglePanel('visuals');
            else if ('cinema' in data) setCinema(!state.cinema);
            else if ('motion' in data) change('motion', true);
            else if ('newPlaylist' in data) newPlaylist([]);
            else if ('import' in data) addMusic();
            else if ('reload' in data) lib.scan();
            else if ('sleepChip' in data) openPanel('sound');
            // After a click the keys belong to the player again, not to the
            // button; from the keyboard the focus stays where it is.
            if (event.detail > 0 && document.activeElement === target && !target.closest('[role="tablist"]')) root.focus({ preventScroll: true });
        });
        on(els.playlists, 'contextmenu', event => {
            const item = event.target.closest('[data-playlist]');
            const list = item && lib.playlists.find(entryList => entryList.path === item.dataset.playlist);
            if (!list) return;
            event.preventDefault();
            event.stopPropagation();
            menu(event.clientX, event.clientY, groupMenu(lib.tracksOf(list)).concat(readonly ? [] : [{ separator: true }, { id: 'rename', label: tr('rename'), icon: 'edit', action: () => renamePlaylist(list) }, { id: 'delete', label: tr('delete_playlist'), icon: 'trash', danger: true, action: () => deletePlaylist(list) }]));
        });
        on(els.volume, 'input', () => setVolume(Number(els.volume.value), false));
        on(find('.vd-player-volume'), 'wheel', event => { event.preventDefault(); setVolume(prefs.volume + (event.deltaY < 0 ? 0.05 : -0.05), false); }, { passive: false });
        let searchTimer = 0;
        on(els.search, 'input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                const text = els.search.value.trim();
                if (text) show({ name: 'search', key: text });
                else if (state.view === 'search') show(state.before || { name: 'songs' });
            }, 140);
        });
        on(els.search, 'keydown', event => {
            if (event.key === 'Escape') { els.search.value = ''; if (state.view === 'search') show(state.before || { name: 'songs' }); root.focus({ preventScroll: true }); } else if (event.key === 'ArrowDown' || event.key === 'Enter') views.focusList();
            else return;
            event.preventDefault();
            event.stopPropagation();
        });
        on(root, 'pointermove', wakeUp, { passive: true });
        on(els.canvas, 'dblclick', () => setCinema(!state.cinema));
        on(document, 'fullscreenchange', () => { if (state.cinema && !document.fullscreenElement) setCinema(false); });

        const KEYS = {
            k: toggle, n: next, p: previousSong, s: () => setShuffle(!prefs.shuffle), r: cycleRepeat, b: cycleLoop,
            m: () => setVolume(prefs.volume || 0.5, !(prefs.muted || prefs.volume === 0)), f: () => setCinema(!state.cinema), h: () => toggleFavourite(currentTrack()),
            v: () => stepScene(1), q: () => togglePanel('queue'), l: () => togglePanel('lyrics'), e: () => togglePanel('sound'), g: () => togglePanel('visuals')
        };
        on(root, 'keydown', event => {
            const target = event.target;
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || event.ctrlKey || event.metaKey || event.altKey) {
                if (event.ctrlKey && event.key.toLowerCase() === 'f') { event.preventDefault(); setCinema(false).then(() => els.search.focus()); }
                return;
            }
            const key = event.key;
            wakeUp();
            if (key === ' ') { if (target.closest('button')) return; toggle(); } else if (key === 'ArrowRight') engine.seek(engine.time + (event.shiftKey ? 30 : 5));
            else if (key === 'ArrowLeft') engine.seek(engine.time - (event.shiftKey ? 30 : 5));
            else if (key === 'ArrowUp') setVolume(prefs.volume + 0.05, false);
            else if (key === 'ArrowDown') setVolume(prefs.volume - 0.05, false);
            else if (key === '/') setCinema(false).then(() => els.search.focus());
            else if (key === 'Escape') { if (state.cinema) setCinema(false); else if (!els.panel.hidden) openPanel(''); else return; } else if (/^\d$/.test(key)) setScene(window.AudioPlayerVisualizer.MODES[(Number(key) + 9) % 10]);
            else if (event.shiftKey && key === 'V') stepScene(-1);
            else if (KEYS[key.toLowerCase()]) KEYS[key.toLowerCase()]();
            else return;
            event.preventDefault();
        });

        const themes = typeof MutationObserver === 'function' && document.body ? new MutationObserver(() => { if (!state.disposed) requestAnimationFrame(applyColours); }) : null;
        if (themes) themes.observe(document.body, { attributes: true, attributeFilter: ['data-accent', 'data-theme', 'data-scheme'] });

        function dispose() {
            if (state.disposed) return;
            saveSession();
            clearTimeout(saveTimer);
            kit.savePrefs(prefs);
            state.disposed = true;
            [toastTimer, searchTimer, state.idle, state.busy, state.menus].forEach(clearTimeout);
            if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
            if (themes) themes.disconnect();
            cleanup.forEach(undo => undo());
            state.viz.destroy();
            engine.dispose();
            wave.close();
            views.close();
            panels.close();
            lib.close();
            if (window.AuraDesktopMediaSession) window.AuraDesktopMediaSession.release(state);
            if (instances.get(windowId) === instance) instances.delete(windowId);
            if (typeof context.clearWindowMenus === 'function') context.clearWindowMenus(windowId);
        }

        // ---- start

        const session = prefs.session;
        engine.setVolume(prefs.volume);
        engine.setMuted(prefs.muted);
        engine.setSpeed(prefs.speed);
        engine.setKeepPitch(prefs.keepPitch);
        engine.setCrossfade(prefs.crossfade);
        engine.setNormalize(prefs.normalize);
        engine.setSkipSilence(prefs.skipSilence);
        engine.setEffects(prefs.effects);
        root.classList.toggle('hide-info', !prefs.stageInfo);
        find('[data-import]').hidden = !canImport;
        find('[data-new-playlist]').hidden = readonly;
        buildStage();
        applyColours();
        syncModes();
        applyEq();
        renderSong();
        setMenus();
        openPanel(prefs.panel !== 'none' && host.clientWidth >= PANEL_MIN_WIDTH ? prefs.panel : '', true);

        const instance = { state, engine, lib, queue, open: openPath, dispose };
        instances.set(windowId, instance);
        if (typeof context.registerWindowCleanup === 'function') context.registerWindowCleanup(windowId, dispose);

        const start = context.path;
        if (start) openPath(start);
        else show(prefs.view);
        lib.scan().then(() => { if (!state.disposed && !start) restoreSession(session); });
        setTimeout(() => { if (!state.disposed) root.focus({ preventScroll: true }); }, 0);
    }

    function open(windowId, context) {
        const instance = instances.get(windowId);
        if (instance && context && context.path) instance.open(context.path);
    }

    window.AudioPlayerApp = Object.freeze({ render, open, instances });
})();

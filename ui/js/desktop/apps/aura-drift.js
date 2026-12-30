/* Aura Drift - Virtual Desktop app shell, input, frame loop, lifecycle and debug API. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const instances = new Map();

    function showLoadError(root, t, details) {
        const overlay = document.createElement('div');
        overlay.className = 'agdrift-load-error';
        const panel = document.createElement('div');
        panel.className = 'agdrift-load-error-panel';
        const title = document.createElement('h2');
        title.textContent = t('desktop.app_error_title');
        const hint = document.createElement('p');
        hint.textContent = t('aura_drift.load_error_hint');
        const detail = document.createElement('code');
        detail.textContent = details.join(', ');
        const reload = document.createElement('button');
        reload.type = 'button';
        reload.className = 'agdrift-primary';
        reload.textContent = t('aura_drift.restart');
        reload.addEventListener('click', () => window.location.reload(), { once: true });
        panel.append(title, hint, detail, reload);
        overlay.appendChild(panel);
        root.appendChild(overlay);
    }

    const LOAD_DEADLINE_MS = 12000;
    /* The detailed plants of a track are fetched in the background. The race waits for them, so
       that no tree materialises in front of the driver with a hitch. */
    const WARM_DEADLINE_MS = 6000;
    /* The camera swing over the grid before the countdown (the 'intro' script of the camera). */
    const FLYIN_SECONDS = 3;

    function dispose(id) {
        const entry = instances.get(id);
        if (!entry) return;
        entry.teardown();
        window.removeEventListener('keydown', entry.onKeyDown, true);
        window.removeEventListener('keyup', entry.onKeyUp, true);
        window.removeEventListener('blur', entry.onBlur);
        document.removeEventListener('visibilitychange', entry.onVisibility);
        if (entry.observer) entry.observer.disconnect();
        entry.host.replaceChildren();
        instances.delete(id);
    }

    function render(host, id, context) {
        dispose(id);
        context = context || {};
        const t = typeof context.t === 'function' ? context.t : key => key;
        const isActive = typeof context.isActive === 'function' ? context.isActive : () => true;
        const readonly = !!context.readonly;

        /* DOM order: gl, world (2D fallback), hud, then touch and overlay from the UI. */
        const root = document.createElement('div');
        root.className = 'agdrift-root';
        const world = document.createElement('canvas');
        world.className = 'agdrift-world';
        const hudCanvas = document.createElement('canvas');
        hudCanvas.className = 'agdrift-hud';
        root.appendChild(world);
        root.appendChild(hudCanvas);
        host.replaceChildren(root);

        /* A stale service-worker cache can serve an older module-loader.js that predates one of the
           files the shell needs; fail visibly instead of leaving an empty dark window. The guard
           itself lives in aura-drift-shell-support.js, so a loader that does not know that file
           has to fail here as well. */
        const missing = !AD ? ['aura-drift-core.js'] :
            typeof AD.shellMissingModules === 'function' ? AD.shellMissingModules() : ['aura-drift-shell-support.js'];
        if (missing.length) {
            showLoadError(root, t, missing);
            return;
        }

        const labels = AD.shellLabels(t);
        const settings = AD.loadSettings();
        const bests = AD.loadBests(readonly);
        /* The career is optional: a stale loader without its module keeps the plain garage. */
        const career = AD.career ? AD.career.load(readonly) : null;

        /* Renderer: three.js when the vendor bundle and render3d are present and WebGL2
           works, else the Canvas 2D fallback (created only then). */
        let renderer = null, glCanvas = null, post = null, renderer3d = null;
        if (window.AuraDriftThree && typeof AD.createRenderer3D === 'function') {
            glCanvas = document.createElement('canvas');
            glCanvas.className = 'agdrift-gl';
            root.insertBefore(glCanvas, world);
            try { renderer = AD.createRenderer3D(glCanvas, settings, t); } catch (_) { renderer = null; }
            if (!renderer) { glCanvas.remove(); glCanvas = null; }
        }
        function attachSurfaces() {
            const three = !!renderer && renderer.kind === 'three';
            world.hidden = three;
            if (glCanvas) glCanvas.hidden = !three;
            post = three && renderer.post ? renderer.post : AD.shellNoopPost();
        }
        if (!renderer) renderer = AD.createRenderer(world, settings);
        attachSurfaces();

        const hud = AD.createHud(hudCanvas, labels, t);
        const audio = AD.createAudio(settings);
        /* Short sounds of the menus (hall lamps, fireworks): silent while the audio bank has no such call. */
        /* The voice commentary is optional: without the module the radio stays text. */
        const voice = typeof AD.createVoiceCommentary === 'function'
            ? AD.createVoiceCommentary({ audio: audio, enabled: settings.voice !== false }) : null;
        const camera = AD.createChaseCamera({ mode: settings.camera });
        const scheduler = AD.createScheduler();
        const timeWarp = AD.createTimeWarp({ reduced: false });
        const governor = AD.createQualityGovernor(settings.quality === 'auto' ? 'high' : settings.quality);
        if (settings.quality !== 'auto') governor.lock(settings.quality);
        const pressed = new Set();
        let rawSteer = 0;
        const wordingHistory = new Map();
        let finishes = 0, sidelines = [], lapTimes = [];
        let race = null, banter = null, cupIndex = 0, currentConfig = null, ui = null;
        let cupScores = [0, 0, 0, 0, 0, 0];
        let view = 'menu';             /* menu -> loading -> play -> results (the results panel overlays 'play') */
        let paused = false, raf = 0, last = 0, frozen = false, startToken = 0, assetsHeld = false;
        let running = false, hudBroken = false;
        let lastPose = null, aspect = 16 / 9, pausedGlAt = 0, inactive = false;
        let pendingResults = null, resultsShown = false, appliedQuality = settings.quality;
        let flyin = null, padDown = null;   /* seconds of the fly-in over the grid, null outside it; tells a fresh pad button */
        let onStage = false;           /* the results page stands in the hall, not over the track */
        let fetching = false;          /* the loading bar follows the asset manifests */
        let tier = governor.tier;
        let reducedMotion;
        function applyMotionPreference(reduce) {
            root.classList.toggle('is-reduced-motion', !!reduce);
            reducedMotion = !!(reduce || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
            timeWarp.reduced = reducedMotion;
        }
        applyMotionPreference(settings.reducedMotion);

        function applyQuality(next) {
            if (next) tier = next;
            const chosen = settings.quality === 'auto' ? tier : settings.quality;
            tier = chosen;
            renderer.setQuality(chosen);
            post.setQuality(chosen);
            return AD.QUALITY[chosen] || AD.QUALITY.high;
        }
        let quality = applyQuality();
        /* The garage the menu shows; kept so a renderer swap can restore it. */
        let showSpec = { carId: settings.car, livery: settings.livery, biomeId: 'alpine', podium: null, frame: 1 };
        function showcaseNow(spec) {
            if (spec) showSpec = Object.assign({}, showSpec, spec);
            renderer.setShowcase(showSpec);
        }

        function resize() {
            const rect = root.getBoundingClientRect();
            const w = Math.max(320, rect.width || 960);
            const h = Math.max(240, rect.height || 540);
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            aspect = w / h;
            renderer.resize(w, h, dpr);
            post.resize(w, h, dpr);
            hud.resize(w, h, dpr);
            /* Touch pads are two 56 px rows plus padding: lift the gauges clear of them. */
            if (typeof hud.setInset === 'function') hud.setInset(window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 140 : 0);
            repaint();
        }

        /* Draws the current view once, outside the frame loop.
           A resize reallocates the WebGL drawing buffer and empties it. The resize observer
           runs after the animation frame, so the browser would composite the empty canvas and
           the screen would go black for one frame: draw the same view again right away.
           The same holds when the window comes back: while it is hidden or inactive the frame
           loop draws nothing, and the browser may have dropped the canvas texture in the
           meantime - the first frame back would composite an empty canvas. */
        function repaint() {
            if (!running) return;
            try {
                if (view === 'menu' || view === 'loading' || !race || onStage) renderer.showcase(0, reducedMotion);
                else if (lastPose) renderer.render(race, lastPose, 0, reducedMotion);
            } catch (_) { /* the frame loop paints the next frame */ }
        }

        /* A broken gauge must not take the 3D view down with it: the frame loop reads a
           failed frame as a dead renderer and drops the race to the 2D view. The HUD is one
           unit - when it throws, the gauges stay empty and the race keeps its 3D view. */
        function hudFailed(error) {
            if (hudBroken) return;
            hudBroken = true;
            if (window.console && console.error) console.error('Aura Drift: the HUD failed, the gauges stay empty', error);
        }
        root.addEventListener('pointerdown', () => { if (flyin !== null && !paused) skipFlyin(); });
        const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
        if (observer) observer.observe(root);
        window.addEventListener('resize', resize);
        resize();

        /* A throwing three.js frame drops 3D for good; a lost WebGL context only parks it
           (keep) until the browser restores the context. Either way the race continues in Canvas 2D. */
        function fallbackTo2D(keep) {
            if (renderer.kind !== 'three') return;
            const old = renderer;
            if (keep) {
                renderer3d = old;
            } else {
                try { old.dispose(); } catch (_) { /* already gone */ }
                if (glCanvas) { glCanvas.remove(); glCanvas = null; }
            }
            renderer = AD.createRenderer(world, settings);
            attachSurfaces();
            quality = applyQuality();
            resize();
            if (race) renderer.setTrack(race.track, race, sidelines);
            else if (view === 'menu') showcaseNow();
            if (ui) ui.setFallback(true);
        }
        function restore3D() {
            if (!renderer3d || renderer.kind === 'three') return;
            const flat = renderer;
            renderer = renderer3d;
            renderer3d = null;
            try { flat.dispose(); } catch (_) { /* nothing to free */ }
            attachSurfaces();
            quality = applyQuality();
            resize();
            if (race) renderer.setTrack(race.track, race, sidelines);
            else if (view === 'menu') showcaseNow();
            if (ui) ui.setFallback(false);
        }
        if (renderer && renderer.kind === 'three') {
            renderer.onContextLost = () => fallbackTo2D(true);
            renderer.onContextRestored = restore3D;
        }

        ui = AD.createUI(root, labels, {
            readonly: readonly,
            career: career,
            onStart(config) {
                audio.unlock();
                cupIndex = 0;
                cupScores = [0, 0, 0, 0, 0, 0];
                settings.car = config.carId || settings.car;
                if (config.livery !== undefined) settings.livery = config.livery;
                AD.saveSettings(settings, readonly);
                startRace(config, { intro: true });
            },
            onRestart() { startRace(currentConfig || { mode: 'quick', trackId: AD.TRACKS[0].id, laps: 3 }, { intro: true }); },
            onResume() { setPaused(false); },
            onQuit() { showMenu(); },
            onNext() {
                cupIndex++;
                startRace(currentConfig, { intro: true });
            },
            onUi(kind) { audio.ui(kind); },
            onCancel() { showMenu(); },
            /* Garage selection: the live 3D showcase follows car, livery and the track's biome. */
            onShowcase(spec) {
                settings.car = spec.carId;
                settings.livery = spec.livery;
                AD.saveSettings(settings, readonly);
                showcaseNow(spec);
            },
            onShowcaseOrbit(delta) {
                if (typeof renderer.orbitShowcase === 'function') renderer.orbitShowcase(delta);
            },
            onShowcaseHonk() {
                audio.unlock();
                if (typeof audio.horn === 'function') audio.horn();
                if (typeof renderer.honkShowcase === 'function') renderer.honkShowcase();
            },
            onCamera() {
                settings.camera = camera.cycle();
                AD.saveSettings(settings, readonly);
            },
            onResetBests() {
                for (const key of Object.keys(bests)) delete bests[key];
                AD.saveBests(bests, readonly);
                ui.setBests(bests);
            },
            onSettings(next) {
                AD.saveSettings(next, readonly);
                audio.setSettings(next);
                /* The voice commentary may be switched off in the settings. */
                if (voice) voice.setEnabled(next.voice !== false);
                applyMotionPreference(next.reducedMotion);
                if (next.camera && next.camera !== camera.mode) camera.setMode(next.camera);
                if (next.quality !== appliedQuality) {
                    appliedQuality = next.quality;
                    if (next.quality === 'auto') governor.reset(); else governor.lock(next.quality);
                    quality = applyQuality(governor.tier);
                }
            }
        }, settings, t);
        ui.setFallback(renderer.kind !== 'three');

        function buildTrack(config) {
            if (config.mode === 'daily') return AD.buildTrack(AD.dailyTrack(AD.shellDailySeed()), AD.shellDailySeed());
            if (config.mode === 'cup') return AD.buildTrack(AD.TRACKS[cupIndex % AD.TRACKS.length]);
            return AD.buildTrack(AD.trackById(config.trackId || AD.TRACKS[0].id));
        }

        /* The mode table decides the field (section 2.8); a config value may only
           change it where rivals are part of the mode. */
        function fieldSize(mode, config) {
            const rules = AD.modeRules(mode);
            let count = rules.opponents;
            if (count > 0 && config && Number.isFinite(config.opponents)) count = Math.floor(config.opponents);
            if (count <= 0) return 0;
            const min = (mode === 'elimination' || mode === 'hot_potato') ? 1 : 0;
            return Math.max(min, Math.min(5, count));
        }

        /* The stages of a race start. With the loading page up (`staged`) the browser paints between
           them, so the bar moves with the work; the 2D view and a start without assets run through.
           Resolves true once the race stands on the screen. */
        function beginRace(track, config, opts, token) {
            const staged = view === 'loading';
            const stale = () => token !== startToken || instances.get(id) !== entry;
            const step = (progress, stage, work) => {
                if (!staged) return work();
                ui.progress(progress, stage);
                return AD.uiKit.painted().then(() => stale() ? false : work());
            };
            const canWarm = renderer.kind === 'three' && typeof renderer.warmScene === 'function';
            const create = () => {
                rawSteer = 0; lapTimes = [];
                ui.trackCamera?.reset();
                const best = bests[track.id];
                const mode = config.mode || 'quick';
                const playerCar = config.carId || settings.car;
                if (banter && typeof banter.dispose === 'function') banter.dispose();
                /* A new race starts silent: no flame, hole, tyre or scrape loop of the last one survives. */
                audio.stopWorld();
                /* During the race the voice speaks the lines of the race, the warm up of
                 * the other lines waits in the background. */
                if (voice) voice.setRacing(true);
                race = AD.createRace({
                    track: track,
                    mode: mode,
                    seed: config.seed,
                    /* Records are per track, so only quick races may change the lap count. */
                    laps: mode === 'quick' ? (config.laps || track.laps) : track.laps,
                    opponents: fieldSize(mode, config),
                    weapons: settings.weapons && mode !== 'time_trial',
                    /* Only a time-trial run is a replayable ghost: it has no weapons and no rescue. */
                    ghostTape: mode === 'time_trial' && best?.handling === AD.GHOST_HANDLING ? best.tape : null,
                    ghostCar: best && (best.ghostCarId || best.carId),
                    showGhost: settings.showGhost,
                    readonly: readonly,
                    playerCar: playerCar,
                    livery: config.livery !== undefined ? config.livery : settings.livery
                });
                banter = typeof AD.createBanter === 'function'
                    ? AD.createBanter({
                        seed: race.seed, t: t, race: race, wordingHistory,
                        /* The voice knows which wordings of a line it can speak right
                         * now: the radio prefers those, so a remark never has to wait. */
                        ready: voice && typeof voice.readyVariants === 'function'
                            ? key => voice.readyVariants(key) : null
                    }) : null;
                finishes = Math.max(finishes, AD.readFinishes());
                sidelines = AD.roadsideScenes(track, finishes);
                renderer.setTrack(track, race, sidelines);
                audio.setBiome(track.biomeId);
                if (typeof audio.setCar === 'function') audio.setCar(playerCar);
                if (typeof audio.setView === 'function') audio.setView('race');
                post.setBiome(track.biomeId);
                scheduler.reset();
                camera.reset();
                paused = false;
                pendingResults = null;
                resultsShown = false;
                onStage = false;
                /* The scene of the race is drawn behind the loading page before the race starts:
                   the first picture compiles the programs of the new materials and uploads their
                   textures, and in the first race frame that work would freeze the picture. */
                if (canWarm) view = 'prepare';
                return true;
            };
            const built = step(0.5, 'track', create);
            const warmed = created => {
                if (!created) return false;
                if (!canWarm) { enterRace(opts); return true; }
                return step(0.74, 'light', () => {
                    let warm = null;
                    try { warm = prepareScene(staged); } catch (_) { warm = null; }
                    if (!warm) { enterRace(opts); return true; }
                    /* A quit or a new start in the meantime ends this one: the scene it prepared is
                       not the scene the player sees. */
                    const finish = () => stale() ? false : step(1, 'ready', () => { enterRace(opts); return true; });
                    return warm.then(finish, finish);
                });
            };
            return built && typeof built.then === 'function' ? built.then(warmed) : warmed(built);
        }

        /* The race begins: the camera swings over the grid and the loading page goes away. */
        function enterRace(opts) {
            view = 'play';
            flyin = null;
            if (opts.intro && !reducedMotion) {
                camera.script('intro');
                flyin = 0; padDown = AD.uiKit.padWatch();
            }
            if (flyin === null) ui.hide(); else ui.showFlyin(eventCard());
            paused = false;
            audio.resume();
            last = performance.now();
        }
        function skipFlyin() {
            if (flyin === null) return;
            flyin = null;
            camera.script('none');
            ui.hide();
        }
        /* What the loading page and the fly-in say about the event. */
        const eventFacts = () => AD.uiCareer.eventFacts(currentConfig || {}, settings, labels, t);
        const eventCard = () => AD.uiCareer.flyinCard(eventFacts(), race, labels, t);
        /* Prepares the scene of the race behind the loading screen. The first picture of a new
           scene compiles the programs of its materials and uploads their textures - on a slow
           GPU that is a full second. The detailed plants are fetched in the background: the race
           waits for them, so that no tree materialises in front of the driver with a hitch. */
        function prepareScene(staged) {
            const prepared = race;
            /* The pose of the grid: the camera sits behind the car, before the swing begins. */
            lastPose = camera.update(race, 0, { reduced: reducedMotion, paused: true, lowZoom: !!quality.lowZoom });
            const warm = () => {
                if (race !== prepared || !lastPose) return;
                try { renderer.warmScene(race, lastPose, reducedMotion); } catch (_) { /* the frame loop draws it anyway */ }
            };
            warm();
            /* Each part of the scenery that arrives moves the bar. */
            const ready = typeof renderer.sceneReady === 'function'
                ? renderer.sceneReady((done, total) => { if (staged && race === prepared) ui.progress(0.82 + 0.16 * done / total, 'detail'); }) : null;
            if (!ready) return Promise.resolve();
            let timer = 0;
            const deadline = new Promise(resolve => { timer = setTimeout(resolve, WARM_DEADLINE_MS); });
            return Promise.race([Promise.resolve(ready).then(() => null, () => null), deadline])
                .then(result => { clearTimeout(timer); return result; })
                /* The models are in the scene now: this picture uploads their textures, so that no
                   plant stands in front of the driver with a hitch later in the race. */
                .then(warm);
        }

        /* Resolves once the race exists. Optional asset loading shows the loading page first. */
        function startRace(config, opts) {
            opts = opts || { intro: true };
            currentConfig = Object.assign({}, config);
            const token = ++startToken;
            const track = buildTrack(config);
            const preload = [];
            const assets = AD.assets;
            if (assets && typeof assets.loadCore === 'function') {
                try {
                    if (!assetsHeld && typeof assets.acquire === 'function') { assets.acquire(); assetsHeld = true; }
                    preload.push(assets.loadCore());
                    if (typeof assets.loadBiome === 'function') preload.push(assets.loadBiome(track.biomeId));
                } catch (_) { /* stand-ins and synth cover missing assets */ }
            }
            if (!preload.length) {
                try {
                    return Promise.resolve(beginRace(track, config, opts, token)).then(() => true, error => { startFailed(error); return true; });
                } catch (error) {
                    startFailed(error);
                    return Promise.resolve(true);
                }
            }
            view = 'loading';
            race = null;
            paused = false;
            pendingResults = null;
            resultsShown = false;
            onStage = false;
            flyin = null;
            fetching = true;
            audio.stopWorld();
            const facts = eventFacts(), mode = config.mode || 'quick';
            const best = bests[track.id];
            ui.showLoading({
                track: track, name: AD.trackName(track, t), mode: facts.mode, car: facts.car,
                laps: mode === 'quick' ? (config.laps || track.laps) : track.laps, field: AD.driverField(config.carId || settings.car, fieldSize(mode, config), AD.rng((config.seed === undefined ? track.seed : config.seed) >>> 0)),
                best: best && isFinite(best.time) ? AD.formatTime(best.time) : ''
            });
            /* The race starts when the assets arrive or after a soft deadline; stand-ins cover what is
               missing and the actors swap in the real models when they land. */
            return new Promise(resolve => {
                let done = false;
                const timer = setTimeout(finish, LOAD_DEADLINE_MS);
                function finish() {
                    clearTimeout(timer);
                    if (done) return;
                    done = true;
                    fetching = false;
                    if (token === startToken && instances.get(id) === entry) {
                        try {
                            /* The promise waits for the prepared scene: the race is live when it
                               resolves, not when the assets landed. */
                            /* The first stage waits for one painted frame, so the page is up before the work. */
                            AD.uiKit.painted().then(() => token === startToken ? beginRace(track, config, opts, token) : false)
                                .then(() => resolve(true), error => { startFailed(error); resolve(true); });
                        } catch (error) { startFailed(error); resolve(true); }
                        return;
                    }
                    resolve(true);
                }
                Promise.all(preload.map(p => Promise.resolve(p).catch(() => null))).then(finish, finish);
            });
        }

        function startFailed(error) {
            if (window.console && console.error) console.error('Aura Drift: the race could not start', error);
            showMenu();
            showLoadError(root, t, [String(error && error.message ? error.message : error)]);
        }

        function showMenu() {
            startToken++;
            rawSteer = 0;
            audio.stopWorld();
            if (voice) voice.setRacing(false);
            race = null;
            view = 'menu';
            paused = false;
            pendingResults = null;
            resultsShown = false;
            onStage = false;
            flyin = null;
            showcaseNow({ carId: settings.car, livery: settings.livery, podium: null, frame: 1 });
            audio.setBiome('alpine');
            if (typeof audio.setView === 'function') audio.setView('menu');
            ui.showMenu(bests);
            /* Pause suspended the context; the garage music and the menu clicks need it back. */
            if (!inactive) audio.resume();
        }

        function setPaused(value) {
            paused = value;
            if (value) {
                pressed.clear(); rawSteer = 0;
                audio.suspend();
                ui.showPause();
            } else {
                if (flyin === null) ui.hide(); else ui.showFlyin(eventCard());
                audio.resume();
                last = performance.now();
            }
        }

        const playing = () => view === 'play' && race && race.cars[0].isPlayer;

        function readInput(step) {
            const input = race.playerInput;
            const touch = ui.touch;
            const key = name => pressed.has(name);
            input.throttle = (key('ArrowUp') || key('KeyW') || touch.throttle) ? 1 : 0;
            input.brake = (key('ArrowDown') || key('KeyS') || touch.brake) ? 1 : 0;
            /* Sample buttons on fixed ticks so a short tap feels the same at every frame rate. */
            const direction = ((key('ArrowRight') || key('KeyD') || touch.right) ? 1 : 0) -
                ((key('ArrowLeft') || key('KeyA') || touch.left) ? 1 : 0);
            /* Digital keys ramp fast; the progressive ratio keeps a short tap
               gentle while holding the key winds rawSteer up to the full +-1 lock. */
            rawSteer = AD.digitalSteer(rawSteer, direction, step);
            input.steer = AD.steerCurve(rawSteer);
            input.handbrake = (key('ShiftLeft') || key('ShiftRight') || touch.handbrake) ? 1 : 0;
            input.fire = (key('Space') || touch.fire) ? 1 : 0;
            /* Ctrl+W closes a browser tab, so nitro is also on E (D6). */
            input.boost = (key('KeyE') || key('ControlLeft') || key('ControlRight') || touch.boost) ? 1 : 0;
        }

        function drainEvents() {
            if (!reducedMotion) AD.watchRoadside?.(race, sidelines, renderer.grandstands);
            for (const evt of race.events) {
                if (evt.type === 'lap') lapTimes.push(evt.time);
                renderer.event(evt, race);
                hud.event(evt, race);
                audio.event(evt, race);
                if (banter) banter.onEvent(evt, race);
                camera.onEvent(evt);
                timeWarp.onEvent(evt);
            }
            race.events.length = 0;
        }

        function finishRace() {
            if (!race || !race.result || race.result.saved) return;
            const result = race.result;
            result.saved = true;
            if (!result.dnf) finishes = AD.countFinish(finishes, readonly);
            audio.stopWorld();
            /* The race is over: the voice may warm up the lines of the next one. */
            if (voice) voice.setRacing(false);
            const track = race.track;
            const books = AD.uiCareer.settleRace({
                race: race, result: result, readonly: readonly, bests: bests, career: career,
                config: currentConfig, cupIndex: cupIndex, cupScores: cupScores
            });
            /* The panel waits a beat so the finish call-out and the orbit camera get their moment. */
            pendingResults = {
                wait: reducedMotion ? 0.4 : 1.8,
                result: result,
                info: {
                    field: race.cars.length,
                    track: AD.trackName(track, t),
                    biomeId: track.biomeId,
                    photo: ui.trackCamera?.print,
                    record: books.record,
                    cupTotal: books.cupTotal,
                    hasNext: books.hasNext,
                    career: books.career,
                    laps: lapTimes.slice(),
                    standings: AD.career ? AD.career.standings(race, t('aura_drift.career.you')) : null
                }
            };
        }

        function clearHud() {
            hudCanvas.getContext('2d').clearRect(0, 0, hudCanvas.width, hudCanvas.height);
        }

        /* Debug autopilot: the player slot drives itself with the opponent controller (AD.aiInput), fires when a
           weapon is held and lines up the next ramp. Used by the playthrough harness only. */
        let autopilot = null;
        function driveAuto() {
            if (!autopilot || !race || !playing() || race.state === 'finished') return;
            const car = race.cars[0], v = car.v;
            if (v.out) return;
            car.ai.skill = car.ai.aggression = autopilot.skill;
            let lane = 0;
            if (autopilot.ramps && race.features && race.features.ramps && !v.airborne) {
                const here = AD.sampleTrack(race.track, v.x, v.y), L = race.track.length;
                for (const r of race.features.ramps) {
                    const ds = ((r.s - here.s) % L + L) % L;
                    if (ds > 8 && ds < 90) { lane = r.offset || 0; break; }
                }
            }
            car.ai.lane = lane;
            const input = AD.aiInput(race, car), target = race.playerInput;
            for (const key of Object.keys(input)) target[key] = input[key];
        }
        function stepOnce(step) {
            if (autopilot) driveAuto();
            else if (playing() && (race.state === 'running' || race.state === 'countdown')) readInput(step);
            AD.stepRace(race, step);
        }

        function advanceResults(dt) {
            if (pendingResults) {
                pendingResults.wait -= dt;
                if (pendingResults.wait <= 0) {
                    if (typeof audio.setView === 'function') audio.setView('results');
                    showStage(pendingResults.result, pendingResults.info);
                    ui.showResults(pendingResults.result, pendingResults.info);
                    pendingResults = null;
                    resultsShown = true;
                }
            }
        }

        /* The results stand in the hall instead of over the track (3D only). */
        function showStage(result, info) {
            if (renderer.kind !== 'three') return;
            showcaseNow(AD.uiCareer.stageSpec(result, info, settings, root.getBoundingClientRect().width));
            onStage = true;
            info.stage = true;
        }

        function updateTrackPhoto() {
            // WebGL's drawing buffer is only available for a photo in the frame that painted it.
            if (playing() && !paused && !frozen) ui.trackCamera?.update(race, renderer.kind === 'three' ? glCanvas : world);
        }

        /* One presentation tick for the events and effects a batch of steps produced (the RAF loop minus the wall clock). */
        function presentTick(dt) {
            renderer.emit(race, dt, reducedMotion);
            audio.update(race, true, lastPose);
            if (banter) {
                const msg = banter.update(dt);
                if (msg) {
                    if (typeof hud.radio === 'function') hud.radio(msg);
                    /* The radio text is in the language of the game, the voice speaks
                     * the english original of the same line. */
                    if (voice) voice.say(msg);
                }
            }
            renderer.render(race, lastPose, dt, reducedMotion);
            updateTrackPhoto();
            if (!hudBroken && playing() && !resultsShown) {
                try { hud.render(race, dt, settings, lastPose, { is2D: renderer.kind !== 'three', lookBack: !!(lastPose && lastPose.lookBack) }); }
                catch (error) { hudFailed(error); }
            }
            else clearHud();
        }

        /* Another desktop window took the focus: fires neither blur nor visibilitychange. */
        function onInactive() {
            pressed.clear(); rawSteer = 0;
            if (playing() && !paused && race.state !== 'finished') setPaused(true);
            else audio.suspend();
        }

        function loop(now) {
            raf = requestAnimationFrame(loop);
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
            last = now;
            if (!isActive() || document.hidden) {
                if (!inactive) { inactive = true; onInactive(); }
                return;
            }
            if (inactive) {
                inactive = false;
                if (!paused) audio.resume();
                /* The window draws nothing while it is inactive. The browser can drop the
                   canvas texture in the meantime, so the first frame back would be black. */
                repaint();
            }
            try {
                frame(now, dt);
            } catch (error) {
                if (renderer.kind === 'three') {
                    if (window.console && console.error) console.error('Aura Drift: 3D frame failed, continuing in 2D', error);
                    fallbackTo2D();
                } else throw error;
            }
        }

        function frame(now, dt) {
            if (view === 'loading') {
                /* The loading page covers the whole window: nothing to draw under it. */
                if (fetching && AD.assets && typeof AD.assets.progress === 'function') ui.progress(AD.assets.progress() * 0.45, 'assets');
                clearHud();
                return;
            }
            if (view === 'menu' || !race) {
                renderer.showcase(dt, reducedMotion);
                clearHud();
                return;
            }
            /* The scene of the race is on the screen while it is prepared. The picture stays the
               race, so the loading screen does not cover a scene that keeps changing behind it,
               and the race itself waits: the countdown does not run before the start. */
            if (view === 'prepare') {
                if (lastPose) renderer.render(race, lastPose, 0, reducedMotion);
                clearHud();
                return;
            }
            /* The countdown waits for the camera: the race does not step during the fly-in. */
            if (flyin !== null && !paused && !frozen) {
                flyin += dt;
                if (flyin >= FLYIN_SECONDS || padDown()) skipFlyin();
            }
            const simDt = paused ? 0 : timeWarp.scale(dt);
            if (!paused && !frozen && flyin === null) {
                scheduler.advance(simDt, stepOnce);
                drainEvents();
                renderer.emit(race, simDt, reducedMotion);
                audio.update(race, true, lastPose);
                if (banter) {
                    const msg = banter.update(dt);
                    if (msg) {
                        if (typeof hud.radio === 'function') hud.radio(msg);
                        if (voice) voice.say(msg);
                    }
                }
                if (race.state === 'finished' && race.cars[0].isPlayer) finishRace();
            }
            lastPose = camera.update(race, dt, {
                reduced: reducedMotion, paused: paused || frozen, lowZoom: !!quality.lowZoom,
                lookBack: playing() && !paused && !frozen && (pressed.has('KeyQ') || pressed.has('KeyB'))
            });
            /* The graphics tier can change mid-race. Applying it reallocates the drawing buffer
               and rebuilds the composer, which empties the canvas: that has to happen before the
               render. Painted after the change, the browser composites the empty buffer and the
               screen goes black for one frame - once per tier change, for the whole race. */
            if (!paused && !frozen && !onStage) {
                const next = governor.sample(dt);
                if (next) quality = applyQuality(next);
            }
            /* A paused GL scene needs only 10 frames per second. */
            if (!(paused && renderer.kind === 'three' && now - pausedGlAt < 100)) {
                if (paused) pausedGlAt = now;
                if (onStage) renderer.showcase(dt, reducedMotion);
                else renderer.render(race, lastPose, paused ? 0 : simDt, reducedMotion);
                updateTrackPhoto();
            }
            advanceResults(dt);
            if (!hudBroken && playing() && !paused && !resultsShown && flyin === null) {
                try { hud.render(race, dt, settings, lastPose, { is2D: renderer.kind !== 'three', lookBack: !!(lastPose && lastPose.lookBack) }); }
                catch (error) { hudFailed(error); }
            }
            else clearHud();
        }

        function snapshot() {
            if (!race || !lastPose) return null;
            const v = race.cars[0].v;
            const pose = JSON.parse(JSON.stringify(lastPose));
            return {
                pose: pose, aspect: aspect, kind: renderer.kind,
                car: [v.x, v.z + 0.5, v.y],
                aim: [v.x + Math.cos(v.psi) * 30, v.z + 0.5, v.y + Math.sin(v.psi) * 30],
                psi: v.psi,
                /* Body state for visual checks: heading, steer, air pose. */
                body: { z: v.z, roll: v.roll, pitch: v.pitch, steer: v.steer, vx: v.vx, r: v.r, airborne: !!v.airborne }
            };
        }

        const debug = {
            start(config) {
                cupIndex = 0;
                cupScores = [0, 0, 0, 0, 0, 0];
                const cfg = Object.assign({ mode: 'quick', trackId: AD.TRACKS[0].id }, config || {});
                return startRace(cfg, { intro: false });
            },
            snapshot,
            /* Scene access for visual forensics (survey scripts): the live three.js scene and camera, or null in 2D. */
            race() { return race; },
            three() { return renderer && renderer.scene ? { scene: renderer.scene, camera: renderer.camera, T: window.AuraDriftThree } : null; },
            breakdown() { return renderer.breakdown ? renderer.breakdown() : null; },
            setCamera(mode) { camera.setMode(mode); },
            warp(fraction) {
                if (!race) return;
                const track = race.track;
                const s = ((fraction % 1) + 1) % 1 * track.length;
                const p = AD.pointAt(track, s);
                const car = race.cars[0], v = car.v;
                v.x = p.x; v.y = p.y; v.psi = Math.atan2(p.ty, p.tx);
                v.vy = 0; v.r = 0; v.z = 0; v.vz = 0; v.airborne = false;
                car.lastS = s; car.progress = (car.started ? car.lap : -1) * track.length + s;
                camera.snap();
            },
            /* Landmark placements plus the renderer's load state (null in 2D). */
            landmarks() {
                if (!race) return null;
                const rs = renderer && renderer.stats ? renderer.stats() : null;
                return { placements: AD.landmarkPlacements(race.track), render: rs && rs.landmarks || null };
            },
            /* The detailed flora pack: its placements plus the renderer's load state (null in 2D). */
            floraPack() {
                if (!race) return null;
                const rs = renderer && renderer.stats ? renderer.stats() : null;
                return { placements: AD.floraPackPlacements(race.track), render: rs && rs.floraPack || null };
            },
            /* The simulated spider and the renderer's state for it. */
            spider() {
                if (!race) return null;
                const sp = race.features && race.features.spiders && race.features.spiders[0];
                const rs = renderer && renderer.stats ? renderer.stats() : null;
                const pick = sp && { id: sp.id, s: sp.s, x: sp.x, y: sp.y, psi: sp.psi, lateral: sp.lateral, dir: sp.dir, state: sp.state, speed: sp.speed, Lh: sp.Lh, o: sp.o, onHalf: sp.onHalf, hitAt: sp.hitAt };
                return { spot: AD.spiderSpot(race.track), feature: pick || null, render: rs && rs.spider || null };
            },
            /* The simulated zombie and the renderer's state for it. */
            zombie() {
                if (!race) return null;
                const z = race.features && race.features.zombies && race.features.zombies[0];
                const rs = renderer && renderer.stats ? renderer.stats() : null;
                const pick = z && { id: z.id, s: z.s, side: z.side, lat: z.lat, x: z.x, y: z.y, z: z.z, psi: z.psi, phase: z.phase, state: z.state, gait: z.gait, clip: z.clip, speed: z.speed, hitAt: z.hitAt };
                return { spot: AD.zombieSpot(race.track), feature: pick || null, render: rs && rs.zombie || null };
            },
            /* Player metresBefore on the track before the zombie spot (default 120 m), speed in m/s (default 0). */
            warpToZombie(metresBefore, speed) {
                const spot = race ? AD.zombieSpot(race.track) : null;
                if (spot === null) return false;
                debug.warp((spot - (metresBefore === undefined ? 120 : metresBefore)) / race.track.length);
                race.cars[0].v.vx = speed || 0;
                return true;
            },
            /* Player metresBefore on the track before the spider spot (default 120 m), speed in m/s (default 0). */
            warpToSpider(metresBefore, speed) {
                const spot = race ? AD.spiderSpot(race.track) : null;
                if (spot === null) return false;
                debug.warp((spot - (metresBefore === undefined ? 120 : metresBefore)) / race.track.length);
                race.cars[0].v.vx = speed || 0;
                return true;
            },
            give(weaponId) {
                if (!race) return;
                AD.giveWeapon(race, race.cars[0], weaponId);
                race.cars[0].weaponLock = 0;
            },
            fire() { if (race) AD.fireWeapon(race, race.cars[0]); },
            launch(vz) { if (race) AD.launch(race, race.cars[0], vz || 9, 'debug'); },
            /* The player slot drives itself: opts { skill 0.3..1.2, ramps }. */
            autopilot(on, opts) {
                autopilot = on ? Object.assign({ skill: 0.9, ramps: true }, opts || {}) : null;
                if (!on) for (const key of Object.keys(race ? race.playerInput : {})) if (typeof race.playerInput[key] === 'number') race.playerInput[key] = 0;
            },
            /* Steps the sim without waiting for animation frames: events go to renderer, hud, audio, banter, camera and
               time warp as in the loop, and every opts.renderEvery-th step (30) is rendered. Returns a status line. */
            fastForward(seconds, opts) {
                if (!race) return null;
                skipFlyin();
                const every = Math.max(1, (opts && opts.renderEvery) | 0) || 30;
                let left = Math.round(seconds / AD.STEP), ticks = 0, rendered = 0;
                while (left-- > 0 && race && !paused) {
                    stepOnce(AD.STEP);
                    drainEvents();
                    if (race.state === 'finished' && race.cars[0].isPlayer) finishRace();
                    advanceResults(AD.STEP);
                    lastPose = camera.update(race, AD.STEP, { reduced: reducedMotion, paused: false, lowZoom: !!quality.lowZoom });
                    if (++ticks % every === 0) { presentTick(Math.min(0.05, AD.STEP * every)); rendered++; }
                }
                return { time: race ? race.time : 0, state: race ? race.state : view, rendered: rendered, results: resultsShown };
            },
            pause(value) { if (race && view === 'play') setPaused(value === undefined ? !paused : !!value); },
            quit() { showMenu(); },
            /* Shell state for harnesses. */
            view() { return { view: view, ghost: !!(race && race.ghost), track: race ? race.track.id : '', paused: paused, results: resultsShown, pending: !!pendingResults, race: race ? race.state : '', cup: cupIndex, cupScores: cupScores.slice() }; },
            freeze(value) { frozen = !!value; },
            /* Garage showcase without the menu panel: { carId, livery, biomeId }. */
            showcase(config) {
                startToken++;
                race = null; view = 'menu'; paused = false;
                pendingResults = null; resultsShown = false;
                showcaseNow(Object.assign({ carId: settings.car, livery: settings.livery, biomeId: 'alpine' }, config || {}));
                ui.hide();
            },
            /* The results panel over the garage with a demo result; `spec` overrides any field. */
            results(spec) {
                startToken++;
                race = null; view = 'menu'; paused = false;
                pendingResults = null; resultsShown = false;
                const track = AD.trackById((spec && spec.trackId) || AD.TRACKS[0].id);
                const result = AD.uiCareer.demoResult(settings.car, spec);
                const info = Object.assign({
                    field: result.field, track: AD.trackName(track, t), biomeId: track.biome, record: result.mode === 'time_trial',
                    hasNext: result.mode === 'cup', cupTotal: result.mode === 'cup' ? 61 : undefined
                }, spec && spec.info);
                showStage(result, info);
                ui.showResults(result, info);
            },
            /* Career progress for harnesses: { eventId: mask } merges in, no argument reads it. */
            career(patch) {
                if (!career) return null;
                if (patch) { Object.assign(career.ev, patch); AD.career.save(career, readonly); showMenu(); }
                return JSON.parse(JSON.stringify(career));
            }
        };

        const entry = {
            host, observer, debug,
            teardown() {
                if (raf) cancelAnimationFrame(raf);
                raf = 0;
                startToken++;
                window.removeEventListener('resize', resize);
                renderer.dispose();
                if (renderer3d) renderer3d.dispose();
                renderer3d = null;
                post.dispose();
                hud.dispose();
                audio.dispose();
                ui.destroy();
                if (banter && typeof banter.dispose === 'function') banter.dispose();
                if (voice && typeof voice.dispose === 'function') voice.dispose();
                if (assetsHeld && AD.assets && typeof AD.assets.release === 'function') AD.assets.release();
                assetsHeld = false;
            },
            stats() {
                const rs = renderer.stats();
                const car = race ? race.cars[0] : null;
                const audioStats = typeof audio.stats === 'function' ? audio.stats() : null;
                return {
                    state: view === 'play' && race ? race.state : view,
                    time: race ? race.time : 0,
                    speedKmh: car ? AD.vehicleSpeedKmh(car.v) : 0,
                    paused: paused,
                    mode: race ? race.mode : '',
                    trackId: race ? race.track.id : '',
                    carId: car ? car.v.car.id : settings.car,
                    quality: tier,
                    camera: camera.mode,
                    field: race ? race.cars.length : 0,
                    renderer: Object.assign({
                        kind: renderer.kind, calls: 0, triangles: 0, geometries: 0, textures: 0, particles: 0,
                        props: 0, standIns: 0, wetness: 0, chunks: 0, projection: null
                    }, rs),
                    post: post.stats(),
                    audio: Object.assign({ samples: 0, failed: 0, fallback: true }, audioStats || {})
                };
            },
            onKeyDown(event) {
                if (!isActive()) return;
                if (view === 'loading' || view === 'prepare') {
                    if (event.code === 'Escape') { event.preventDefault(); showMenu(); }
                    return;
                }
                if (view !== 'play' || !race || !race.cars[0].isPlayer) return;
                if (flyin !== null && !paused && !event.repeat) {
                    event.preventDefault();
                    audio.unlock();
                    skipFlyin();
                    return;
                }
                /* Menus own the keyboard: only the race itself may swallow arrows and Space. */
                if (event.code === 'KeyP' || event.code === 'Escape') {
                    if (race.state !== 'finished') setPaused(!paused);
                    return;
                }
                if (event.code === 'KeyR' && currentConfig && !event.repeat) { startRace(currentConfig, { intro: true }); return; }
                if (race.state === 'finished' || paused) return;
                if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
                if (event.repeat && (event.code === 'KeyC' || event.code === 'KeyH')) return;
                if (event.code === 'KeyC') {
                    settings.camera = camera.cycle();
                    AD.saveSettings(settings, readonly);
                    return;
                }
                if (event.code === 'KeyT') {
                    /* Marshal rescue; consumed (and refused in time trial) by AD.stepRace. */
                    if (!event.repeat && playing()) race.rescueRequest = true;
                    return;
                }
                if (event.code === 'KeyH') {
                    if (typeof audio.horn === 'function') audio.horn();
                    ui.trackCamera?.honk();
                    if (race.state === 'running' && !reducedMotion) {
                        const v = race.cars[0].v;
                        for (const show of sidelines) {
                            if (Math.hypot(v.x - show.site.x, v.y - show.site.y) < 55 &&
                                race.time - (show.cheerAt ?? -Infinity) > 2) show.cheerAt = race.time;
                        }
                    }
                    return;
                }
                audio.unlock();
                pressed.add(event.code);
            },
            onKeyUp(event) { pressed.delete(event.code); },
            onBlur() {
                pressed.clear(); rawSteer = 0;
                if (playing() && !paused && race.state !== 'finished') setPaused(true);
            },
            onVisibility() {
                if (document.hidden) {
                    pressed.clear(); rawSteer = 0;
                    if (playing() && !paused && race.state !== 'finished') setPaused(true);
                    else audio.suspend();
                } else {
                    last = performance.now();
                    if (!paused && !inactive) audio.resume();
                    /* The tab draws nothing while it is hidden. Paint the view again right
                       away, before the browser composites the window: a canvas whose texture
                       was dropped in the meantime would show black for one frame. */
                    repaint();
                }
            }
        };
        instances.set(id, entry);
        window.addEventListener('keydown', entry.onKeyDown, true);
        window.addEventListener('keyup', entry.onKeyUp, true);
        window.addEventListener('blur', entry.onBlur);
        document.addEventListener('visibilitychange', entry.onVisibility);
        showMenu();
        last = performance.now();
        running = true;
        raf = requestAnimationFrame(loop);
    }

    /* The debug surface acts on the most recently rendered window. */
    function currentDebug() {
        let entry = null;
        for (const item of instances.values()) entry = item;
        return entry ? entry.debug : null;
    }

    window.AuraDriftApp = {
        render, dispose,
        /* Read-only diagnostic surface for smoke tests and the browser console. */
        stats() {
            const result = [];
            for (const entry of instances.values()) result.push(entry.stats());
            return result;
        },
        debug: {
            start(config) { const d = currentDebug(); return d ? d.start(config) : Promise.resolve(false); },
            snapshot() { const d = currentDebug(); return d ? d.snapshot() : null; },
            breakdown() { const d = currentDebug(); return d ? d.breakdown() : null; },
            three() { const d = currentDebug(); return d ? d.three() : null; },
            race() { const d = currentDebug(); return d ? d.race() : null; },
            setCamera(mode) { const d = currentDebug(); if (d) d.setCamera(mode); },
            warp(fraction) { const d = currentDebug(); if (d) d.warp(fraction); },
            landmarks() { const d = currentDebug(); return d ? d.landmarks() : null; },
            floraPack() { const d = currentDebug(); return d ? d.floraPack() : null; },
            spider() { const d = currentDebug(); return d ? d.spider() : null; },
            zombie() { const d = currentDebug(); return d ? d.zombie() : null; },
            warpToZombie(metresBefore, speed) { const d = currentDebug(); return d ? d.warpToZombie(metresBefore, speed) : false; },
            warpToSpider(metresBefore, speed) { const d = currentDebug(); return d ? d.warpToSpider(metresBefore, speed) : false; },
            give(id) { const d = currentDebug(); if (d) d.give(id); },
            fire() { const d = currentDebug(); if (d) d.fire(); },
            launch(vz) { const d = currentDebug(); if (d) d.launch(vz); },
            autopilot(on, opts) { const d = currentDebug(); if (d) d.autopilot(on, opts); },
            fastForward(seconds, opts) { const d = currentDebug(); return d ? d.fastForward(seconds, opts) : null; },
            pause(value) { const d = currentDebug(); if (d) d.pause(value); },
            quit() { const d = currentDebug(); if (d) d.quit(); },
            view() { const d = currentDebug(); return d ? d.view() : null; },
            freeze(value) { const d = currentDebug(); if (d) d.freeze(value); },
            showcase(config) { const d = currentDebug(); if (d) d.showcase(config); },
            results(spec) { const d = currentDebug(); if (d) d.results(spec); },
            career(patch) { const d = currentDebug(); return d ? d.career(patch) : null; }
        }
    };
})();

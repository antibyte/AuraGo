import { notice, roster, teamFeed } from './online-menu.js';
import { kernel } from './physics.js';
import { chapterStart, nextMission } from './maps.js';
import { slots as itemSlots } from './loadout.js';
import { emptyExplosive } from './devices.js';
import { createView } from './scene.js';
import { prepareWebGPU } from './webgpu.js';
import { profile } from './store.js';
import { createAudio } from './audio.js';
import { radioPadding } from './receiver.js';
import { createPanels, createHud, el, clockText } from './panels.js';
import { aftermathFlight } from './outro.js';
import { observerControls } from './observer.js';
import { playback, follow } from './playback.js';
import { mouseAim } from './player-input.js';
import { filmShot, programme, runningTime } from './briefing.js';
import { printFilm } from './film-print.js';
import { clearMapLayers } from './command-map.js';

const anthemSeconds = 15;

function prepareFixedRays(native, options, showLoading) {
    if (!options.raytracing || !native?.ray.available || native.ray.kit) return;
    showLoading?.();
    return native.ray.prepare();
}

export async function loadResources(asset, signal, showLoading) {
    const posters = new Image(), newspapers = new Image(), portraits = new Image();
    posters.src = asset('posters.webp');
    newspapers.src = asset('newspapers.webp');
    portraits.src = asset('portraits.webp');
    const opening = profile();
    const preparing = prepareWebGPU(signal);
    // An asset may reject before IndexedDB has opened. Close even a late
    // result without delaying the error or blocking a new window's retry.
    let released = false;
    function release() {
        if (released) return;
        released = true;
        opening.then(store => store.close(), () => {});
        preparing.then(native => native?.destroy(), () => {});
    }
    signal.addEventListener('abort', release, { once: true });
    try {
        const [store, kit, native] = await Promise.all([
            opening,
            fetch(asset('kit.json'), { signal }).then((r) => {
                if (!r.ok) throw Error('Missing figure kit');
                return r.json();
            }),
            preparing, posters.decode(), newspapers.decode(), portraits.decode(),
        ]);
        if (!signal.aborted) await prepareFixedRays(native, store.data.options, showLoading);
        if (!signal.aborted) return { kit, store, posters, newspapers, portraits, native };
        release();
    } catch (error) {
        release();
        throw error;
    } finally {
        signal.removeEventListener('abort', release);
    }
}

export async function mountGame(host, ctx) {
    const prefix = 'voxel_territory.';
    const tr = (k) => ctx.t(prefix + k);
    const asset = (path) => ctx.assetURL('/3d/voxel-territory/' + path);
    const { signal } = ctx;
    const resources = await loadResources(asset, signal, () => { host.textContent = tr('shaderLoading'); });
    if (!resources) return;
    const { kit, store, posters, newspapers, portraits, native } = resources;
    const game = el('section', 'game'),
        canvas = el('canvas', 'canvas'),
        hudRoot = el('div', 'hud'),
        layer = el('div', 'layer');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Voxel Territory');
    game.append(canvas, hudRoot, layer);
    host.replaceChildren(game);
    const opts = store.data.options,
        sound = createAudio(asset, opts);
    let view;
    try {
        view = createView(canvas, kit, posters, native, newspapers);
    } catch (error) {
        native?.destroy();
        store.close();
        sound.dispose();
        throw error;
    }
    const hud = createHud(hudRoot, tr, opts, portraits, kit);
    const m = { team: 0, teamSize: opts.teamSize, role: 0, index: 0, campaign: true, mode: 'objective', stage: 0, objective: {}, progress: 0 };
    let frame = 0,
        mode = 'menu',
        motion = playback(),
        watching = -1,
        drawnTick = -1,
        lastSubject = -1,
        viewSince = 0,
        observer = null,
        outro = null,
        intermission = null,
        reel = null,
        state = null,
        worker = null,
        active = true,
        zoom = false,
        menuFrame = 0;
    let pending = [],
        ended = false,
        dead = false,
        pointerWanted = false,
        pointerBound = false,
        relockAfterExit = false,
        attempt = 0;
    const aim = mouseAim();
    let pointer = null, promiseLock = false, rawInput = true;
    const send = (kind, data = {}) => worker?.postMessage({ kind, ...data });
    const input = (e, action, down) => send('input', { action, down, at: performance.timeOrigin + e.timeStamp });
    const turn = (dx, dy, at) => {
        if (observer) observer.look(dx, dy);
        else send('look', { dx, dy, at: performance.timeOrigin + at });
    };
    const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal });
    const focus = () => !ctx.isActive || ctx.isActive();
    const live = () => mode === 'play' || mode === 'radio' || mode === 'chat';
    // Opt in per browser window for side-by-side multiplayer tests.
    const multiView = ctx.multiplayerServer && new URLSearchParams(location.search).get('observe') === '1';
    const observing = () => multiView && network && live();
    const localObserver = () => !network && observer;
    function releasePointer() {
        pointer = null;
        zoom = false;
        relockAfterExit = false;
        pointerWanted = false;
        attempt++;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    function stopInput() {
        observer?.stop();
        view.suspend();
        releasePointer();
        send('pause', { paused: true });
    }
    function play() {
        if (!worker || dead || ended) return;
        // Even a redundant worker resume resets its clock and clears held keys.
        if (mode !== 'radio') {
            sound.pause(false);
            send('pause', { paused: false });
        }
        aim.reset(performance.now());
        panels.clear();
        mode = 'play';
        hudRoot.hidden = false;
        if (observing() && (!document.hasFocus() || document.hidden)) return loseFocus();
        canvas.focus({ preventScroll: true });
        // A fast V + digit can beat the asynchronous pointer release event.
        if (!pointerWanted && (pointerBound || document.pointerLockElement === canvas)) relockAfterExit = true;
        else if (document.pointerLockElement !== canvas) capture();
    }
    function capture() {
        pointerWanted = true;
        const request = ++attempt;
        if (ctx.testing) return;
        function lock(raw) {
            const failed = (error) => {
                if (request !== attempt || !pointerWanted) return;
                if (raw && (error?.name === 'NotSupportedError' || error instanceof TypeError)) {
                    // The next film may start without a fresh gesture for a second request.
                    rawInput = false;
                    lock(false);
                    return;
                }
                if (mode !== 'play') return;
                if (observing() || localObserver()) releasePointer();
                else show('pause');
            };
            try {
                const result = raw ? canvas.requestPointerLock({ unadjustedMovement: true }) : canvas.requestPointerLock();
                promiseLock = !!result?.catch;
                result?.catch(failed);
            } catch (error) {
                failed(error);
            }
        }
        lock(rawInput);
    }
    function screening(replay = false, trainingKey) {
        const info = programme(m.index, trainingKey ? 'training' : m.mode, document.documentElement.lang);
        if (trainingKey) info.use = trainingKey;
        if (!replay && (store.data.films & info.bit)) {
            sound.start(m.index);
            play();
            return;
        }
        const print = printFilm(layer, m, info, tr, opts.reduced, finishFilm, observer);
        reel = { ...info, replay, print, time: 0 };
        mode = 'film';
        hudRoot.hidden = true;
        menuFrame = 0;
        try {
            reel.clock = sound.film(info);
        } catch (error) {
            // A rejected audio device leaves the visual clock and skip button usable.
            console.warn('Voxel Territory film continuing without audio', error);
        }
        canvas.focus({ preventScroll: true });
        // The deployment click carries transient activation. The worker has
        // only received start and stays paused until the last frame.
        if (!replay) capture();
    }
    function finishFilm() {
        if (!reel || mode !== 'film' || dead) return;
        const { bit, replay } = reel;
        reel = null;
        menuFrame = 0;
        if (bit && !(store.data.films & bit)) {
            store.data.films |= bit;
            store.save();
        }
        if (replay) {
            menu();
            menuMusic(m.music ?? true, false);
        } else {
            sound.start(m.index);
            play();
        }
    }
    function show(which, e) {
        if (ended || (!state && which !== 'pause')) return;
        if (which === 'radio') {
            // Free the cursor for the buttons without interrupting movement or the match.
            releasePointer();
            for (const action of ['shoot', 'zoom', 'use']) input(e, action, false);
        } else {
            stopInput();
            sound.pause(true, which);
        }
        mode = which;
        panels.modal(which, observer ? (state ? observer.view(state) : { botsOnly: true }) : state);
    }
    const chat = teamFeed(game, tr);
    let network = null;
    function multiplayer(error) {
        const server = ctx.multiplayerServer;
        if (!server) {
            // Keep the key and recovery on the official game origin across
            // the desktop and demo. Local games never contact the server.
            const url = new URL('https://auragobot.de/play/');
            url.searchParams.set('lang', document.documentElement.lang || 'de');
            url.hash = 'multiplayer';
            window.open(url.href, '_blank', 'noopener,noreferrer');
            return;
        }
        mode = 'roster';
        roster(layer, tr, server, m, options => launch(null, false, options), menu, error);
    }
    function exitNetwork() {
        menu();
        sound.pause(false);
        menuMusic();
    }
    function updateNetwork(msg) {
        if (msg.k === 'error') {
            exitNetwork();
            multiplayer(msg.code);
        } else if (msg.k === 'saved' || msg.k === 'saving' || msg.k === 'chat' || msg.k === 'latency') chat.receive(msg);
        else if (msg.k === 'next') network.next = msg.play;
        else if (msg.k === 'retry') {
            stopInput();
            mode = 'connecting';
            hudRoot.hidden = true;
            notice(layer, tr, tr('reconnecting') + '  (' + msg.attempt + ')', exitNetwork);
        } else if (msg.k === 'welcome') {
            network.transport = msg.transport;
            network.view = null;
            state = null;
            observer = null;
            motion = playback();
            hud.reset();
            pending = [];
            watching = drawnTick = lastSubject = -1;
            outro = intermission = null;
            zoom = ended = false;
            chat.clear();
            mode = 'connecting';
            hudRoot.hidden = true;
            notice(layer, tr, tr('loading'), exitNetwork);
        } else if (msg.k === 'seat') {
            network.next = msg.next;
            network.pos = msg.pos;
            if (state) state.pos = msg.pos;
            const canSee = msg.mode === 'play' || msg.mode === 'free' || msg.mode === 'team' && msg.look >= 0;
            if (!canSee) {
                if (mode !== 'connecting') stopInput();
                mode = 'connecting';
                hudRoot.hidden = true;
                notice(layer, tr, tr('waiting') + (msg.pos ? '  ' + msg.pos : '…'), exitNetwork);
            }
            if (network.view !== msg.mode) {
                network.view = msg.mode;
                watching = drawnTick = lastSubject = -1;
                zoom = false;
                pending = [];
                hud.reset();
                observer?.stop();
                observer = msg.mode === 'free' ? observerControls(view.eye, view.world) :
                    msg.mode === 'team' ? {
                        stop() {}, look() {}, key() {}, watch: () => false, following: () => true,
                        cycle: (_, dir) => send('watch', { dir }),
                        view: s => ({ ...s, watching: s.player }),
                    } : null;
                if (mode !== 'connecting' && mode !== 'result' && !live() && state) show('pause');
            }
        }
    }
    function closeWorker() {
        if (!worker) return;
        if (network) {
            const previous = worker;
            send('leave');
            setTimeout(() => previous.terminate(), 450);
        } else worker.terminate();
        worker = null;
    }
    function menu() {
        stopInput();
        if (reel) {
            reel = null;
            sound.menu(m.music ?? true, false);
        }
        closeWorker();
        chat.clear();
        if (!network && mode === 'result' && m.campaign && !intermission) m.index = chapterStart(m.index);
        network = null;
        mode = 'menu';
        outro = null;
        intermission = null;
        ended = false;
        pending = [];
        state = null;
        watching = -1;
        observer = null;
        motion = playback();
        hudRoot.hidden = true;
        panels.menu(m);
        menuFrame = 0;
    }
    function menuMusic(enabled = m.music ?? true, click = true) {
        m.music = enabled;
        sound.menu(enabled, click);
        layer.querySelector('.vt-music')?.setAttribute('aria-pressed', String(enabled));
    }
    function settings() {
        const previous = mode;
        mode = 'settings';
        panels.settings(async () => {
            const pending = prepareFixedRays(native, opts, () => {
                layer.replaceChildren(el('p', 'dialog', tr('shaderLoading')));
            });
            if (pending) await pending;
            if (dead || mode !== 'settings') return;
            if (previous === 'menu') menu();
            else show('pause');
        });
    }
    function end() {
        if (ended) return;
        stopInput();
        ended = true;
        mode = 'result';
        if (!network) closeWorker();
        outro = aftermathFlight(state);
        menuFrame = 0;
        hudRoot.hidden = true;
        const won = state.winner === state.team;
        const side = observer ? state.actors[lastSubject]?.team : state.team;
        const report = sound.end(state.winner, side);
        const intermissionSeconds = anthemSeconds +
            (report && opts.volume ? Math.ceil(VT_RADIO_SECONDS[report] + radioPadding + 0.08) : 0);
        const next = !network && m.campaign ? nextMission(state.index) : undefined;
        if (!observer && !network) {
            const p = state.actors[state.player];
            const stats = store.data.stats;
            stats.rounds++;
            stats.kills += p.kills;
            stats.revives += p.revives;
            stats.wins += +won;
            stats.awards += +(won && p.points >= 100);
            if (m.campaign)
                store.data.campaign = next !== undefined ? { index: next, team: m.team, teamSize: m.teamSize, role: p.role, xp: state.xp } : null;
            store.save();
        }
        const timer = panels.result(state, next, intermissionSeconds, report);
        if (timer) intermission = { next, timer, remaining: intermissionSeconds };
    }
    function advanceCampaign() {
        if (dead || mode !== 'result' || !intermission) return;
        // A watched campaign follows its own itinerary, never the player's save.
        if (observer) {
            m.index = intermission.next;
            launch(null, true);
        } else launch(store.data.campaign);
    }
    function launch(saved, spectate = false, remote = null) {
        observer = spectate ? observerControls(view.eye, view.world) : null;
        lastSubject = -1;
        const valid = saved?.xp ? saved : null;
        if (valid)
            Object.assign(m, {
                index: valid.index,
                team: valid.team,
                teamSize: valid.teamSize,
                role: valid.role,
                campaign: true,
                mode: 'objective',
            });
        outro = null;
        intermission = null;
        state = null;
        watching = -1;
        motion = playback();
        let cuts = [];
        drawnTick = -1;
        ended = false;
        pending = [];
        hud.reset();
        closeWorker();
        network = remote;
        function failed() {
            worker?.terminate();
            worker = null;
            menu();
            layer.prepend(el('p', 'error', tr('error')));
        }
        let match;
        try {
            match = new Worker(ctx.assetURL('/js/vendor/voxel-territory/simulation.js'), { type: 'module' });
        } catch {
            failed();
            return;
        }
        worker = match;
        match.onmessage = (e) => {
            if (dead || worker !== match) return;
            const data = e.data;
            if (data.kind === 'network') {
                if (data.k === 'welcome') cuts = [];
                updateNetwork(data);
                return;
            }
            if (data.kind === 'prediction') {
                if (mode === 'play' && data.serial === state?.serial && state?.tick === data.tick)
                    motion.prediction(data.position, performance.now());
                return;
            }
            if (ended) { send('received'); return; }
            if (state && state.leg !== data.leg) {
                hud.reset();
                pending = [];
                cuts = [];
                drawnTick = -1;
                watching = -1;
                zoom = false;
            }
            state = e.data;
            match.postMessage({ kind: 'received' });
            for (const cut of state.cuts) cuts.push(cut);
            state.cuts = cuts;
            if (!observer) {
                watching = follow(state, watching);
                if (!state.actors[state.player].hp) zoom = false;
            }
            motion.push(state, performance.now());
            if (!network || live() || state.winner !== -1) pending.push(...state.events);
            if (network && mode === 'connecting') {
                sound.start(state.index);
                if (multiView || (focus() && !document.hidden)) play();
                else show('pause');
            }
            if (state.winner !== -1) end();
        };
        match.onerror = () => {
            if (worker === match) failed();
        };
        if (network) {
            mode = 'connecting';
            notice(layer, tr, tr('loading'), exitNetwork);
            send('online', { options: remote });
            capture();
            return;
        }
        send('start', {
            options: {
                index: m.index,
                team: m.team,
                teamSize: m.teamSize,
                role: m.role,
                seed: crypto.getRandomValues(new Uint32Array(1))[0],
                friendly: opts.friendly,
                respawnDelay: opts.respawnDelay,
                difficulty: opts.difficulty,
                botsOnly: !!observer,
                mode: m.mode,
                xp: valid?.xp,
            },
        });
        if (m.campaign && !observer) {
            store.data.campaign = {
                index: m.index,
                team: m.team,
                teamSize: m.teamSize,
                role: m.role,
                xp: valid?.xp || [0, 0, 0, 0, 0, 0, 0],
            };
            store.save();
        }
        screening();
    }
    const panels = createPanels(
        layer,
        tr,
        {
            launch: () => launch(),
            multiplayer: () => multiplayer(),
            online: () => !!network,
            queued: () => network?.next,
            queue() {
                send('next', { play: !network.next });
                play();
            },
            film: () => screening(true),
            training: use => screening(true, use),
            observe: () => launch(null, true),
            watch(id) {
                if (observer?.watch(state, id)) play();
            },
            resume: () => launch(store.data.campaign),
            advanceCampaign,
            leave: exitNetwork,
            music: () => menuMusic(!m.music, false),
            change(diff) {
                Object.assign(m, diff);
                panels.menu(m);
                menuMusic();
                menuFrame = 0;
            },
            play,
            settings,
            resetRanks() {
                if (store.data.campaign) {
                    store.data.campaign.xp.fill(0);
                    store.save();
                }
                if (state && !observer) {
                    pending = pending.filter(e => e.type !== 'promotion');
                    hud.clearPromotion();
                    send('resetRanks');
                }
            },
            volume: sound.volume,
            graphics: view.graphics,
            classes: () => show('classes'),
            fullscreen: () => {
                (document.fullscreenElement ? document.exitFullscreen() : game.requestFullscreen()).catch(() => {});
            },
            role(role, baseSpawn) {
                send('role', { role, baseSpawn });
                play();
            },
            order(code, x, z) {
                send('order', { code, x, z });
                play();
            },
        },
        store,
    );
    on(document, 'pointerlockchange', () => {
        pointer = null;
        aim.reset(performance.now());
        if (document.pointerLockElement === canvas) {
            if (!pointerWanted) document.exitPointerLock();
            else pointerBound = true;
        } else if (relockAfterExit && mode === 'play') {
            relockAfterExit = pointerBound = false;
            capture();
        } else if (pointerBound) {
            pointerBound = false;
            if (observing()) {
                releasePointer();
                send('pause', { paused: true });
                if (document.hasFocus() && mode === 'play') send('pause', { paused: false });
            } else if (mode === 'play' && pointerWanted) show('pause');
        }
    });
    on(document, 'pointerlockerror', () => {
        // A raw-input rejection also fires this event. The promise handles
        // that failure and can retry the ordinary lock without opening a menu.
        if (!promiseLock && mode === 'play' && pointerWanted) {
            if (observing() || localObserver()) releasePointer();
            else show('pause');
        }
    });
    function keyboard(e, down) {
        if (!focus() || dead || ended) return;
        if (mode === 'film') {
            if (['Escape', 'Space', 'Enter'].includes(e.code)) {
                e.preventDefault();
                e.stopPropagation();
                if (down && !e.repeat) finishFilm();
            }
            return;
        }
        if (mode === 'settings' && e.code === 'Escape' && down && !e.target?.classList?.contains('vt-bind')) {
            e.preventDefault();
            e.stopPropagation();
            layer.querySelector('.vt-launch')?.click();
            return;
        }
        if (mode === 'roster' || mode === 'connecting') {
            if (e.code === 'Escape' && down) {
                e.stopPropagation();
                e.preventDefault();
                const back = layer.querySelector('.vt-dossier > .vt-option');
                if (back && !back.hidden) back.click();
            }
            return;
        }
        if (!worker) return;
        if (mode === 'chat') {
            if (e.code === 'Escape' && down) {
                e.preventDefault();
                play();
            }
            e.stopPropagation();
            return;
        }
        if (network && !observer && mode === 'play' && e.code === 'Enter' && !e.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            if (down && !e.repeat) {
                mode = 'chat';
                stopInput();
                chat.open(layer, send, play);
            }
            return;
        }
        if (e.code === 'Escape' && down && mode !== 'settings') {
            e.stopPropagation();
            e.preventDefault();
            if (observing() && document.pointerLockElement === canvas) {
                releasePointer();
                return;
            }
            if (mode === 'play') show('pause');
            else if (mode !== 'pause') show('pause');
            return;
        }
        const radioKey = mode === 'radio' && /^(?:Digit|Numpad)(\d)$/.exec(e.code);
        if (radioKey) {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            e.stopPropagation();
            e.preventDefault();
            if (down && !e.repeat) layer.querySelector('[data-radio-key="' + radioKey[1] + '"]')?.click();
            return;
        }
        const action = observer?.following() && e.code === 'Space' ? 'flight' :
            Object.keys(opts.keys).find((k) => opts.keys[k] === e.code) ||
            { KeyM: 'map', Enter: 'use' }[e.code];
        if (mode === 'play' && !action && (/^Digit[01234567]$/.test(e.code) || e.code === 'KeyB')) {
            e.preventDefault();
            e.stopPropagation();
            if (!observer && down && !e.repeat && state?.actors[state.player].hp)
                send('slot', { slot: e.code === 'KeyB' ? 9 : Number(e.code.slice(5)) || 3, at: performance.timeOrigin + e.timeStamp });
            return;
        }
        if (!action) return;
        if (!live() || mode === action) {
            if (down && !e.repeat && mode === action) {
                e.preventDefault();
                e.stopPropagation();
                play();
            }
            return;
        }
        e.stopPropagation();
        e.preventDefault();
        if (e.repeat) return;
        if (observer) {
            if (down && (action === 'map' || action === 'scores')) show(action);
            else if (state) observer.key(state, action, down);
            return;
        }
        if (state?.mode === 'panzerfaust' && action === 'classes') return;
        if (mode === 'radio' && down && (['use', 'skill', 'shove'].includes(action) || !state?.actors[state.player].hp)) return;
        if (['map', 'scores', 'radio', 'classes'].includes(action)) {
            if (down) show(action, e);
        } else if (!down || action === 'jump' || state?.actors[state.player].hp) input(e, action, down);
    }
    on(window, 'keydown', (e) => keyboard(e, true), { capture: true });
    on(window, 'keyup', (e) => keyboard(e, false), { capture: true });
    on(
        canvas,
        'wheel',
        (e) => {
            if (mode !== 'play' || !state) return;
            e.preventDefault();
            if (observer) {
                if (e.deltaY) observer.cycle(state, Math.sign(e.deltaY));
                return;
            }
            const p = state.actors[state.player];
            if (!p.hp || state.mode === 'panzerfaust') return;
            const slots = itemSlots(p.role, state.xp);
            const i = slots.indexOf(p.slot === 8 ? 5 : p.slot);
            // Skip empty pockets so scrolling cannot get stuck on one.
            if (!e.deltaY) return;
            let j = i, slot;
            do {
                j = (j + slots.length + Math.sign(e.deltaY)) % slots.length;
                slot = slots[j];
            } while (emptyExplosive(p, slot, state.xp, state.remote));
            send('slot', { slot: slot === 7 ? 9 : slot, at: performance.timeOrigin + e.timeStamp });
        },
        { passive: false },
    );
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(
        game,
        'pointerdown',
        (e) => {
            if (mode === 'menu' && m.music == null && !e.target.closest('.vt-music')) menuMusic(true, false);
        },
        { once: true },
    );
    on(canvas, 'mousedown', (e) => {
        if (mode === 'film' && e.button === 0) {
            e.preventDefault();
            finishFilm();
            return;
        }
        if (mode !== 'play') return;
        if (!state) return;
        if (observing() && document.pointerLockElement !== canvas && !ctx.testing) {
            capture();
            return;
        }
        if (observer) {
            if (e.button === 0 || e.button === 2) observer.cycle(state, e.button === 0 ? 1 : -1);
            return;
        }
        if (!state.actors[state.player].hp) {
            if (e.button === 0 || e.button === 2) watching = follow(state, watching, e.button === 0 ? 1 : -1);
            return;
        }
        if (e.button === 0) input(e, 'shoot', true);
        if (e.button === 2) {
            zoom = true;
            input(e, 'zoom', true);
        }
    });
    on(window, 'mouseup', (e) => {
        if (mode !== 'play' || observer) return;
        if (e.button === 0) input(e, 'shoot', false);
        if (e.button === 2) {
            zoom = false;
            input(e, 'zoom', false);
        }
    });
    // Only mousemove commits motion. Use its matching pointer event for
    // individual samples where available, without counting a movement twice.
    on(document, 'pointermove', (e) => {
        if (mode === 'play' && e.pointerType === 'mouse') pointer = e;
    });
    on(document, 'mousemove', (e) => {
        if (mode !== 'play') return;
        if (document.pointerLockElement !== canvas && !ctx.testing &&
            !(localObserver() && !pointerWanted && !document.pointerLockElement && e.target === canvas && focus() && !document.hidden)) return;
        const samples = pointer?.timeStamp === e.timeStamp ? pointer.getCoalescedEvents?.() : null;
        pointer = null;
        const p = state?.actors[state.player];
        if (!observer && !p?.hp) return;
        const factor =
            0.0022 *
            opts.sensitivity *
            (observer ? 1 : p.slot === 7 ? 0.34 : zoom ? (p.role === 4 && p.slot === 3 ? 0.255 : 0.62) : 1);
        aim.read(e, samples, factor, turn);
    });
    function suspend() {
        if (live()) show('pause');
        if (mode === 'film') {
            menuFrame = 0;
            stopInput();
            active = false;
        }
        if (mode === 'result') menuFrame = 0;
        sound.pause(true);
    }
    function loseFocus() {
        if (!observing()) return suspend();
        observer?.stop();
        releasePointer();
        send('pause', { paused: true });
        sound.pause(true);
    }
    function regainFocus() {
        if (!observing() || document.hidden || !document.hasFocus()) return;
        if (mode !== 'chat') send('pause', { paused: false });
        sound.pause(false);
    }
    on(window, 'blur', loseFocus);
    on(window, 'focus', regainFocus);
    on(document, 'visibilitychange', () => {
        if (document.hidden) loseFocus();
        else regainFocus();
    });
    on(canvas, 'webglcontextlost', (event) => {
        if (dead) return;
        event.preventDefault();
        suspend();
        layer.prepend(el('p', 'error', tr('error')));
    });
    let frames = 0;
    function update(now) {
        if (dead) return;
        // Keep the next frame and menu flight alive if a single effect fails.
        // dispose() can cancel this reservation, even during the current draw.
        frame = requestAnimationFrame(update);
        const visible = !document.hidden && focus() && (mode !== 'film' || document.hasFocus());
        if (!visible && active) loseFocus();
        if (visible && !active && (mode === 'menu' || mode === 'result' || mode === 'film')) sound.pause(false);
        active = visible;
        if (visible && reel && mode === 'film' && view.ready() && now - menuFrame >= 1000 / 24) {
            const dt = menuFrame ? (now - menuFrame) / 1000 : 0;
            menuFrame = now;
            // First warm the GPU and scene before starting the optical track.
            if (reel.ready) {
                try {
                    reel.time = reel.clock?.() ?? reel.time + dt;
                } catch {
                    reel.clock = null;
                    reel.time += dt;
                }
            }
            if (reel.time >= (reel.duration ?? runningTime)) finishFilm();
            else {
                const shot = filmShot(m, reel, reel.time, opts.reduced);
                view.draw(shot, opts, reel.time, [], true);
                reel.print(shot, reel.time);
                reel.ready = true;
            }
        }
        if (visible && (mode === 'menu' || mode === 'roster') && view.ready() && now - menuFrame > 1000 / (opts.reduced ? 3 : 25)) {
            menuFrame = now;
            view.draw(m, opts, now / 1000, [], true);
        }
        if (visible && mode === 'result' && view.ready() && now - menuFrame > 1000 / 30) {
            const dt = menuFrame ? (now - menuFrame) / 1000 : 0;
            menuFrame = now;
            const scene = outro.advance(view.world(), dt, opts.reduced);
            view.draw(scene, opts, now / 1000, pending, false);
            pending = [];
            if (intermission && document.hasFocus()) {
                const before = Math.ceil(intermission.remaining);
                intermission.remaining -= dt;
                const seconds = Math.ceil(intermission.remaining);
                if (seconds <= 0) advanceCampaign();
                else if (before !== seconds) intermission.timer.textContent = clockText(seconds);
            }
        }
        if (visible && live() && state && view.ready()) {
            const events = pending;
            pending = [];
            const sample = motion.sample(now);
            const s = observer ? observer.view(sample, now) : sample;
            if (!observer) s.watching = watching;
            if (s.watching !== lastSubject || s.time < viewSince) {
                lastSubject = s.watching;
                viewSince = s.watching >= 0 ? s.time : 0;
            }
            s.viewSince = viewSince;
            const pov = watching < 0 ? s : { ...s, player: watching };
            const contacts = view.draw(
                pov,
                opts,
                now / 1000,
                events,
                false,
                zoom || pov.actors[pov.player]?.slot === 7,
            );
            events.push(...contacts);
            if (!observer && drawnTick !== s.tick) {
                drawnTick = s.tick;
                send('presented', { tick: network ? s.presented : s.tick, leg: s.leg });
            }
            frames++;
            sound.consume(events, pov, view.world(), hud.caption);
            hud.update(s, view, zoom, events);
        }
    }
    function dispose() {
        if (dead) return;
        dead = true;
        stopInput();
        cancelAnimationFrame(frame);
        closeWorker();
        sound.dispose();
        store.close();
        view.dispose();
        clearMapLayers();
        game.remove();
    }
    menu();
    if (ctx.multiplayerServer && location.hash === '#multiplayer') multiplayer();
    if (navigator.userActivation?.hasBeenActive && focus() && !document.hidden) menuMusic(true, false);
    frame = requestAnimationFrame(update);
    return {
        dispose,
        inspect: () => {
            const spectator = observer && state ? observer.view(state) : null;
            return {
                graphics: view.graphics(),
                mode,
                index: state?.index ?? m.index,
                team: state?.team ?? m.team,
                teamSize: state?.teamSize ?? m.teamSize,
                role: state?.role ?? m.role,
                network: network && { transport: network.transport, mode: network.view, position: network.pos },
                worker: !!worker,
                film: reel && { time: reel.time, voice: reel.voice, replay: reel.replay },
                outro: outro?.inspect(),
                wasm: { view: !!kernel, simulation: state?.wasm ?? null },
                locked: pointerBound,
                frames,
                ...(state
                    ? {
                          tick: state.tick,
                          actors: state.actors.length,
                          stage: state.stage,
                          rules: state.mode,
                          leg: state.leg,
                          baseSpawn: state.baseSpawn,
                          packCount: state.packs.length,
                          mineCount: state.mineCount,
                          broken: state.broken.length,
                          observing: !!observer,
                          watching: spectator?.watching ?? watching,
                          camera: spectator?.camera ? { ...spectator.camera } : null,
                          eye: view.eye(),
                          cuts: state.cuts.length,
                          player: observer ? null : state.actors[state.player],
                          order: state.order,
                      }
                    : {}),
            };
        },
    };
}

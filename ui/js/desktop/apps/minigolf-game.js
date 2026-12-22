import { createScene } from './minigolf-scene.js';
import { strikeHold } from './minigolf-aim.js';
import { createDrama } from './minigolf-drama.js';
import { TERMINAL_EVENTS } from './minigolf-mechanics.js';
import { createPhysics, strengthToPower, launchSpeedFor, rollDistance, MAX_ROLL } from './minigolf-physics.js';
import { createRound, beginShot, cancelShot, resolveShot, underParStreak, advanceHole, validateSave, cloneSave, normalizeBest, recordHole, recordRound, shotLimit } from './minigolf-model.js';
import { isWeatherWorld, puddleLayout, randomSeed, weatherCondition, weatherLine, weatherOrdinal } from './minigolf-weather.js';
import { AUDIO_CREDITS, createAudio } from './minigolf-audio.js';
import { createView } from './minigolf-views.js';
import { tutorialStart, tutorialNext, tutorialView } from './minigolf-tutorial.js';
import { DEFAULT_COLORS, FLOOR_SURFACES, aimAlongPath, colorValue, assignColors, cleanName, uniqueNames, worldIds, fillText, formatToPar } from './minigolf-shared.js';
import { holeGrade, gradeTitle } from './minigolf-scorecard.js';

// Time between the last putt of a hole and the scorecard, so ball, confetti and banner stay visible.
const SCORE_DELAY_MS = 900;
// The drop into the cup needs a moment to be seen, birdies a little longer; an ace keeps the orbit, the gold rain and the fireworks.
const PAR_SCORE_DELAY_MS = 1200, BIRDIE_SCORE_DELAY_MS = 1600, ACE_SCORE_DELAY_MS = 3400;
// Degrees the camera swings around the cup while the last hole-out is celebrated (the ace swings 120).
const BIRDIE_SWEEP = 25, CALM_SWEEP = 12;
// Crowd reaction per grade; a plain bogey stays quiet.
const CROWD = { ace: ['cheer', 1], eagle: ['cheer', .7], birdie: ['cheer', .7], par: ['applause', .5], over: ['aww', .5] };
const LIQUIDS = { volcano: 'lava', frost: 'ice' };
// A resting ball closer than this (m, horizontal) to the cup centre was a near miss; wall hits harder than HARD_HIT (m/s) shake the camera.
const NEAR_MISS_RADIUS = .7, HARD_HIT = 6;

const SAVE_KEY = 'aurago.desktop.minigolf.round.v2';
const SETTINGS_KEY = 'aurago.desktop.minigolf.settings.v1';
const BEST_KEY = 'aurago.desktop.minigolf.best.v2';
const LEGACY_KEYS = ['aurago.desktop.minigolf.round.v1', 'aurago.desktop.minigolf.best.v1'];
const QUALITIES = ['auto', 'low', 'medium', 'high'];
const MECHANIC_EVENTS = new Set(['boost', 'teleport', 'cannon', 'bumper', 'capture']);
const finiteUnit = (v, fallback) => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);

// One line per known field; P5 adds its own lines. saveSettings() keeps unknown stored fields.
function normalizeSettings(stored) {
    const s = plain(stored) ? stored : {};
    return {
        music: finiteUnit(s.music, .2),
        effects: finiteUnit(s.effects, .65),
        quality: QUALITIES.includes(s.quality) ? s.quality : 'auto',
        reducedMotion: s.reducedMotion === true,
        follow: s.follow !== false,
        aimCamera: s.aimCamera === true,
        magnet: s.magnet !== false,
        tutorial: Number.isInteger(s.tutorial) && s.tutorial >= 0 && s.tutorial <= 2 ? s.tutorial : s.tutorialDone === true ? 1 : 0,
        showMap: s.showMap !== false,
        weather: s.weather !== false
    };
}

// v1 saves and bests are dropped without migration; true when the one-time notice is due.
function migrateLegacy() {
    try {
        if (!LEGACY_KEYS.some(key => localStorage.getItem(key) !== null)) return false;
        const current = [SAVE_KEY, BEST_KEY].some(key => localStorage.getItem(key) !== null);
        LEGACY_KEYS.forEach(key => localStorage.removeItem(key));
        return !current;
    } catch (_) { return false; }
}

export function mountGame(host, context = {}) {
    const tr = key => context.t?.('minigolf.' + key) || key;
    const assetURL = context.assetURL || (path => path);
    host.dataset.golfIcon = assetURL('/img/desktop-icons/minigolf.svg');
    const view = createView(host, tr, { assetURL, onFocusLost: () => focusStage() }), root = view.root;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let storageWarned = false, storedSettings = {}, settings = normalizeSettings(null);
    let best = null, checkpoint = null, manifest = null, round = null, course = null, physics = null, scene = null;
    // Weather of the current hole (or null) and how many puddles the physics kept on the lane.
    let condition = null, puddleCount = 0;
    let worlds = [], newBest = false;
    // dragActive: a pointer drag is aiming; meterLeft: ms the power meter stays after the last change; sessionShots: shots this session.
    let dragActive = false, cancelZone = false, meterLeft = 0, sessionShots = 0, hintShown = false, shotLipped = false, plaqueLeft = 0;
    let disposed = false, busy = false, loading = true, visible = true, inView = true, cameraMode = false;
    let panelKind = 'loading', track = null, tracks = [];
    // { left, run }: the scorecard (or the next practice hole) that opens once left ms of frame time have passed with no panel open.
    let pendingNext = null;
    // The start flow lives here: setup survives step changes and trips to help, settings and credits.
    // returnStack holds where those panels go back to (newest last, at most three), each entry with the opener to focus.
    const setup = { mode: 'full', holeId: null, players: [] };
    let menuStep = 'home', returnStack = [], tutorial = { step: null, finished: false };
    view.topbar(panelKind, false);
    let angle = 0, strength = .35, generation = 0, raf = 0, last = 0, previousMusic = .2;
    // strength is the UI value (drag, slider, keys); physics power = strengthToPower(strength).
    let previewAt = 0, previewKey = '', lastPreview = null;
    let lastSurface = 'grass', soundTime = 0, reduced = false;
    // Real seconds the physics still waits for the putter (swing and hit-stop); drama scales the time after that.
    let holdLeft = 0;
    const drama = createDrama();
    const held = { left: false, right: false, up: false, down: false, fine: false };
    const fetchController = new AbortController(), events = [], cleanup = [];
    const windowElement = root.closest('.vd-window');
    function read(key) { try { const data = localStorage.getItem(key); return data && data.length < 65536 ? JSON.parse(data) : null; } catch (_) { return null; } }
    function write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; }
        catch (_) { if (!storageWarned) { storageWarned = true; view.hud.toast('storage_error'); } return false; }
    }
    const stored = read(SETTINGS_KEY);
    if (plain(stored)) storedSettings = stored;
    settings = normalizeSettings(storedSettings);
    view.hud.map.setVisible(settings.showMap);
    function saveSettings() {
        const next = { ...storedSettings, ...settings };
        delete next.tutorialDone;
        storedSettings = next;
        return write(SETTINGS_KEY, next);
    }
    const knownMode = mode => mode === 'full' || mode === 'practice' || worlds.includes(mode);
    const playerLabel = index => fillText(tr('player'), { n: index + 1 });
    function focusStage() { if (!disposed && panelKind === '') scene?.canvas?.focus({ preventScroll: true }); }
    function tutorialEvent(event) {
        const next = tutorialNext(tutorial, event);
        if (next === tutorial) return;
        tutorial = next;
        if (tutorial.finished && settings.tutorial < 2) { settings.tutorial = 2; saveSettings(); }
    }
    const previewOf = id => { const value = manifest?.worlds?.find?.(world => world?.id === id)?.preview; return typeof value === 'string' && /^[a-z0-9][a-z0-9._/-]*\.(webp|png|jpe?g|avif)$/i.test(value) && !value.includes('..') ? value : null; };
    function renderMenu(focus) {
        view.menu({ step: menuStep, courses: manifest.courses, worlds: worlds.map(id => ({ id, preview: previewOf(id) })), best, setup,
            saved: checkpoint && !checkpoint.completed ? { hole: checkpoint.holeIndex + 1, total: checkpoint.courseIds.length, players: checkpoint.players.length, mode: checkpoint.mode, holeId: checkpoint.courseIds[0] } : null }, focus);
    }
    function prefillSetup() {
        const source = round || checkpoint;
        if (source?.players?.length) setup.players = source.players.map(p => ({ name: p.name, color: p.color }));
        else if (!setup.players.length) setup.players = [{ name: playerLabel(0), color: DEFAULT_COLORS[0] }];
    }
    function setPlayerCount(count) {
        const players = setup.players.slice(0, count);
        while (players.length < count) players.push({ name: playerLabel(players.length), color: undefined });
        const colors = assignColors(players.map(p => p.color));
        setup.players = players.map((p, i) => ({ ...p, color: colors[i] }));
    }
    const audio = createAudio({ assetURL, onTrack(value) { track = value; view.track(value); }, onError() { if (!disposed) view.hud.toast('audio_error'); } });
    audio.setMusicVolume(settings.music); audio.setEffectsVolume(settings.effects);

    function persist() { if (round) { checkpoint = cloneSave(round); write(SAVE_KEY, checkpoint); } }
    function effectiveReduced() { return settings.reducedMotion || media.matches || document.body.dataset.animations === 'false'; }
    function updateMotion() { reduced = effectiveReduced(); scene?.setReducedMotion(reduced); view.setReduced(reduced); }
    function direction() { return [Math.sin(angle), -Math.cos(angle)]; }
    function clearHeld() { held.left = held.right = held.up = held.down = false; held.fine = false; }
    function syncAmbient() {
        const world = !loading && course && round && !round.completed && !panelKind ? course.world : null;
        audio.setAmbient(world);
        audio.setMusic(panelKind === 'menu' || !round || round.completed || !course ? 'menu' : course.world);
    }
    function snapTowardCup(dir) {
        if (!settings.magnet || !course?.cup || !round) return dir;
        const player = round.players[round.turnIndex];
        if (!player || player.done || !physics) return dir;
        const position = physics.getBall();
        if (!position) return dir;
        const wx = course.cup[0] - position[0], wz = course.cup[2] - position[2];
        const dLength = Math.hypot(dir[0], dir[1]), wLength = Math.hypot(wx, wz);
        if (!(dLength > 0) || !(wLength > .4)) return dir;
        const dx = dir[0] / dLength, dz = dir[1] / dLength, ox = wx / wLength, oz = wz / wLength;
        const delta = Math.atan2(dx * oz - dz * ox, dx * ox + dz * oz);
        const limit = 4 * Math.PI / 180, step = Math.sign(delta) * Math.min(Math.abs(delta), 3 * Math.PI / 180);
        if (Math.abs(delta) > limit) return dir;
        const cos = Math.cos(step), sin = Math.sin(step);
        return [dx * cos - dz * sin, dx * sin + dz * cos];
    }
    function allowAim() { return !!round && !round.completed && !busy && !loading && panelKind === '' && !round.players.every(p => p.done); }
    // Flat roll distance of the current strength on grass: shorter on a wet lane.
    function flatRoll() {
        const power = strengthToPower(strength);
        return condition?.wetness ? rollDistance(launchSpeedFor(power), 'grass', condition.wetness) : power * MAX_ROLL;
    }
    function showStrength() { view.power(strength, flatRoll(), document.documentElement.lang); }
    function markStrength() { meterLeft = 1200; }
    function updateAim() {
        const enabled = allowAim();
        scene?.setAim(direction(), strength, enabled); showStrength();
        if (!enabled) { scene?.setPreview?.(null); previewKey = ''; lastPreview = null; }
        // A keyboard user who putts from the footer button must keep arrow keys, Space and Escape working.
        const controls = [root.querySelector('[data-action="shoot"]'), root.querySelector('[data-power]')];
        const hadFocus = !enabled && controls.includes(document.activeElement);
        for (const control of controls) control.disabled = !enabled;
        if (hadFocus) focusStage();
    }
    // Recompute at most every 66 ms while the aim changes, every 150 ms on
    // courses with moving obstacles, and never for an unchanged static aim.
    function refreshPreview() {
        if (!scene?.setPreview || !physics || cameraMode || !allowAim()) return;
        const dir = snapTowardCup(direction()), ball = physics.getBall();
        const key = [dir[0], dir[1], strength, ball[0], ball[2]].map(value => value.toFixed(3)).join(',');
        const interval = key !== previewKey ? 66 : course?.obstacles?.length ? 150 : Infinity;
        const now = performance.now();
        if (now - previewAt < interval) return;
        previewAt = now; previewKey = key;
        lastPreview = physics.predict(dir, strengthToPower(strength));
        scene.setPreview(lastPreview);
    }
    // Distance to the cup and the hole best under the hole name; no distance once everybody is done.
    function updatePlaque(position) {
        if (!round || !course) return;
        const distance = position && course.cup && !round.players.every(p => p.done) ? Math.hypot(position[0] - course.cup[0], position[2] - course.cup[2]) : null;
        view.hud.plaqueInfo({ distance, best: best?.holes?.[course.id] ?? null, weather: weatherText() });
    }
    // Weather and time of day of the current hole; null when the simulation is off or the world has none.
    function holeWeather() {
        if (!settings.weather || !round || !course || !isWeatherWorld(course.world)) return null;
        return weatherCondition(round.seed, weatherOrdinal(round.courseIds, manifest.courses, round.holeIndex), course.world);
    }
    function weatherText() { return condition ? weatherLine(condition, puddleCount, tr) : ''; }
    // Pushes the hole's weather into the physics, the scene, the map and the HUD; also runs when the setting changes.
    function applyHoleWeather() {
        if (!physics || !scene || !course) return;
        condition = holeWeather();
        // The layout offers twice the puddles it wants; the physics keeps the first ones that lie on flat floor.
        const layout = condition ? puddleLayout(course, condition) : null;
        physics.setWeather(condition ? { wetness: condition.wetness, puddles: layout.specs, count: layout.count } : null);
        const puddles = physics.getPuddles();
        puddleCount = puddles.length;
        scene.setWeather(condition);
        scene.setPuddles(puddles);
        view.hud.map.setPuddles(puddles);
        previewKey = ''; lastPreview = null;
        updatePlaque(round?.players[round.turnIndex]?.position);
        showStrength();
    }
    // A click or key cuts the celebration short once it had its first moment.
    function skipCelebration() { if (pendingNext && pendingNext.total - pendingNext.left > 700) { pendingNext.left = 0; scene?.orbitCup?.(0); } }
    function setTurn() {
        if (!round || round.completed || !course) return;
        const player = round.players[round.turnIndex];
        physics?.setBall(player.position);
        scene?.setBall(player.position, [0, 0, 0, 1], player.color);
        scene?.setGhosts(round.players, round.turnIndex);
        const target = aimAlongPath(course.path, player.position, course.cup);
        angle = Math.atan2(target[0] - player.position[0], -(target[2] - player.position[2]));
        scene?.resetTrail?.(); updatePlaque(player.position);
        strength = .35; cameraMode = false; scene?.setCameraMode(false); view.setCamera(false);
        view.update(round, course, busy); updateAim();
        scene?.frameTurn?.(angle, player.position);
    }
    const crowd = (mood, level) => audio.effect('crowd', { mood, level });
    function setPanel(kind) {
        clearHeld(); cancelZone = false;
        panelKind = kind; updateAim(); syncAudio();
        if (kind) { tutorialEvent({ type: 'panel' }); pendingNext = null; }
        root.dataset.panel = kind;
        root.dataset.ended = String(!!round && round.completed);
        view.topbar(kind, !!round && !round.completed);
        syncAmbient();
    }
    function syncAudio() {
        if (!visible || panelKind === 'pause' || panelKind === 'error') audio.pause();
        else audio.resume();
        if (panelKind || busy === false) audio.rolling(0, lastSurface);
    }
    function syncVisibility() {
        visible = !document.hidden && inView && root.isConnected && (!windowElement || (!windowElement.classList.contains('vd-space-hidden') && windowElement.style.display !== 'none' && !windowElement.hidden));
        if (!visible) { cancelAnimationFrame(raf); raf = 0; last = 0; }
        else if (!raf && !disposed) raf = requestAnimationFrame(frame);
        syncAudio();
    }
    function message(key) { view.hud.toast(key); }
    function holeBanner() {
        const player = round.players[round.turnIndex];
        view.hud.banner(fillText(tr('hole_par'), { hole: course.number, par: course.par }),
            [tr('course_' + course.number), round.players.length > 1 ? fillText(tr('turn_of'), { name: player.name }) : '', weatherText()], colorValue(player.color), 2.2);
    }
    function turnBanner() { const player = round.players[round.turnIndex]; view.hud.banner(fillText(tr('turn_of'), { name: player.name }), [], colorValue(player.color), 1.6); }
    // Grade of the hole just sunk; when the turn passes on in a multi-player hole the banner also names the next player.
    function gradeBanner(player, before, extra = '') {
        const name = holeGrade(player.strokes, course.par), diff = player.strokes - course.par, next = round.players[round.turnIndex];
        const passes = round.players.length > 1 && round.turnIndex !== before && !round.players.every(p => p.done);
        view.hud.banner(gradeTitle(name, tr),
            [round.players.length > 1 ? player.name : '', tr('strokes') + ': ' + player.strokes + (diff ? ' · ' + formatToPar(diff, tr('par')) : ''), extra, passes ? fillText(tr('turn_of'), { name: next.name }) : ''],
            colorValue(player.color), 2.6, name);
        return passes;
    }
    // One extra banner line: a new hole best (not in practice, which announces its own) and a streak of holes under par.
    function bannerExtra(player, previousBest) {
        const parts = [];
        if (round.mode !== 'practice' && Number.isFinite(previousBest) && player.strokes < previousBest) { parts.push(tr('new_best')); audio.effect('best', { delay: .9 }); }
        const n = underParStreak(player, round, manifest.courses);
        if (n >= 3) parts.push(fillText(tr('streak'), { n }));
        return parts.join(' \xb7 ');
    }
    const pauseInfo = () => course ? { world: tr(course.world), worldId: course.world, hole: fillText(tr('hole_par'), { hole: course.number, par: course.par }), name: tr('course_' + course.number) } : undefined;
    async function loadCourse(next, preview = false) {
        const version = ++generation; loading = true; busy = false; events.length = 0; pendingNext = null; holdLeft = 0; drama.reset();
        physics?.dispose(); physics = null; course = next; previewKey = ''; lastPreview = null; cancelZone = false;
        updateAim(); view.loading(true);
        try {
            if (!scene) scene = createScene(view.canvasHost, { assetURL, quality: settings.quality, reducedMotion: effectiveReduced(), label: tr('title'),
                onShot: shoot, onAim(dir, amount, info) {
                    if (info?.phase === 'cancel-zone') { dragActive = true; cancelZone = true; return; }
                    cancelZone = false; angle = Math.atan2(dir[0], -dir[1]); strength = amount; dragActive = info?.phase === 'drag'; markStrength(); showStrength();
                    tutorialEvent(info?.phase === 'cancel' ? { type: 'cancel' } : { type: 'drag', strength: amount });
                },
                onRocket(pan) { audio.effect('firework', { pan, delay: 0 }); },
                onPlunge(pan) { audio.effect('poof', { pan }); },
                onError() { view.loading(false); setPanel('error'); view.error('webgl_error'); }, onQuality() { message('quality_changed'); }
            });
            const loaded = await scene.load(next, { weather: holeWeather() });
            if (!loaded || disposed || version !== generation) return;
            // v2 courses read their collision meshes from the GLB; physics and the lane map share this one object.
            const playable = { ...next, colliders: loaded.colliders };
            const nextPhysics = await createPhysics(playable, { onEvent: event => events.push(event) });
            if (disposed || version !== generation) { nextPhysics.dispose(); return; }
            physics = nextPhysics; loading = false;
            if (!preview) root.dataset.world = next.world || 'neutral';
            view.hud.map.setCourse(playable);
            applyHoleWeather();
            scene.setFollow?.(settings.follow); scene.setAimCamera?.(settings.aimCamera);
            syncAmbient();
            if (!preview && round) { setTurn(); holeBanner(); }
            else scene.setBall(next.tee);
            view.loading(false);
            updateAim(); syncVisibility();
        } catch (error) {
            if (disposed || version !== generation) return;
            loading = false; view.loading(false); setPanel('error'); view.error(scene ? 'load_error' : 'webgl_error');
        }
    }
    function showMenu() {
        if (busy && checkpoint && manifest) { round = cloneSave(checkpoint); busy = false; holdLeft = 0; drama.reset(); setTurn(); }
        view.hud.clearToasts();
        returnStack = []; prefillSetup(); menuStep = 'home'; setPanel('menu'); renderMenu(); view.progress(null);
    }
    async function startRound({ mode, holeId, players }) {
        const courses = mode === 'full' || mode === 'practice' ? manifest.courses : manifest.courses.filter(c => c.world === mode);
        round = createRound(courses, { players, mode, holeId });
        newBest = false; sessionShots = 0; returnStack = []; tutorial = settings.tutorial < 2 ? tutorialStart() : { step: null, finished: false }; persist(); view.close(); setPanel('');
        await loadCourse(manifest.courses.find(c => c.id === round.courseIds[0]));
        focusStage();
    }
    async function start() {
        if (!manifest || loading) return;
        const names = uniqueNames(setup.players.map((p, i) => cleanName(p.name, playerLabel(i))));
        const colors = assignColors(setup.players.map(p => p.color));
        await startRound({ mode: setup.mode, holeId: setup.mode === 'practice' ? setup.holeId : undefined, players: names.map((name, i) => ({ name, color: colors[i] })) });
    }
    async function resume() {
        if (!checkpoint || !validateSave(checkpoint, manifest.courses) || checkpoint.completed) return;
        round = cloneSave(checkpoint); sessionShots = 0; returnStack = []; tutorial = settings.tutorial < 2 ? tutorialStart() : { step: null, finished: false }; view.close(); setPanel('');
        // A save from before the weather simulation gets its seed now, so every later resume keeps the same sky.
        if (!Number.isInteger(round.seed)) { round.seed = randomSeed(); persist(); }
        await loadCourse(manifest.courses.find(c => c.id === round.courseIds[round.holeIndex]));
        if (!disposed && round.players.every(p => p.done)) showScore(); else focusStage();
    }
    function shoot(dir = direction(), amount = strength) {
        dragActive = false; cancelZone = false;
        if (cameraMode) { if (allowAim()) message('tutorial_camera'); return; }
        if (!allowAim() || !visible || context.isActive?.() === false) return;
        dir = snapTowardCup(dir);
        if (!physics.shoot(dir, strengthToPower(amount))) return;
        if (!beginShot(round)) { physics.setBall(round.players[round.turnIndex].position); return; }
        angle = Math.atan2(dir[0], -dir[1]); strength = amount; busy = true; shotLipped = false; clearHeld();
        meterLeft = 0; sessionShots++; tutorialEvent({ type: 'shot' });
        const ballPosition = physics.getBall();
        holdLeft = reduced ? 0 : strikeHold(amount);
        drama.begin({ from: ballPosition, cup: course.cup, reduced, wetness: condition?.wetness || 0 });
        audio.effect('strike', { speed: amount * 12, pan: scene?.panAt?.(ballPosition) ?? 0, delay: reduced ? 0 : .06 });
        scene.burst('strike', ballPosition, amount * 2, { surface: lastSurface });
        scene.setRestMark?.(null);
        view.update(round, course, busy); updateAim();
    }
    // Mechanic events never end the shot: sound and sparks only.
    function mechanicEvent(event) {
        if (!busy) return;
        const pan = scene?.panAt?.(event.position) ?? 0;
        if (event.type === 'boost') { audio.effect('boost', { speed: event.speed, pan }); scene.burst('boost', event.position, event.speed); }
        else if (event.type === 'teleport') {
            audio.effect('teleport', { pan });
            scene.burst('teleport', event.position); scene.burst('teleport', event.exit);
            scene.resetTrail?.();
        } else if (event.type === 'cannon') { audio.effect('cannon', { pan }); scene.burst('cannon', event.position, 2); scene.shake?.(.8); }
        else if (event.type === 'capture') { audio.effect('capture', { pan }); scene.burst('spark', event.position, .5); }
        else if (event.type === 'bumper') { audio.effect('bumper', { speed: event.speed, pan }); scene.burst('bumper', event.at ?? event.position, event.speed, { radius: event.radius }); }
    }
    function handleEvents() {
        for (const event of events.splice(0)) {
            if (MECHANIC_EVENTS.has(event.type)) { mechanicEvent(event); continue; }
            if (event.type === 'lip') { if (busy) { shotLipped = true; scene.burst('lip', course.cup); } continue; }
            if (event.type === 'impact') {
                lastSurface = event.surface || 'grass';
                if (busy && event.speed > .25 && performance.now() - soundTime > 65) {
                    soundTime = performance.now();
                    audio.effect('impact', { speed: event.speed, surface: lastSurface, pan: scene?.panAt?.(event.position) ?? 0 });
                    scene.burst('impact', event.position, Math.min(1, event.speed / 8), { surface: lastSurface });
                }
                if (busy && !FLOOR_SURFACES.has(lastSurface) && event.speed > HARD_HIT) scene.shake?.(Math.min(1, .35 + (event.speed - HARD_HIT) / 6));
                continue;
            }
            if (!TERMINAL_EVENTS.has(event.type) || !busy || !round) continue;
            // Resolving advances the turn: note the player, the lie and the hole best first.
            const finishingPlayer = round.players[round.turnIndex], before = round.turnIndex, previousBest = best?.holes?.[course.id];
            const lipped = shotLipped, pan = scene?.panAt?.(event.position) ?? 0;
            shotLipped = false;
            drama.finish(event.type === 'cup');
            if (!resolveShot(round, event, course)) { cancelShot(round); busy = false; audio.rolling(0, lastSurface); setTurn(); continue; }
            busy = false; audio.rolling(0, lastSurface); tutorialEvent({ type: 'resolved' });
            let ace = false, delay = SCORE_DELAY_MS, sweep = CALM_SWEEP;
            if (event.type === 'water' || event.type === 'out') {
                if (event.type === 'water') { if (scene.burst('water', event.position) !== false) audio.effect(LIQUIDS[course.world] || 'splash', { speed: event.speed, pan }); crowd('aww', .5); scene.react?.('sad'); }
                else { if (scene.burst('dust', event.position) !== false) audio.effect('poof', { pan }); }
                message(event.type);
                scene.setRestMark?.(finishingPlayer.position);
            } else if (event.type === 'cup') {
                audio.effect('cup', { speed: event.speed, pan });
                const grade = holeGrade(finishingPlayer.strokes, course.par);
                ace = grade === 'ace';
                if (grade === 'birdie' || grade === 'eagle') sweep = BIRDIE_SWEEP;
                delay = ace ? ACE_SCORE_DELAY_MS : grade === 'birdie' || grade === 'eagle' ? BIRDIE_SCORE_DELAY_MS : grade === 'par' ? PAR_SCORE_DELAY_MS : SCORE_DELAY_MS;
                if (CROWD[grade]) crowd(...CROWD[grade]);
                scene.react?.(finishingPlayer.strokes <= course.par ? 'joy' : 'sad');
                audio.effect('flag', { pan });
                scene.holeOut?.(event.position); scene.kickFlag?.(2);
                scene.burst(ace ? 'ace' : 'cup', course.cup, 1, { grade }); gradeBanner(finishingPlayer, before, bannerExtra(finishingPlayer, previousBest));
                const cue = { ace: 'fanfare', eagle: 'chime', birdie: 'chime', bogey: 'low', over: 'low' }[grade];
                if (cue) audio.effect(cue, { delay: .35 });
            } else if (event.forced) message('stuck');
            else if (lipped || Math.hypot(event.position[0] - course.cup[0], event.position[2] - course.cup[2]) < NEAR_MISS_RADIUS) {
                message('near_miss'); audio.effect('lip', { pan }); scene.kickFlag?.(1.2); crowd('gasp', .6);
            }
            if (event.type !== 'cup') {
                const limit = shotLimit(course.par);
                if (finishingPlayer.shots >= limit) message('limit');
                else if (!finishingPlayer.done && finishingPlayer.shots === limit - 2) view.hud.toast('limit_warning', { n: 2 });
                else if (!finishingPlayer.done && finishingPlayer.shots === limit - 1) message('limit_last');
            }
            persist();
            if (round.players.every(p => p.done)) {
                if (recordHole(best, round, course)) { write(BEST_KEY, best); if (round.mode === 'practice') { newBest = true; view.hud.announce(tr('new_best')); } }
                view.update(round, course, false); updatePlaque(null);
                const finish = () => { if (round.mode === 'practice') nextHole().catch(fail); else showScore(true); };
                if (reduced) finish();
                else { if (ace) scene.orbitCup?.(3); else if (event.type === 'cup') scene.orbitCup?.(delay / 1000, sweep); pendingNext = { left: delay, total: delay, run: finish }; }
            }
            else {
                setTurn();
                const changed = round.turnIndex !== before;
                if (event.type !== 'cup' && round.players.length > 1 && changed) { turnBanner(); audio.effect('turn', { delay: .25 }); }
                if (!changed && (event.type === 'water' || event.type === 'out')) scene.popBall?.();
                // After a hole-out the camera stays on the cup until the ball has dropped, after a splash until it was seen.
                const hold = event.type === 'cup' ? .8 : event.type === 'water' ? .75 : 0;
                const linger = !reduced && !settings.aimCamera ? hold : 0;
                // The scene snaps under reduced motion; frameTurn re-issues the turn tween that glideToBall replaces (a no-op while the aim camera is off).
                if (scene.glideToBall?.(linger) && !reduced) audio.effect('whoosh', { delay: linger });
                if (!linger) scene.frameTurn?.(angle, round.players[round.turnIndex].position);
            }
        }
    }
    function showScore(animate = false, focus) {
        if (!round) return;
        setPanel('scorecard'); view.scorecard({ round, courses: manifest.courses, best, newBest, animate, tier: scene?.stats().tier }, focus);
    }
    function fail() { if (!disposed) { setPanel('error'); view.error('load_error'); } }
    async function nextHole() {
        if (!advanceHole(round, manifest.courses)) return;
        persist();
        if (round.completed) {
            if (recordRound(best, round)) { write(BEST_KEY, best); newBest = true; view.hud.announce(tr('new_best')); }
            audio.effect('win', { speed: 1 }); scene.burst('win', course.cup); showScore(true);
        } else { view.close(); setPanel(''); await loadCourse(manifest.courses.find(c => c.id === round.courseIds[round.holeIndex])); focusStage(); }
    }
    // Remembers the panel that help, settings or credits cover, and the button that opened them (a selector for the view to focus on return).
    const openerSelector = button => button?.dataset?.action ? (button.closest('.mg-topbar') ? '.mg-topbar' : '.mg-panel') + ' [data-action="' + button.dataset.action + '"]' : undefined;
    function pushReturn(kind, button) {
        if (panelKind === kind) return;
        returnStack.push({ panel: panelKind, menuStep, focus: openerSelector(button) });
        if (returnStack.length > 3) returnStack.shift();
    }
    const inRoundPanels = () => !!round && !round.completed && returnStack.some(entry => entry.panel === '' || entry.panel === 'pause');
    function reopen(target) {
        const focus = target.focus;
        if (target.panel === 'menu') { menuStep = target.menuStep; setPanel('menu'); renderMenu(focus); }
        else if (target.panel === 'pause') { setPanel('pause'); view.pause(focus, pauseInfo()); }
        else if (target.panel === 'settings') { setPanel('settings'); view.settings(settings, track, focus); }
        else if (target.panel === 'credits') { setPanel('credits'); view.credits(tracks, focus); }
        else if (target.panel === 'help') { setPanel('help'); view.help({ inRound: inRoundPanels() }, focus); }
        else if (target.panel === 'scorecard') showScore(false, focus);
        // Settings or help opened during the last celebration: the hole is over, so the scorecard is due.
        else if (round && !round.completed && round.players.every(p => p.done)) showScore();
        else { view.close(); setPanel(''); focusStage(); }
    }
    function closePanel() {
        if (['help', 'settings', 'credits'].includes(panelKind)) {
            if (returnStack.length) { reopen(returnStack.pop()); return; }
            if (panelKind === 'credits') { setPanel('settings'); view.settings(settings, track); return; }
        }
        if (!round || round.completed) { showMenu(); return; }
        if (round.players.every(p => p.done)) { showScore(); return; }
        view.close(); setPanel(''); focusStage();
    }
    const actions = {
        start, resume, shoot: () => shoot(), 'next-hole': nextHole,
        menu: showMenu, scorecard: () => showScore(), focus: () => scene?.focusBall(), overview: () => scene?.glideToOverview?.(),
        pause() { if (panelKind === 'pause') closePanel(); else { setPanel('pause'); view.pause(undefined, pauseInfo()); } },
        async again() {
            if (!round) return;
            await startRound({ mode: round.mode, holeId: round.mode === 'practice' ? round.courseIds[0] : undefined, players: round.players.map(p => ({ name: p.name, color: p.color })) });
        },
        holes() {
            if (!round) return;
            setup.players = round.players.map(p => ({ name: p.name, color: p.color })); setup.mode = 'practice'; menuStep = 'holes'; setPanel('menu'); renderMenu();
        },
        back() {
            menuStep = menuStep === 'players' && setup.mode === 'practice' ? 'holes' : 'home';
            renderMenu(menuStep === 'holes' ? `[data-hole-id="${CSS.escape(setup.holeId || '')}"]` : `[data-round="${CSS.escape(setup.mode)}"]`);
        },
        settings(button) { pushReturn('settings', button); setPanel('settings'); view.settings(settings, track); },
        help(button) { if (panelKind === 'help') return; pushReturn('help', button); setPanel('help'); view.help({ inRound: inRoundPanels() }); },
        close: closePanel,
        camera() { clearHeld(); cameraMode = !cameraMode; scene?.setCameraMode(cameraMode); view.setCamera(cameraMode); },
        map() { settings.showMap = !settings.showMap; saveSettings(); view.hud.map.setVisible(settings.showMap); },
        'tutorial-skip': () => tutorialEvent({ type: 'skip' }),
        'tutorial-done': () => tutorialEvent({ type: 'confirm' }),
        'tutorial-again'() { tutorial = tutorialStart(); returnStack = []; reopen({ panel: '' }); },
        'next-track': () => audio.nextTrack(),
        mute() { if (settings.music > 0) { previousMusic = settings.music; settings.music = 0; } else settings.music = previousMusic || .2; audio.setMusicVolume(settings.music); saveSettings(); view.settings(settings, track, '[data-action="mute"]'); },
        credits(button) { pushReturn('credits', button); setPanel('credits'); view.credits(tracks); },
        async retry() { if (!manifest) await initialize(); else { scene?.dispose(); scene = null; view.close(); setPanel(round ? '' : 'menu'); await loadCourse(course || manifest.courses[0], !round); focusStage(); if (!round && panelKind !== 'error') showMenu(); } }
    };
    function click(event) {
        const card = event.target.closest('[data-round]'), tile = event.target.closest('[data-hole-id]');
        if (card && panelKind === 'menu') { audio.ui('card'); setup.mode = card.dataset.round; if (setup.mode !== 'practice') setup.holeId = null; menuStep = setup.mode === 'practice' ? 'holes' : 'players'; renderMenu(); return; }
        if (tile && panelKind === 'menu') { audio.ui('card'); setup.mode = 'practice'; setup.holeId = tile.dataset.holeId; menuStep = 'players'; renderMenu(); return; }
        const button = event.target.closest('[data-action]');
        if (button && !button.disabled && actions[button.dataset.action]) {
            audio.ui(button.dataset.action);
            Promise.resolve(actions[button.dataset.action](button)).catch(fail);
        }
    }
    function input(event) {
        const element = event.target;
        if (element.matches('[data-power]')) { strength = Number(element.value) / 100; markStrength(); updateAim(); tutorialEvent({ type: 'strength', strength }); }
        else if (element.matches('[data-music]')) { settings.music = Number(element.value) / 100; audio.setMusicVolume(settings.music); saveSettings(); view.muteLabel(settings.music === 0); }
        else if (element.matches('[data-effects]')) { settings.effects = Number(element.value) / 100; audio.setEffectsVolume(settings.effects); saveSettings(); }
        else if (element.matches('[data-player-name]')) { const player = setup.players[Number(element.closest('[data-player-index]').dataset.playerIndex)]; if (player) player.name = element.value; }
    }
    function change(event) {
        const element = event.target;
        if (element.type === 'checkbox') audio.ui(element.checked ? 'switch-on' : 'switch-off');
        else if (element.matches('[data-quality],[data-player-count],[data-player-color]')) audio.ui('select');
        if (element.matches('[data-player-count]')) { setPlayerCount(Number(element.value)); renderMenu('[data-player-count]:checked'); }
        if (element.matches('[data-player-color]')) { const player = setup.players[Number(element.closest('[data-player-index]').dataset.playerIndex)]; if (player) { player.color = element.value; view.syncPlayerColors(setup.players); } }
        if (element.matches('[data-quality]')) { settings.quality = element.value; scene?.setQuality(settings.quality); saveSettings(); }
        if (element.matches('[data-motion]')) { settings.reducedMotion = element.checked; updateMotion(); saveSettings(); }
        if (element.matches('[data-follow]')) { settings.follow = element.checked; scene?.setFollow?.(settings.follow); saveSettings(); }
        if (element.matches('[data-aim-camera]')) { settings.aimCamera = element.checked; scene?.setAimCamera?.(settings.aimCamera); saveSettings(); }
        if (element.matches('[data-magnet]')) { settings.magnet = element.checked; saveSettings(); }
        if (element.matches('[data-weather]')) { settings.weather = element.checked; saveSettings(); applyHoleWeather(); }
    }
    const heldMap = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    function key(event) {
        if (context.isActive?.() === false || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.type === 'keydown') { scene?.skipIntro?.(); if (event.key === ' ' || event.key === 'Enter') skipCelebration(); }
        if (event.key === 'Enter' && event.type === 'keydown' && event.target.matches('[data-player-name]') && panelKind === 'menu' && menuStep === 'players') {
            event.preventDefault(); if (!event.repeat) Promise.resolve(actions.start()).catch(fail); return;
        }
        const name = heldMap[event.key];
        if (event.key === 'Shift') { held.fine = event.type === 'keydown'; return; }
        if (name && event.type === 'keyup') { held[name] = false; return; }
        if (event.key === '?' && event.type === 'keydown') {
            if (event.target.matches('textarea,input:not([type=range]):not([type=checkbox]):not([type=radio])') || ['help', 'loading', 'error'].includes(panelKind)) return;
            event.preventDefault(); actions.help(); return;
        }
        if (event.key === 'Escape') {
            if (event.type !== 'keydown') return;
            if (scene?.cancelDrag?.()) { event.preventDefault(); return; }
            event.preventDefault();
            if (panelKind === 'menu') { if (menuStep !== 'home') actions.back(); return; }
            if (!['loading', 'error'].includes(panelKind)) panelKind ? closePanel() : actions.pause();
            return;
        }
        if (event.type !== 'keydown') return;
        const typing = event.target.closest('input,select,textarea,button');
        if (event.key === ' ') {
            if (typing || !allowAim()) return;
            event.preventDefault();
            if (!event.repeat) shoot();
            return;
        }
        // Single keys for the four view toggles. A focused button does not stop them, a text field does.
        const shortcut = { c: 'camera', m: 'map', f: 'focus', o: 'overview' }[event.key.toLowerCase()];
        if (shortcut && !event.repeat && !panelKind && !event.target.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]),select,textarea')) {
            event.preventDefault();
            actions[shortcut]();
            return;
        }
        if (!name || typing || cameraMode || !allowAim()) return;
        event.preventDefault();
        held.fine = event.shiftKey;
        if (event.repeat) return;
        held[name] = true;
        const fine = event.shiftKey;
        if (name === 'left') angle -= fine ? .008 : .035;
        if (name === 'right') angle += fine ? .008 : .035;
        if (name === 'up') strength = Math.min(1, strength + (fine ? .005 : .02));
        if (name === 'down') strength = Math.max(.02, strength - (fine ? .005 : .02));
        if (name === 'left' || name === 'right') tutorialEvent({ type: 'turn' });
        if (name === 'up' || name === 'down') { markStrength(); tutorialEvent({ type: 'strength', strength }); }
        updateAim();
    }
    function gesture() { void audio.unlock().then(syncAudio).catch(() => { if (!disposed) view.hud.toast('audio_error'); }); }
    root.addEventListener('click', click); root.addEventListener('input', input); root.addEventListener('change', change);
    root.addEventListener('keydown', key); root.addEventListener('keyup', key); window.addEventListener('blur', clearHeld);
    root.addEventListener('pointerdown', gesture); root.addEventListener('keydown', gesture);
    view.canvasHost.addEventListener('pointerdown', skipCelebration);
    cleanup.push(() => view.canvasHost.removeEventListener('pointerdown', skipCelebration));
    document.addEventListener('visibilitychange', syncVisibility); media.addEventListener('change', updateMotion);
    cleanup.push(() => { root.removeEventListener('click', click); root.removeEventListener('input', input); root.removeEventListener('change', change); root.removeEventListener('keydown', key); root.removeEventListener('keyup', key); window.removeEventListener('blur', clearHeld); root.removeEventListener('pointerdown', gesture); root.removeEventListener('keydown', gesture); document.removeEventListener('visibilitychange', syncVisibility); media.removeEventListener('change', updateMotion); });
    const visibilityObserver = new MutationObserver(syncVisibility);
    if (windowElement) visibilityObserver.observe(windowElement, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    const motionObserver = new MutationObserver(updateMotion); motionObserver.observe(document.body, { attributes: true, attributeFilter: ['data-animations'] });
    const intersection = new IntersectionObserver(entries => { inView = !!entries[0]?.isIntersecting; syncVisibility(); }); intersection.observe(root);
    cleanup.push(() => { visibilityObserver.disconnect(); motionObserver.disconnect(); intersection.disconnect(); });
    function frame(time) {
        raf = 0; if (disposed || !visible) return;
        const dt = last ? Math.min(.12, (time - last) / 1000) : 0; last = time;
        let snapshot = physics?.getSnapshot();
        let timeScale = 1, close = 0;
        if (physics && !loading && panelKind === '' && !round?.completed) {
            // Hit-stop first, then the drama: both only change how much time the fixed-step physics is handed.
            const waited = Math.min(holdLeft, dt); holdLeft -= waited;
            const state = drama.update(dt, snapshot, course?.cup, course?.cupRadius);
            if (state.started) audio.effect('slowmo');
            if (state.flag) { audio.effect('flag', { pan: scene?.panAt?.(snapshot.position) ?? 0 }); scene?.kickFlag?.(1.4); }
            const simDt = (dt - waited) * state.scale;
            timeScale = dt > 0 ? simDt / dt : 1; close = state.blend;
            snapshot = physics.step(simDt); handleEvents();
        }
        if (pendingNext && panelKind === '' && (pendingNext.left -= dt * 1000) <= 0) { const { run } = pendingNext; pendingNext = null; run(); }
        if (scene) {
            snapshot = { ...(physics?.getSnapshot() || snapshot), obstacles: physics?.getObstacles() || [], color: round?.players[round.turnIndex]?.color || DEFAULT_COLORS[0], surface: lastSurface, timeScale, drama: close };
            scene.update(panelKind === 'pause' ? 0 : dt, snapshot);
        }
        if (busy && !panelKind && snapshot?.velocity) audio.rolling(Math.hypot(...snapshot.velocity) * timeScale, lastSurface, scene?.panAt?.(snapshot.position) ?? 0);
        if ((held.left || held.right || held.up || held.down) && !panelKind && !cameraMode && allowAim() && dt) {
            const fine = held.fine;
            const rotate = (held.right ? 1 : 0) - (held.left ? 1 : 0);
            const lift = (held.up ? 1 : 0) - (held.down ? 1 : 0);
            if (rotate) angle += rotate * (fine ? .35 : 1.15) * dt;
            if (lift) { strength = Math.max(.02, Math.min(1, strength + lift * .55 * dt)); markStrength(); tutorialEvent({ type: 'strength', strength }); }
            if (rotate || lift) updateAim();
        }
        if (!busy && !panelKind && !loading) refreshPreview();
        if (busy && !panelKind && snapshot?.position && (plaqueLeft -= dt * 1000) <= 0) { plaqueLeft = 250; updatePlaque(snapshot.position); }
        if (round && course && !panelKind && snapshot && settings.showMap) {
            // The map shows the aim of the active player as the predicted path (or flat roll distance fallback).
            const dir = allowAim() && !cameraMode ? snapTowardCup(direction()) : null;
            view.hud.map.update(round.players, round.turnIndex, round.players.map((player, index) => index === round.turnIndex ? (snapshot.position || player.position) : player.position), snapshot.obstacles || [],
                dir && !cancelZone ? { x: dir[0], z: dir[1], length: flatRoll(), points: lastPreview?.points } : null);
        }
        // While the player aims, an arrow on the stage edge points at the cup once it is out of view.
        const cup = !busy && course?.cup && scene && allowAim() ? scene.screenPosition(course.cup) : null;
        view.hud.cupPointer(cup && !cup.visible ? scene.offscreenDirection(course.cup) : null);
        meterLeft = Math.max(0, meterLeft - dt * 1000);
        const meterOn = !!scene && allowAim() && !cameraMode && (dragActive || meterLeft > 0);
        const ball = scene && (meterOn || tutorial.step) ? scene.screenPosition?.() || { visible: false } : { visible: false };
        view.hud.meter(meterOn ? ball : null, cancelZone);
        const hintOn = allowAim() && sessionShots < 3 && !tutorial.step;
        if (hintOn !== hintShown) { hintShown = hintOn; view.hud.hint(hintOn ? tr('aim_hint') : ''); }
        view.coach.render(tutorialView(tutorial, { panel: !!panelKind, camera: cameraMode, canAim: allowAim(), ballVisible: ball.visible }), ball);
        view.hud.tick(time);
        raf = requestAnimationFrame(frame);
    }
    async function initialize() {
        loading = true; view.loading(true);
        try {
            const response = await fetch(assetURL('/3d/minigolf/manifest.json'), { signal: fetchController.signal });
            if (!response.ok) throw Error('manifest');
            const data = await response.json();
            if (disposed) return;
            // Manifest version 2: the collision meshes come from the GLB (the asset test checks the digest in the
            // manifest), and every world of the manifest ships its six courses.
            if (data.version !== 2 || !Array.isArray(data.courses) || !Array.isArray(data.worlds) || data.courses.length !== data.worlds.length * 6 || data.courses.some(c => !/^course-\d{2}\.glb$/.test(c.model) || typeof c.collision?.digest !== 'string')) throw Error('manifest');
            manifest = data; view.setCourses(manifest.courses);
            const legacyReset = migrateLegacy();
            worlds = worldIds(manifest.courses);
            best = normalizeBest(read(BEST_KEY), manifest.courses);
            const saved = read(SAVE_KEY);
            checkpoint = saved && validateSave(saved, manifest.courses) && knownMode(saved.mode) ? saved : null;
            // A save from before the weather simulation gets its seed now, so every later resume keeps the same sky.
            if (checkpoint && !Number.isInteger(checkpoint.seed)) { checkpoint = { ...checkpoint, seed: randomSeed() }; write(SAVE_KEY, checkpoint); }
            tracks = AUDIO_CREDITS;
            await loadCourse(manifest.courses[0], true);
            if (!disposed && panelKind !== 'error') { showMenu(); if (legacyReset) message('progress_reset'); }
        } catch (_) { if (!disposed) { loading = false; view.loading(false); setPanel('error'); view.error('load_error'); } }
    }
    updateMotion(); syncVisibility(); void initialize();
    return {
        inspect() { return { timeScale: drama.scale, round: round && cloneSave(round), course: course?.id, busy, loading, visible, panel: panelKind, menuStep: panelKind === 'menu' ? menuStep : null, tutorial: tutorial.step, physics: physics?.getSnapshot(), graphics: scene?.stats(), audio: audio.getState(), hud: view.hud.inspect(),
            weather: condition ? { kind: condition.kind, phase: condition.phase, hour: condition.hour, wetness: condition.wetness, puddles: puddleCount, seed: condition.seed, ordinal: condition.ordinal } : null, weatherSetting: settings.weather }; },
        dispose() {
            if (disposed) return; disposed = true; generation++; fetchController.abort(); cancelAnimationFrame(raf);
            for (const dispose of cleanup) dispose();
            physics?.dispose(); physics = null; scene?.dispose(); scene = null;
            audio.dispose(); visible = false; raf = 0; view.dispose();
        }
    };
}

/* Runenpfad desktop window lifecycle, HUD, modal dialogs and input controller. */
(function (root) {
    'use strict';

    const LOCALES = new Set(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const PACKS = '/api/game-maker/asset-packs/';
    const sessions = new Map();

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function pickLocale(ctx) {
        const raw = String((ctx && ctx.lang) || root.SYSTEM_LANG || document.documentElement.lang || 'de').slice(0, 2).toLowerCase();
        return LOCALES.has(raw) ? raw : 'en';
    }

    function dispose(windowId) {
        const active = sessions.get(windowId);
        if (!active) return;
        sessions.delete(windowId);
        active.cleanup();
    }

    function render(host, windowId, ctx) {
        dispose(windowId);
        ctx = ctx || {};
        const Levels = root.RunenpfadLevels;
        const Sim = root.RunenpfadSim;
        const View = root.RunenpfadView;
        const Audio = root.RunenpfadAudio;
        const Hud = root.RunenpfadHud;

        const controller = new AbortController();
        const locale = pickLocale(ctx);
        let disposed = false;
        let generation = 0;
        let rafId = 0;
        let lastFrameMs = 0;
        let texts = {};
        let sheets = null;
        let renderer = null;
        let audio = null;
        let music = null;
        let postfx = null;
        let sim = null;
        // Declared before the first readProfile() call: that call assigns it, and a later `let` would throw there.
        let rejectedRaw = null; // stored value that failed to import; backed up before the first overwrite
        let profile = readProfile();
        let cut = null; // cutscene overlay controller (created at boot, needs audio and music)
        let cutIds = null; // scene ids of the running cutscene
        let userPaused = false;
        let resetArmed = false;
        let heroArmed = ''; // hero id waiting for the confirming second click
        let heroArmTimer = 0;
        let cardKind = null; // 'won' | 'lost' while a round card is shown
        let cardShownAt = 0;
        let newUnlock = false; // the stage just won opened the next level (win card cue)
        let restartArm = ''; // '' | 'key' | 'pause': a restart of a run at risk waits for its second press (3 s)
        let restartTimer = 0;
        let loseTimer = 0; // the lose card appears 650 ms after the defeat
        let dailyRun = null; // { ymd, time } while a daily climb runs; time adds up the finished floors

        const input = root.RunenpfadInput.create({ dialogOpen: function () { return anyDialogOpen(); } });
        const keyState = input.keyState;
        const edgeState = input.edgeState;
        const touchState = input.touchState;

        function t(key) {
            const v = texts[key];
            if (typeof v === 'string') return v;
            if (ctx.t) {
                const ext = ctx.t(key);
                if (typeof ext === 'string' && ext !== key) return ext;
            }
            return key;
        }

        function fill(key, params) {
            return t(key).replace(/\{([a-zA-Z0-9_]+)\}/g, function (m, name) {
                return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m;
            });
        }

        // UI cue through the audio controller (cues and volume setters come from audio.js; every call is guarded).
        function cue(id) { if (audio && typeof audio.play === 'function') audio.play(id); }
        // Interior rooms get their own ambience bed (audio-mix.js); everywhere else the stage ambience.
        function amb() {
            const Mix = root.RunenpfadAudioMix;
            return Mix && typeof Mix.ambienceFor === 'function' ? Mix.ambienceFor(sim) : sim.stage.ambience;
        }
        function reduced() {
            return !!((document.body && document.body.dataset.animations === 'false') || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches));
        }
        function applyVolumes() {
            if (!audio) return;
            if (typeof audio.setSfxVolume === 'function') audio.setSfxVolume(profile.sfxVol);
            if (typeof audio.setMusicVolume === 'function') audio.setMusicVolume(profile.musicVol);
        }

        function readProfile() {
            try {
                const raw = root.localStorage.getItem(Sim.STORAGE_KEY);
                if (!raw) return Sim.createDefaultProfile();
                rejectedRaw = raw;
                const imported = raw.length > 16384 ? null : Sim.importProfile(JSON.parse(raw));
                if (imported) rejectedRaw = null;
                return imported || Sim.createDefaultProfile();
            } catch (err) {
                return Sim.createDefaultProfile();
            }
        }

        function writeProfile() {
            if (!profile) return;
            try {
                if (rejectedRaw !== null) {
                    const bak = Sim.STORAGE_KEY + '.bak';
                    if (rejectedRaw.length <= 16384 && root.localStorage.getItem(bak) === null) root.localStorage.setItem(bak, rejectedRaw);
                    rejectedRaw = null;
                }
                root.localStorage.setItem(Sim.STORAGE_KEY, JSON.stringify(Sim.exportProfile(profile)));
            } catch (err) { /* ignore storage quota/private mode */ }
        }

        // Build DOM tree via safe element/textContent primitives
        const shell = el('section', 'rp-app');
        shell.tabIndex = 0;
        shell.setAttribute('aria-label', ctx.t ? ctx.t('desktop.app_runenpfad') : 'Runenpfad');
        shell.setAttribute('lang', locale);

        const stageWrap = el('div', 'rp-stage');
        const canvas = el('canvas', 'rp-canvas');
        canvas.setAttribute('aria-hidden', 'true'); // the HUD carries the information
        stageWrap.append(canvas);

        const hud = root.RunenpfadHud.create({
            el: el, t: t, fill: fill, Levels: Levels, Sim: Sim, play: cue, reduced: reduced,
            gamepadSeen: function () { return !!(gamepad && gamepad.seen()); }
        });
        const heroBtn = hud.heroBtn;
        const levelsBtn = hud.levelsBtn;
        const shopBtn = hud.shopBtn;
        const hudSoundBtn = hud.soundBtn;
        const pauseBtn = hud.pauseBtn;
        const healBtn = hud.healBtn;
        // Dialogue and trade window (dialogue-ui.js) and the games window (games-ui.js); `emit` forwards events raised outside a simulation tick.
        function emitOutside(evs) { if (!sim) return; if (renderer) renderer.handleEvents(evs, sim); if (audio) audio.handleEvents(evs, amb(), renderer ? renderer.getCamera() : null); }
        const talk = root.RunenpfadDialogueUi ? root.RunenpfadDialogueUi.create({
            el: el, t: t, fill: fill, hud: hud, Sim: Sim, isBlocked: function () { return anyDialogOpen() || !!cardKind; },
            flush: function () { flushStory(); }, emit: emitOutside
        }) : null;
        const games = root.RunenpfadGamesUi ? root.RunenpfadGamesUi.create({
            el: el, t: t, fill: fill, hud: hud, isBlocked: function () { return anyDialogOpen() || !!cardKind; },
            flush: function () { flushStory(); }, emit: emitOutside, cue: cue,
            onChange: function () { syncAudioActive(); if (!gamesOpen()) shell.focus({ preventScroll: true }); }
        }) : null;

        // Touch controls (visible while data-rp-touch is 1)
        const touch = el('div', 'rp-touch');
        touch.setAttribute('aria-hidden', 'true');
        const coarse = root.matchMedia ? root.matchMedia('(pointer: coarse)') : null;
        shell.dataset.rpTouch = coarse && coarse.matches ? '1' : '0'; // touch controls show for touch input only (CSS)
        const touchLeftGroup = el('div', 'rp-touch-group');
        const touchRightGroup = el('div', 'rp-touch-group');
        touch.append(touchLeftGroup, touchRightGroup);

        // Cards: Loading, Error, Win, Lose
        const loadingCard = el('div', 'rp-card rp-loading');
        const loadingText = el('p');
        loadingCard.append(loadingText);

        const errorCard = el('div', 'rp-card rp-error');
        errorCard.hidden = true;
        const errorText = el('p');
        const retryBtn = el('button', 'rp-btn rp-btn-primary');
        retryBtn.type = 'button';
        errorCard.append(errorText, retryBtn);

        function cardButton(className) {
            const b = el('button', className);
            b.type = 'button';
            return b;
        }

        const winCard = el('div', 'rp-card rp-win');
        winCard.hidden = true;
        const winTitle = el('h2');
        const winStars = el('div', 'rp-stars-row');
        const winGoals = el('ul', 'rp-goals');
        const winPlaques = el('div', 'rp-plaques');
        const winBody = el('p', 'rp-sr');
        const winRow = el('div', 'rp-row-actions');
        const winNextBtn = cardButton('rp-btn rp-btn-primary');
        const winReplayBtn = cardButton('rp-btn');
        const winShopBtn = cardButton('rp-btn rp-btn-gold');
        const winLevelsBtn = cardButton('rp-btn');
        winRow.append(winNextBtn, winReplayBtn, winShopBtn, winLevelsBtn);
        winCard.append(winTitle, hud.winHero, winStars, winGoals, winPlaques, winBody, winRow);

        const loseCard = el('div', 'rp-card rp-lose');
        loseCard.hidden = true;
        const loseTitle = el('h2');
        const loseBody = el('p');
        const loseRow = el('div', 'rp-row-actions');
        const loseRetryBtn = cardButton('rp-btn rp-btn-primary');
        const loseShopBtn = cardButton('rp-btn rp-btn-gold');
        const loseLevelsBtn = cardButton('rp-btn');
        loseRow.append(loseRetryBtn, loseShopBtn, loseLevelsBtn);
        loseCard.append(loseTitle, loseBody, loseRow);

        // Pause dialog (hud.js builds it: legend, the six buttons in fixed order, two volume sliders)
        const pause = hud.createPause({ onVolume: function (kind, v, commit) { profile[kind + 'Vol'] = v; applyVolumes(); if (commit) writeProfile(); } });
        const pauseDialog = pause.dialog;
        const { title: pauseTitle, closeBtn: pauseCloseX, controls: pauseControls } = pause;
        const { resumeBtn, restartBtn, soundBtn, musicBtn, gfxBtn, resetBtn } = pause;

        // Tower UI (tower-ui.js): the daily card on the tower tab, the badge page and the daily result card
        const towerUi = root.RunenpfadTowerUi.create({
            t: t, fill: fill, el: el, formatTime: hud.formatTime, profile: function () { return profile; },
            onRecorded: adoptSimProfile, onStartDaily: startDaily, onAgain: function () { startDaily(towerUi.todayYmd()); },
            onBack: function () { launchStage({ mode: 'campaign', levelId: Math.min(campaignCap(), Math.max(1, profile.unlockedLevel)) }); openLevels(root.RunenpfadWorldmapUi.VIEW_ENDLESS, true); }
        });

        // World Map / Level Select dialog (worldmap-ui.js): tabs, tiles, village entry and the story chronicle
        const wm = root.RunenpfadWorldmapUi.create({
            el: el, t: t, fill: fill, Levels: Levels, hud: hud, tower: towerUi,
            view: worldOf(Math.min(campaignCap(), Math.max(1, profile.unlockedLevel))),
            getProfile: function () { return profile; }, getSim: function () { return sim; },
            isLocked: function () { return stageLocked(); }, onStart: launchStage, onReplay: replayScene, play: cue
        });
        const levelsDialog = wm.dialog;
        const levelsCloseBtn = wm.closeBtn;

        // Workshop & Hero dialog (shop-ui.js)
        const shopUi = root.RunenpfadShopUi.create({
            el: el, t: t, fill: fill, Levels: Levels, Sim: Sim, setButton: hud.setButton, pips: hud.pips, cue: cue,
            profile: function () { return profile; }, setProfile: function (p) { profile = p; }, sim: function () { return sim; },
            audio: function () { return audio; }, lockReason: function () { return stageLocked() ? lockedText() : ''; },
            heroArmed: function () { return heroArmed; }, flushStory: flushStory, onOpen: function () { keepShopFocus(); }, onOpened: function () { syncAudioActive(); },
            onChanged: function () { writeProfile(); paintHud(); }, onChooseHero: chooseHero
        });
        const shopDialog = shopUi.dialog;
        const shopCloseBtn = shopUi.closeBtn;

        shell.append(stageWrap, hud.root, hud.bossCard, touch, loadingCard, errorCard, winCard, loseCard, towerUi.card, pauseDialog, levelsDialog, shopDialog);
        if (talk) shell.append(talk.root);
        if (games) shell.append(games.root);
        const echo = root.RunenpfadEchoUi?.create({
            shell, el, t, reduced, sim: () => sim, flush: flushStory,
            blocked: () => isPaused() || !!sim.encounter,
            sound: (type, count) => emitOutside([{ type, detail: { count } }]),
            onChange: function (open) {
                input.reset();
                if (open && games) games.endSong();
                if (music) music.setOverride(open ? 'seventh_echo' : null);
                if (audio) audio.setAmbienceDuck(open ? 0.22 : 1);
                syncAudioActive();
                if (!open && !disposed) paintHud();
            }
        });
        // Closing the map, the workshop or the pause dialog hands the focus back to what opened it.
        const keepLevelsFocus = hud.focusReturn(levelsDialog, shell);
        const keepShopFocus = hud.focusReturn(shopDialog, shell);
        const keepPauseFocus = hud.focusReturn(pauseDialog, shell);
        host.replaceChildren(shell);

        // Gamepad (gamepad.js): the pad feeds real key events into the shell; open dialogs get focus navigation instead.
        const PAD_KEYS = { Space: ' ', KeyJ: 'j', KeyK: 'k', KeyQ: 'q', KeyE: 'e', KeyP: 'p' };
        function padKey(type, code) { shell.dispatchEvent(new KeyboardEvent(type, { code: code, key: PAD_KEYS[code] || code, bubbles: true })); }
        const gamepad = root.RunenpfadGamepad ? root.RunenpfadGamepad.create({
            root: shell, press: function (c) { padKey('keydown', c); }, release: function (c) { padKey('keyup', c); }, reduced: reduced,
            activeDialog: function () { return [pauseDialog, levelsDialog, shopDialog].find(function (d) { return d.open; }) || (gamesOpen() ? games.root : null); },
            cardOpen: function () { return !!cardKind; }
        }) : null;

        function campaignCap() { return Levels.CAMPAIGN_LEVELS.length; }
        function worldOf(id) { return (Levels.CAMPAIGN_LEVELS.filter(function (x) { return x.id === id; })[0] || { worldIndex: 0 }).worldIndex; }
        function anyDialogOpen() {
            return pauseDialog.open || levelsDialog.open || shopDialog.open;
        }

        function cutOpen() { return !!(cut && cut.isOpen()); }
        function gamesOpen() { return !!(games && games.isOpen()); }

        function isPaused() {
            const winActive = !ctx.isActive || ctx.isActive();
            return disposed || userPaused || !winActive || document.hidden || !loadingCard.hidden || !errorCard.hidden || anyDialogOpen() || cutOpen() || gamesOpen() || echo?.active() || !sim || sim.state !== 'playing';
        }

        // The cutscene and the games window pause the game but keep audio and music active (override music, dice and board cues).
        function syncAudioActive() {
            const active = !isPaused() || ((cutOpen() || gamesOpen() || echo?.active()) && !disposed && !document.hidden && (!ctx.isActive || ctx.isActive()));
            if (audio) audio.setActive(active);
            if (music && typeof music.setActive === 'function') music.setActive(active);
        }

        function paintMusic() {
            const on = profile.music !== false;
            musicBtn.hidden = !music;
            musicBtn.textContent = on ? t('runenpfad.pause_music_on') : t('runenpfad.pause_music_off');
            musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
            shell.dataset.rpMusic = music && on ? '1' : '0';
        }

        function paintGfx() {
            const gpu = shell.dataset.rpGfx === 'gpu';
            gfxBtn.hidden = !postfx && profile.gfx !== 'canvas';
            gfxBtn.textContent = gpu ? t('runenpfad.pause_gfx_gpu') : t('runenpfad.pause_gfx_canvas');
            gfxBtn.setAttribute('aria-pressed', gpu ? 'true' : 'false');
        }

        // GPU post-processing is optional: every failure path ends in the plain canvas.
        function initPostfx(r, ticket) {
            const Postfx = root.RunenpfadPostfx;
            const toCanvas = function () { shell.dataset.rpGfx = 'canvas'; paintGfx(); };
            delete shell.dataset.rpGfxReason;
            if (!Postfx || typeof Postfx.create !== 'function' || profile.gfx === 'canvas') { toCanvas(); return; }
            let pending = null;
            try {
                pending = Postfx.create({
                    host: stageWrap,
                    source: canvas,
                    reducedMotion: reduced(),
                    onFallback: function (reason) {
                        shell.dataset.rpGfxReason = String(reason || 'fallback').slice(0, 80);
                        toCanvas();
                    }
                });
            } catch (err) { pending = null; }
            Promise.resolve(pending).then(function (p) {
                const live = !disposed && renderer === r && ticket === generation;
                if (p && live) {
                    postfx = p;
                    r.attachPostfx(p);
                    if (!shell.dataset.rpGfxReason) shell.dataset.rpGfx = 'gpu';
                } else {
                    if (p && typeof p.dispose === 'function') p.dispose();
                    if (live) shell.dataset.rpGfx = 'canvas';
                }
                if (!disposed) paintGfx();
            }).catch(function () { if (!disposed) toCanvas(); });
        }

        function disposeVisuals() {
            [renderer, postfx, music].forEach(function (m) {
                try { if (m && typeof m.dispose === 'function') m.dispose(); } catch (err) { /* ignore */ }
            });
            renderer = postfx = music = null;
        }

        // Mid-stage progress lives in the simulation's profile clone; adopt it without losing settings.
        function adoptSimProfile() {
            const keep = { sound: profile.sound, music: profile.music, gfx: profile.gfx, sfxVol: profile.sfxVol, musicVol: profile.musicVol };
            profile = Object.assign(Sim.exportProfile(sim.profile), keep);
            sim.storyDirty = false;
            writeProfile();
        }

        // Persist unadopted story changes (dialogue choices, purchases) before the profile is replaced or read.
        function flushStory() { if (sim && sim.storyDirty) adoptSimProfile(); }

        // Fleeing is impossible once a duel started or while inside a building: stage-switching controls lock until it ends.
        function stageLocked() {
            const Pl = root.RunenpfadPlaces;
            return !!(sim && ((sim.encounter && sim.encounter.kind === 'duel') || (Pl && Pl.locked(sim))));
        }
        function lockedKey() { return sim && sim.interior ? 'runenpfad.notice.inside_locked' : 'runenpfad.npc.duel.locked'; }
        function lockedText() {
            return t(lockedKey());
        }
        function lockHint() {
            if (!stageLocked()) return false;
            cue('ui_deny');
            sim.floatingTexts.push({ x: sim.player.x, y: sim.player.y - 64, text: lockedText(), color: '#fca5a5', timer: 1.1, key: lockedKey() });
            return true;
        }

        function paintSound() {
            const on = !!(audio && audio.isEnabled());
            const label = on ? t('runenpfad.pause_sound_on') : t('runenpfad.pause_sound_off');
            soundBtn.textContent = label;
            soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
            hudSoundBtn.textContent = label;
            hudSoundBtn.title = label;
            hudSoundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
            shell.dataset.rpSound = on ? '1' : '0';
        }

        function paintTouchControls() {
            hud.paintTouch(touchLeftGroup, touchRightGroup, { touchState: touchState, edgeState: edgeState, unlock: function () { if (audio) audio.unlock(); } });
        }

        function paintStaticCopy() {
            const setBtn = hud.setButton;
            loadingText.textContent = t('runenpfad.loading');
            errorText.textContent = t('runenpfad.error_assets');
            retryBtn.textContent = t('runenpfad.error_retry');
            hud.paintCopy();
            hud.heroBtn.__rpHero = null;
            pauseTitle.textContent = t('runenpfad.pause_title');
            setBtn(pauseCloseX, t('runenpfad.close'), 'Esc');
            hud.paintLegend(pauseControls, !!(sim && sim.interior));
            pause.paint(profile);
            resumeBtn.textContent = t('runenpfad.pause_resume');
            restartBtn.textContent = restartArm === 'pause' ? t('runenpfad.pause_restart_confirm') : t('runenpfad.pause_restart');
            resetBtn.textContent = resetArmed ? t('runenpfad.pause_reset_confirm') : t('runenpfad.pause_reset');
            wm.paintCopy();
            shopUi.paintCopy();
            winTitle.textContent = t('runenpfad.win_title');
            winNextBtn.__rpKey = null;
            paintNextLabel();
            setBtn(winReplayBtn, t('runenpfad.win_replay'), 'R');
            setBtn(winShopBtn, t('runenpfad.btn_shop'), 'B');
            setBtn(winLevelsBtn, t('runenpfad.btn_levels'), 'Esc');
            loseTitle.textContent = t('runenpfad.lose_title');
            loseBody.textContent = loseText();
            setBtn(loseRetryBtn, t('runenpfad.lose_retry'), 'Enter');
            setBtn(loseShopBtn, t('runenpfad.btn_shop'), 'B');
            setBtn(loseLevelsBtn, t('runenpfad.btn_levels'), 'Esc');
            paintSound();
            paintMusic();
            paintGfx();
            paintTouchControls();
        }

        function paintHud() {
            if (!sim) return;
            const p = sim.player;
            const locked = stageLocked();
            levelsBtn.disabled = heroBtn.disabled = locked;
            levelsBtn.title = heroBtn.title = locked ? lockedText() : '';
            const bossOn = hud.paint(sim, profile);
            if (audio) audio.setAmbienceDuck(bossOn ? 0.55 : 1);

            // Win / Lose cards
            if (sim.state === 'won') {
                winCard.hidden = towerUi.isOpen(); // the daily result card takes the place of the last floor's win card
                loseCard.hidden = true;
                if (cardKind !== 'won') hud.paintWinSummary(winStars, winGoals, winPlaques, sim, newUnlock);
                winBody.textContent = fill('runenpfad.win_body', {
                    time: Math.floor(sim.elapsed),
                    gems: sim.gemCount,
                    score: sim.stageScore
                });
                winNextBtn.hidden = (sim.mode === 'campaign' && sim.levelId >= campaignCap()) || (sim.daily && sim.endlessFloor >= towerUi.dailyFloors);
                paintNextLabel();
            } else if (sim.state === 'lost') {
                winCard.hidden = true;
                if (cardKind !== 'lost') loseCard.hidden = true; // revealLose shows it after a short beat
            } else {
                winCard.hidden = true;
                loseCard.hidden = true;
            }
            const kind = sim.state === 'won' || sim.state === 'lost' ? sim.state : null;
            if (kind !== 'lost') { root.clearTimeout(loseTimer); loseTimer = 0; }
            if (kind === 'lost' && cardKind !== 'lost') {
                if (!loseTimer && !sim.daily) { // a daily climb shows its result card instead
                    if (reduced()) revealLose(); else loseTimer = root.setTimeout(revealLose, 650);
                }
            } else if (kind !== cardKind) {
                cardKind = kind;
                cardShownAt = kind ? root.performance.now() : 0;
                if (kind) focusCardPrimary();
            }

            // Deterministic DOM state markers for verification & accessibility inspection
            shell.dataset.rpLevel = String(sim.levelId);
            shell.dataset.rpMode = sim.mode;
            shell.dataset.rpHero = sim.heroId;
            shell.dataset.rpState = sim.state;
            if (talk) talk.sync(sim, profile);
            const scene = sim.interior ? 'interior' : sim.stage.hub ? 'hub' : 'level';
            if (shell.dataset.rpScene !== scene) shell.dataset.rpScene = scene;
            shell.dataset.rpEncounter = sim.encounter ? sim.encounter.kind : '';
            shell.dataset.rpNpcNear = (sim.stage.npcs || []).some(function (n) { return n.near; }) ? '1' : '0';
            shell.dataset.rpDoorNear = (sim.stage.doors || []).some(function (d) { return d.near; }) ? '1' : '0';
            shell.dataset.rpX =String(Math.round(p.x));
            shell.dataset.rpY = String(Math.round(p.y));
            shell.dataset.rpHp = String(p.hp);
            shell.dataset.rpMaxHp = String(p.maxHp);
            shell.dataset.rpCoins = String(sim.profile.coins);
            shell.dataset.rpGems = String(sim.gemCount);
            shell.dataset.rpKey = sim.hasKey ? '1' : '0';
            shell.dataset.rpStars = String(Sim.totalStars(profile));
            shell.dataset.rpUnlocked = String(profile.unlockedLevel);
        }

        function loseText() {
            return sim && sim.mode === 'endless' && !sim.daily ? fill('runenpfad.lose_floor', { floor: sim.endlessFloor, best: Math.max(profile.endlessBestFloor | 0, sim.endlessFloor) }) : t('runenpfad.lose_body');
        }
        // The defeat card follows 650 ms after the fall (at once with reduced motion); cardShownAt is the moment it appears.
        function revealLose() {
            loseTimer = 0;
            if (!sim || sim.state !== 'lost' || cardKind === 'lost') return;
            loseBody.textContent = loseText();
            loseCard.hidden = false;
            cardKind = 'lost';
            cardShownAt = root.performance.now();
            focusCardPrimary();
        }
        // Endless stages carry on with "Next Floor"; every other stage says "Next Stage".
        function paintNextLabel() {
            const key = sim && sim.mode === 'endless' ? 'runenpfad.win_next_floor' : 'runenpfad.win_next';
            if (winNextBtn.__rpKey === key) return;
            winNextBtn.__rpKey = key;
            hud.setButton(winNextBtn, t(key), 'Enter');
        }
        function disarmRestart() {
            root.clearTimeout(restartTimer);
            if (!restartArm) return;
            restartArm = '';
            restartBtn.textContent = t('runenpfad.pause_restart');
            if (sim && sim.notice === 'runenpfad.notice.restart_again') { sim.notice = ''; paintHud(); }
        }
        // A run with progress asks for a second press within 3 s; true means "armed now, do not restart yet".
        function armRestart(kind) {
            if (!Hud.restartAtRisk(sim) || restartArm === kind) { disarmRestart(); return false; }
            disarmRestart();
            restartArm = kind;
            restartTimer = root.setTimeout(disarmRestart, 3000);
            return true;
        }
        // ---- daily climb: five floors with the day's modifiers, one result card at the end ----
        function startDaily(ymd) {
            cue('ui_select');
            if (levelsDialog.open) levelsDialog.close(); // the close handler re-syncs the audio
            dailyRun = null; // every start or Again is a fresh attempt: startStage opens a zeroed run
            startStage({ mode: 'endless', endlessFloor: 1, seed: ymd, daily: ymd });
        }
        function endDailyFloor(won) {
            if (!dailyRun || dailyRun.ymd !== sim.daily) dailyRun = { ymd: sim.daily, time: 0 };
            dailyRun.time += sim.elapsed;
            towerUi.endFloor(sim, won, dailyRun); // records the climb on the sim profile and opens the result card
        }

        function startStage(options) {
            options = options || {};
            if (echo) echo.close();
            flushStory();
            if (games) games.reset();
            userPaused = false;
            disarmHero();
            winCard.hidden = true;
            loseCard.hidden = true;
            cardKind = null;
            cardShownAt = 0;
            hud.cancelWin();
            root.clearTimeout(loseTimer);
            loseTimer = 0;
            disarmRestart();
            towerUi.hideResult();
            if (dailyRun && sim && sim.daily && sim.state === 'playing') dailyRun.time += sim.elapsed; // an abandoned floor still counts
            input.clearEdges();
            if (shell.contains(document.activeElement) && document.activeElement !== shell) shell.focus({ preventScroll: true });
            const keepLevel = options.levelId === undefined && sim && sim.mode === 'campaign' && sim.levelId === 0; // the village restarts as the village
            sim = Sim.createSimulation({
                mode: options.mode || (sim && sim.mode) || 'campaign',
                levelId: options.levelId === 0 || keepLevel ? 0 : options.levelId || (sim && sim.levelId) || Math.min(campaignCap(), Math.max(1, profile.unlockedLevel)),
                endlessFloor: options.endlessFloor || (sim && sim.endlessFloor) || 1,
                seed: options.seed,
                daily: options.daily | 0,
                hero: profile.hero,
                profile: profile
            });
            if (sim.daily) { if (!dailyRun || dailyRun.ymd !== sim.daily) dailyRun = { ymd: sim.daily, time: 0 }; } else dailyRun = null;
            if (audio && audio.isEnabled()) audio.setAmbience(amb());
            paintHud();
            syncAudioActive();
            hud.showHint();
        }

        // ---- story cutscenes: overlay above the paused game; seen scenes are saved at once ----
        function markSeen(ids) {
            const have = profile.seen || [];
            const merged = have.concat(ids.filter(function (id) { return have.indexOf(id) < 0; }));
            if (merged.length === have.length) return;
            flushStory();
            profile.seen = merged.sort().slice(0, 24);
            if (sim && sim.profile) sim.profile.seen = profile.seen.slice();
            writeProfile();
        }

        function playScenes(ids, done, replay) {
            if (!cut || !ids.length) { if (done) done(); return false; }
            cutIds = ids.slice();
            if (audio) audio.setAmbienceDuck(0); // no ambience bed under the story music
            cut.play(ids, function (list) {
                cutIds = null;
                if (sim) paintHud(); // re-applies the ambience duck the boss logic wants
                if (!replay) markSeen(list);
                syncAudioActive();
                if (!cardKind) shell.focus({ preventScroll: true });
                if (done) done();
            });
            syncAudioActive();
            return true;
        }

        function replayScene(id) {
            levelsDialog.close();
            playScenes([id], function () { openLevels(root.RunenpfadWorldmapUi.VIEW_CHRONICLE, true); }, true);
        }

        // A stage started from the UI (boot, world map, win card Next): campaign stages may open with a story scene.
        function launchStage(options) {
            startStage(options);
            const Cut = root.RunenpfadCutscenes;
            if (Cut && sim.mode === 'campaign' && sim.levelId > 0) playScenes(Cut.pending(profile, { type: 'stage_start', mode: sim.mode, levelId: sim.levelId }));
        }

        // sim.uiRequest comes from the DOM-free core (dialogue effects, the village arch); consumed after each step.
        function consumeUiRequest() {
            const req = sim.uiRequest;
            sim.uiRequest = null;
            if (req === 'workshop') openShop();
            else if (req === 'chronicle') openLevels(root.RunenpfadWorldmapUi.VIEW_CHRONICLE, true);
            else if (req === 'worldmap') openLevels();
            else if (/^scene:[a-z_]+$/.test(req)) playScenes([req.slice(6)]);
            else if (games) games.request(req, { sim: sim, music: music });
        }

        function primaryCardButton() {
            if (cardKind === 'won') return winNextBtn.hidden ? winReplayBtn : winNextBtn;
            return cardKind === 'lost' ? loseRetryBtn : null;
        }

        function focusCardPrimary() {
            const b = primaryCardButton();
            if (b) b.focus({ preventScroll: true });
        }

        // `view` (optional) picks the tab; `force` opens the map even inside a building (the hall's chronicle, read-only there).
        function openLevels(view, force) {
            if (force !== true && lockHint()) return;
            flushStory();
            disarmHero();
            if (typeof view === 'number') wm.setView(view); // (click handlers pass an event as the first argument)
            wm.render();
            keepLevelsFocus();
            levelsDialog.showModal();
            syncAudioActive();
            wm.focusFirst();
        }

        function openShop() {
            shopUi.open();
        }

        function openPause() {
            flushStory();
            userPaused = true;
            resetArmed = false;
            disarmHero();
            restartBtn.disabled = resetBtn.disabled = stageLocked();
            restartBtn.title = resetBtn.title = stageLocked() ? lockedText() : '';
            paintStaticCopy();
            keepPauseFocus();
            pauseDialog.showModal();
            cue('ui_pause');
            syncAudioActive();
            resumeBtn.focus({ preventScroll: true });
        }

        function tick(nowMs) {
            if (disposed) return;
            rafId = root.requestAnimationFrame(tick);
            const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 60;
            lastFrameMs = nowMs;
            if (gamepad) gamepad.poll(); // also while paused: the pad walks dialogs and round cards
            if (sim && !isPaused()) {
                const before = sim.profile;
                const prevCoins = before.coins;
                const prevUnlocked = before.unlockedLevel;
                const prevStars = Sim.totalStars(before);
                const prevState = sim.state;
                const slow = sim.fx && sim.fx.slowmo > 0;
                const simDt = dt * (slow ? 0.35 : 1);
                const willStep = sim.accum + Math.min(0.1, Math.max(0, simDt)) >= Sim.STEP;
                const events = Sim.stepSimulation(sim, simDt, input.read(willStep, sim));
                if (slow) sim.fx.slowmo = Math.max(0, sim.fx.slowmo - dt);
                const camera = renderer ? renderer.getCamera() : null;
                if (renderer) renderer.handleEvents(events, sim);
                if (audio) audio.handleEvents(events, amb(), camera);
                hud.onEvents(events);
                if (gamepad) gamepad.onEvents(events);
                const Music = root.RunenpfadMusic;
                if (music && Music && typeof music.update === 'function') music.update(Music.intensityFor(sim), sim);
                const after = sim.profile;
                if (after.coins !== prevCoins || after.unlockedLevel !== prevUnlocked || Sim.totalStars(after) !== prevStars || sim.state !== prevState || sim.storyDirty) {
                    adoptSimProfile();
                }
                newUnlock = sim.state === 'won' && prevState !== 'won' && sim.profile.unlockedLevel !== prevUnlocked;
                if (sim.daily && sim.state !== prevState && (sim.state === 'won' || sim.state === 'lost')) endDailyFloor(sim.state === 'won');
                paintHud();
                if (sim.state === 'won' && prevState !== 'won' && sim.mode === 'campaign' && sim.levelId > 0 && root.RunenpfadCutscenes) {
                    playScenes(root.RunenpfadCutscenes.pending(profile, { type: 'won', mode: sim.mode, levelId: sim.levelId, epilogueKey: sim.epilogue && sim.epilogue.key }));
                }
                if (sim.uiRequest) consumeUiRequest();
            } else if (sim && (document.hidden || (ctx.isActive && !ctx.isActive()))) {
                input.reset();
            }
            if (renderer && sim) {
                if (!echo?.active()) renderer.render(sim, nowMs);
                if (echo) echo.update(sim, renderer.getCamera(), nowMs);
            }
        }

        // Controls wiring
        // Round cards (win / lose) map their keys in hud.js; the shell keeps the card state.
        function onKeyDown(ev) {
            if (disposed) return;
            if (ctx.isActive && !ctx.isActive()) return;
            if (audio) audio.unlock();
            if (echo?.handleKey(ev)) return;
            if (towerUi.handleKey(ev)) return;
            if (hud.cardKeys(ev, {
                kind: cardKind,
                dialogOpen: anyDialogOpen,
                now: function () { return root.performance.now(); },
                shownAt: cardShownAt,
                primary: primaryCardButton,
                winReplay: winReplayBtn, loseRetry: loseRetryBtn,
                winShop: winShopBtn, loseShop: loseShopBtn,
                levels: levelsBtn
            })) return;
            if (talk && talk.handleKey(ev, sim)) return;
            if (games && games.handleKey(ev)) return;
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(ev.code)) {
                if (!anyDialogOpen()) ev.preventDefault();
            }
            input.keyDown(ev);
            if (!ev.repeat) {
                if (ev.code === 'KeyP' || ev.code === 'Escape') {
                    if (anyDialogOpen()) {
                        if (pauseDialog.open) pauseDialog.close();
                        if (levelsDialog.open) levelsDialog.close();
                        if (shopDialog.open) shopDialog.close();
                        userPaused = false;
                        syncAudioActive();
                    } else if (!loadingCard.hidden || !errorCard.hidden) {
                        return;
                    } else {
                        openPause();
                    }
                }
                if (ev.code === 'KeyR' && !anyDialogOpen() && sim && !sim.encounter && !lockHint()) {
                    if (armRestart('key')) {
                        sim.notice = 'runenpfad.notice.restart_again';
                        paintHud();
                    } else startStage(Hud.runOptions(sim));
                }
            }
        }

        function onKeyUp(ev) {
            // no synthetic click on the focused card, dialogue or games button (their keys are handled above)
            if ((cardKind || gamesOpen() || shell.dataset.rpEncounter === 'dialogue') && ev.code === 'Space') ev.preventDefault();
            input.keyUp(ev);
        }

        function disarmHero() {
            root.clearTimeout(heroArmTimer);
            if (!heroArmed) return;
            heroArmed = '';
            heroBtn.__rpHero = null; // the HUD repaints the hero label on its next pass
            heroBtn.title = '';
            heroBtn.classList.remove('is-armed');
        }

        // Switching heroes restarts the stage, so a run that already has progress asks for a second click first.
        function chooseHero(heroId) {
            if (heroId === profile.hero || lockHint()) return;
            const atRisk = sim && sim.state === 'playing' && (sim.stageScore > 0 || sim.elapsed > 20);
            if (atRisk && heroArmed !== heroId) {
                disarmHero();
                heroArmed = heroId;
                hud.setButton(heroBtn, t('runenpfad.hero_switch_confirm'));
                heroBtn.title = t('runenpfad.hero_switch_confirm');
                heroBtn.classList.add('is-armed');
                heroArmTimer = root.setTimeout(function () {
                    disarmHero();
                    if (shopDialog.open) shopUi.render();
                }, 4000);
                return;
            }
            profile.hero = heroId;
            writeProfile();
            // A finished stage keeps its win card: the new hero simply enters the next stage (or the replay).
            if (sim && sim.state !== 'won') {
                startStage(Hud.runOptions(sim));
            } else {
                disarmHero();
                heroBtn.__rpHero = null;
                paintHud();
            }
        }

        heroBtn.addEventListener('click', function () {
            chooseHero(Hud.nextHero(Levels.HERO_DEFS, profile.hero));
        });
        healBtn.addEventListener('click', function () {
            edgeState.healPressed = true;
        });
        levelsBtn.addEventListener('click', openLevels);
        levelsCloseBtn.addEventListener('click', function () { levelsDialog.close(); syncAudioActive(); });
        shopBtn.addEventListener('click', openShop);
        shopCloseBtn.addEventListener('click', function () { shopDialog.close(); syncAudioActive(); });
        pauseBtn.addEventListener('click', openPause);
        function closePause() {
            disarmRestart();
            if (pauseDialog.open) pauseDialog.close();
            userPaused = false;
            syncAudioActive();
        }
        pauseCloseX.addEventListener('click', closePause);
        resumeBtn.addEventListener('click', closePause);
        restartBtn.addEventListener('click', function () {
            if (lockHint()) return;
            if (armRestart('pause')) { restartBtn.textContent = t('runenpfad.pause_restart_confirm'); return; }
            closePause();
            startStage(Hud.runOptions(sim));
        });
        function toggleSound() {
            if (!audio) return;
            audio.setEnabled(!audio.isEnabled());
            profile.sound = audio.isEnabled();
            writeProfile();
            if (audio.isEnabled() && sim) audio.setAmbience(amb());
            paintSound();
            syncAudioActive();
        }
        musicBtn.addEventListener('click', function () {
            if (!music) return;
            profile.music = profile.music === false;
            if (typeof music.setEnabled === 'function') music.setEnabled(profile.music);
            writeProfile();
            paintMusic();
        });
        gfxBtn.addEventListener('click', function () {
            profile.gfx = profile.gfx === 'canvas' ? 'auto' : 'canvas';
            writeProfile();
            const on = profile.gfx !== 'canvas';
            if (postfx && typeof postfx.setEnabled === 'function') postfx.setEnabled(on);
            if (on && !postfx && renderer) initPostfx(renderer, generation);
            else shell.dataset.rpGfx = on && postfx && !shell.dataset.rpGfxReason ? 'gpu' : 'canvas';
            paintGfx();
        });
        soundBtn.addEventListener('click', toggleSound);
        hudSoundBtn.addEventListener('click', toggleSound);
        resetBtn.addEventListener('click', function () {
            if (lockHint()) return;
            if (!resetArmed) {
                resetArmed = true;
                resetBtn.textContent = t('runenpfad.pause_reset_confirm');
                return;
            }
            resetArmed = false;
            profile = Sim.createDefaultProfile();
            writeProfile();
            applyVolumes();
            wm.setView(0);
            closePause();
            launchStage({ mode: 'campaign', levelId: 1 });
        });
        [winNextBtn, winReplayBtn, winShopBtn, winLevelsBtn, loseRetryBtn, loseShopBtn, loseLevelsBtn].forEach(function (b) {
            b.addEventListener('click', function () { cue('ui_select'); });
        });
        winNextBtn.addEventListener('click', function () {
            if (!sim) return;
            if (sim.mode === 'endless') launchStage({ mode: 'endless', endlessFloor: sim.endlessFloor + 1, seed: sim.seed, daily: sim.daily | 0 });
            else launchStage({ mode: 'campaign', levelId: Math.min(campaignCap(), sim.levelId + 1) });
        });
        winReplayBtn.addEventListener('click', function () { startStage(Hud.runOptions(sim)); });
        winShopBtn.addEventListener('click', openShop);
        loseShopBtn.addEventListener('click', openShop);
        winLevelsBtn.addEventListener('click', openLevels);
        loseLevelsBtn.addEventListener('click', openLevels);
        loseRetryBtn.addEventListener('click', function () { startStage(Hud.runOptions(sim)); });
        retryBtn.addEventListener('click', function () { runBoot(); });

        [pauseDialog, levelsDialog, shopDialog].forEach(function (dlg) {
            dlg.addEventListener('close', function () {
                if (dlg === pauseDialog) userPaused = false;
                cue(dlg === pauseDialog ? 'ui_resume' : 'ui_back');
                syncAudioActive();
                if (cardKind) focusCardPrimary();
                else shell.focus({ preventScroll: true });
            }, { signal: controller.signal });
        });

        root.addEventListener('keydown', onKeyDown, { signal: controller.signal });
        root.addEventListener('keyup', onKeyUp, { signal: controller.signal });
        shell.addEventListener('pointerdown', function (ev) {
            if (audio) audio.unlock();
            if (ev.pointerType === 'touch') shell.dataset.rpTouch = '1';
            else if (ev.pointerType === 'mouse' && !(coarse && coarse.matches)) shell.dataset.rpTouch = '0';
        }, { signal: controller.signal });
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) input.reset();
            syncAudioActive();
        }, { signal: controller.signal });
        root.addEventListener('blur', input.reset, { signal: controller.signal });

        const ro = typeof ResizeObserver === 'function'
            ? new ResizeObserver(function () {
                shell.classList.toggle('rp-narrow', shell.clientWidth < 820);
            })
            : null;
        if (ro) ro.observe(shell);

        async function fetchDictionary() {
            async function loadLang(code) {
                const resp = await fetch('/lang/runenpfad/' + code + '.json?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev'), {
                    signal: controller.signal, credentials: 'same-origin'
                });
                if (!resp.ok) throw new Error('locale ' + code);
                const text = await resp.text();
                if (text.length > 256 * 1024) throw new Error('locale size');
                return JSON.parse(text);
            }
            try {
                return await loadLang(locale);
            } catch (err) {
                if (locale !== 'en') return loadLang('en');
                throw err;
            }
        }

        async function fetchManifest(id, file) {
            const resp = await fetch(PACKS + id + '/' + file, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
            if (!resp.ok) throw new Error('asset manifest ' + id);
            return resp.json();
        }

        async function runBoot() {
            const ticket = ++generation;
            loadingCard.hidden = false;
            errorCard.hidden = true;
            winCard.hidden = true;
            loseCard.hidden = true;
            loadingText.textContent = '…';
            // The painted art atlas loads in parallel; it never blocks or fails the boot (null keeps the pack sprites).
            const Art = root.RunenpfadArt;
            const artPromise = Art && typeof Art.load === 'function' ? Art.load(controller.signal).catch(function () { return null; }) : Promise.resolve(null);
            try {
                const loaded = await Promise.all([
                    fetchDictionary(),
                    fetchManifest('aurago-sounds', 'manifest.json')
                ].concat(Levels.REQUIRED_PACK_IDS.map(function (id) { return fetchManifest(id, 'sheet.json'); })));
                if (disposed || ticket !== generation) return;
                texts = loaded[0];
                const soundManifest = loaded[1];
                const manifestsById = {};
                Levels.REQUIRED_PACK_IDS.forEach(function (id, idx) {
                    manifestsById[id] = loaded[idx + 2];
                });
                const indexed = Levels.validateSpriteManifests(manifestsById);
                sheets = await View.loadSpriteSheets(indexed, controller.signal);
                if (disposed || ticket !== generation) return;
                hud.setSheets(sheets);
                if (audio) audio.dispose();
                audio = Audio.createAudioController({
                    manifest: soundManifest,
                    signal: controller.signal,
                    enabled: profile.sound !== false
                });
                applyVolumes();
                disposeVisuals();
                renderer = View.createRenderer(canvas, sheets, { t: t, font: root.getComputedStyle(shell).getPropertyValue('--rp-title-font').trim() });
                const bootRenderer = renderer;
                artPromise.then(function (atlas) {
                    if (!disposed && ticket === generation && renderer === bootRenderer && atlas && typeof bootRenderer.setArt === 'function') { bootRenderer.setArt(atlas); if (typeof hud.setArt === 'function') hud.setArt(atlas); }
                });
                const Music = root.RunenpfadMusic;
                try {
                    music = Music && Music.createMusicController(typeof audio.musicPort === 'function' ? audio.musicPort() : null);
                    if (music && typeof music.setEnabled === 'function') music.setEnabled(profile.music !== false);
                } catch (err) { music = null; }
                if (cut) cut.dispose();
                cut = root.RunenpfadCutsceneUi ? root.RunenpfadCutsceneUi.create({ host: shell, t: t, audio: audio, music: music, profile: function () { return profile; } }) : null;
                initPostfx(renderer, ticket);
                paintStaticCopy();
                loadingCard.hidden = true;
                shell.classList.toggle('rp-narrow', shell.clientWidth < 820);
                launchStage({ mode: 'campaign', levelId: Math.min(campaignCap(), Math.max(1, profile.unlockedLevel)) });
                if (!rafId) rafId = root.requestAnimationFrame(tick);
                shell.focus({ preventScroll: true });
            } catch (err) {
                if (disposed || ticket !== generation || (err && err.name === 'AbortError')) return;
                loadingCard.hidden = true;
                errorCard.hidden = false;
                errorText.textContent = t('runenpfad.error_assets');
                retryBtn.textContent = t('runenpfad.error_retry');
                shell.dataset.rpBootError = err && err.message ? String(err.message).slice(0, 300) : 'boot';
            }
        }

        // Expose deterministic state & stage inspection for tests
        shell.__runenpfad = {
            getSim: function () { return sim; },
            getProfile: function () { return profile; },
            startStage: startStage, // always immediate: no cutscenes (tests and tools rely on it)
            startHub: function () { startStage({ mode: 'campaign', levelId: 0 }); },
            // Enters through the stage door of that place (the arch opens the world map instead); true when inside afterwards.
            enterPlace: function (placeId) {
                const Pl = root.RunenpfadPlaces;
                const door = sim && Pl ? Pl.doorsOf(sim.stage).filter(function (d) { return d.placeId === placeId; })[0] : null;
                if (!door || sim.interior) return false;
                Object.assign(sim.player, { x: door.x, y: door.y, vx: 0, vy: 0, onGround: true });
                door.cool = 0;
                Pl.tryEnter(sim, { talkPressed: 'e' });
                paintHud();
                return !!sim.interior;
            },
            leavePlace: function () {
                if (!sim || !sim.interior) return false;
                root.RunenpfadPlaces.leave(sim, 'exit');
                paintHud();
                return true;
            },
            playCutscene: function (id) { return playScenes([id], null, true); },
            getCutscene: function () { return cutOpen() ? { ids: (cutIds || []).slice(), open: true } : null; },
            setPlayerPosition: function (x, y) {
                if (!sim) return;
                sim.player.x = x;
                sim.player.y = y;
                sim.player.vx = 0;
                sim.player.vy = 0;
            }
        };

        sessions.set(windowId, {
            cleanup: function () {
                flushStory();
                disposed = true;
                controller.abort();
                if (rafId) {
                    root.cancelAnimationFrame(rafId);
                    rafId = 0;
                }
                if (ro) ro.disconnect();
                if (cut) cut.dispose();
                if (gamepad) gamepad.dispose();
                root.clearTimeout(heroArmTimer);
                root.clearTimeout(restartTimer);
                root.clearTimeout(loseTimer);
                shopUi.dispose();
                hud.dispose();
                if (talk) talk.dispose();
                if (games) games.dispose();
                if (echo) echo.close();
                disposeVisuals();
                if (audio) {
                    audio.dispose();
                    audio = null;
                }
                [pauseDialog, levelsDialog, shopDialog].forEach(function (d) {
                    if (d.open) d.close();
                });
            }
        });

        runBoot();
    }

    root.RunenpfadApp = {
        render: render,
        dispose: dispose
    };
})(typeof window !== 'undefined' ? window : globalThis);

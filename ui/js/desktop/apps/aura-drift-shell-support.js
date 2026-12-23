/* Aura Drift - the parts of the app shell that need no race state: the stale-loader guard, the
 * 2D fallback pass, the menu labels and the daily seed. Split out of aura-drift.js, which has to
 * stay inside the line budget of the first-party modules.
 */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    /* Every factory the shell needs. A stale service-worker cache can serve an
       older module-loader.js that predates one of these files; fail visibly
       instead of leaving an empty dark window. The three.js vendor bundle,
       render3d, assets, banter, audio-bank, engine, music and the old WebGL2
       post pass are optional: the game falls back to Canvas 2D without them. */
    const REQUIRED = [
        ['aura-drift-core.js', 'loadSettings'],
        ['aura-drift-core.js', 'createScheduler'],
        ['aura-drift-core.js', 'createQualityGovernor'],
        ['aura-drift-core.js', 'digitalSteer'],
        ['aura-drift-core.js', 'steerCurve'],
        ['aura-drift-physics.js', 'createVehicle'],
        ['aura-drift-track.js', 'buildTrack'],
        ['aura-drift-track.js', 'drivingSurface'],
        ['aura-drift-tricks.js', 'updateVehicleTricks'],
        ['aura-drift-features.js', 'createFeatures'],
        ['aura-drift-weapons.js', 'fireWeapon'],
        ['aura-drift-projectiles.js', 'updateProjectiles'],
        ['aura-drift-modes.js', 'updateMode'],
        ['aura-drift-ai.js', 'aiInput'],
        ['aura-drift-race.js', 'createRace'],
        ['aura-drift-camera.js', 'createChaseCamera'],
        ['aura-drift-scenery.js', 'roadsideScenes'],
        ['aura-drift-render.js', 'createRenderer'],
        ['aura-drift-envmap.js', 'buildEnvMap'],
        ['aura-drift-wet.js', 'wetReady'],
        ['aura-drift-heroes.js', 'heroesReady'],
        ['aura-drift-ambient.js', 'ambientReady'],
        ['aura-drift-paint.js', 'paintReady'],
        ['aura-drift-flames.js', 'flamesReady'],
        ['aura-drift-fx-weapons.js', 'weaponFxReady'],
        ['aura-drift-pickups.js', 'createPickups'],
        ['aura-drift-celebrate.js', 'celebrateReady'],
        ['aura-drift-garage.js', 'createGarage'],
        ['aura-drift-pictures.js', 'driverPicture'],
        ['aura-drift-hud.js', 'createHud'],
        ['aura-drift-space.js', 'spaceReady'],
        ['aura-drift-audio.js', 'createAudio'],
        ['aura-drift-ui.js', 'createUI']
    ];

    AD.shellMissingModules = function () {
        const core = window.AuraDriftCore;
        const missing = [];
        for (const [file, fn] of REQUIRED) {
            /* A module without a factory yet announces itself with a boolean flag. */
            const have = core ? typeof core[fn] : 'undefined';
            if (have !== 'function' && have !== 'boolean' && missing.indexOf(file) < 0) missing.push(file);
        }
        return missing;
    };

    /* Canvas 2D remains fully playable when the optional WebGL2 pass is missing. */
    AD.shellNoopPost = function () {
        return {
            available: false,
            enabled: false,
            setQuality() {}, setBiome() {}, resize() {}, impulse() {}, setHoles() {},
            render() { return false; },
            stats() { return { available: false, enabled: false, degraded: true, quality: 'none', biome: 'none' }; },
            dispose() {}
        };
    };

    AD.shellLabels = function (t) {
        const keys = {
            title: 'aura_drift.title', subtitle: 'aura_drift.subtitle',
            quickRace: 'aura_drift.quick_race', timeTrial: 'aura_drift.time_trial',
            cup: 'aura_drift.cup', daily: 'aura_drift.daily',
            track: 'aura_drift.track', laps: 'aura_drift.laps',
            quality: 'aura_drift.quality', auto: 'aura_drift.auto',
            low: 'aura_drift.low', medium: 'aura_drift.medium',
            high: 'aura_drift.high', ultra: 'aura_drift.ultra',
            sound: 'aura_drift.sound', music: 'aura_drift.music', muted: 'aura_drift.muted',
            weaponsOff: 'aura_drift.weapons_off', reducedMotion: 'aura_drift.reduced_motion',
            showGhost: 'aura_drift.show_ghost', voice: 'aura_drift.voice',
            controlsHint: 'aura_drift.controls_hint',
            bestLap: 'aura_drift.best_lap', record: 'aura_drift.record',
            start: 'aura_drift.start', pause: 'aura_drift.pause',
            resume: 'aura_drift.resume', restart: 'aura_drift.restart',
            menu: 'aura_drift.menu', results: 'aura_drift.results',
            finish: 'aura_drift.finish', position: 'aura_drift.position',
            newRecord: 'aura_drift.new_record', newRecordScore: 'aura_drift.new_record_score', nextTrack: 'aura_drift.next_track',
            ready: 'aura_drift.ready', lap: 'aura_drift.lap',
            weapon: 'aura_drift.weapon', loading: 'aura_drift.loading',
            catchup: 'aura_drift.catchup', nitro: 'aura_drift.nitro',
            style: 'aura_drift.style', combo: 'aura_drift.combo',
            sector: 'aura_drift.sector', bestCombo: 'aura_drift.best_combo',
            conditions: 'aura_drift.conditions'
        };
        const result = {};
        for (const [name, key] of Object.entries(keys)) result[name] = t(key);
        return result;
    };

    AD.shellDailySeed = function () {
        return Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
    };
})();

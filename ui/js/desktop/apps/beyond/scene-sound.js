/* Local recorded ambience and foley for Beyond scenes. */
(function (root) {
    'use strict';

    const BY = root.Beyond = root.Beyond || {};
    const AMBIENCE_DUCK = 0.32;
    const MAX_EFFECT_VOICES = 12;

    // Every URL is a fixed, same-origin asset. Keep this list aligned with
    // ui/js/desktop/apps/beyond/scene-sound.md and its source manifests.
    const ASSETS = Object.freeze({
        restaurant: '/img/beyond/sound/restaurant.ogg',
        idle: '/img/beyond/sound/idle.ogg',
        city: '/3d/system-world/audio/city.ogg',
        birds: '/3d/system-world/audio/birds.ogg',
        rainBed: '/3d/voxel-territory/foley/rain.ogg',
        rainCue: '/3d/system-world/audio/rain.ogg',
        wind: '/3d/voxel-territory/foley/wind.ogg',
        woodStep1: '/3d/voxel-territory/foley/wood1.ogg',
        woodStep2: '/3d/voxel-territory/foley/wood2.ogg',
        stoneStep1: '/3d/voxel-territory/foley/stone1.ogg',
        stoneStep2: '/3d/voxel-territory/foley/stone2.ogg',
        sandStep1: '/3d/voxel-territory/foley/sand1.ogg',
        sandStep2: '/3d/voxel-territory/foley/sand2.ogg',
        metal: '/3d/voxel-territory/foley/metal.ogg',
        splash: '/3d/voxel-territory/foley/splash.ogg',
        impactLight1: '/3d/aura-drift/audio/sfx/impact-light-1.ogg',
        impactLight2: '/3d/aura-drift/audio/sfx/impact-light-2.ogg',
        impactLight3: '/3d/aura-drift/audio/sfx/impact-light-3.ogg',
        impactHeavy1: '/3d/aura-drift/audio/sfx/impact-heavy-1.ogg',
        impactHeavy2: '/3d/aura-drift/audio/sfx/impact-heavy-2.ogg',
        impactHeavy3: '/3d/aura-drift/audio/sfx/impact-heavy-3.ogg',
        rustle: '/3d/aura-drift/audio/sfx/prop-hay-1.ogg',
        applause: '/3d/aura-drift/audio/sfx/crowd-cheer-1.ogg',
        whoosh: '/img/storymaker/sfx/whoosh_1.wav',
        bell1: '/img/storymaker/sfx/ding_1.wav',
        bell2: '/img/storymaker/sfx/ding_2.wav',
        bell3: '/img/storymaker/sfx/ding_3.wav',
        bird: '/img/beyond/sound/bird-chirp.ogg'
    });

    const SCENES = Object.freeze({
        stuhkreis: [
            { asset: 'city', gain: 0.14 },
            { asset: 'restaurant', gain: 0.09 }
        ],
        restaurant: [
            { asset: 'restaurant', gain: 0.29 }
        ],
        kindergarten: [
            { asset: 'birds', gain: 0.34 },
            { asset: 'wind', gain: 0.2 }
        ],
        apartment: [
            { asset: 'city', gain: 0.16 },
            { asset: 'rainBed', gain: 0.24 }
        ],
        driving: [
            { asset: 'idle', gain: 0.28 }
        ],
        wedding: [
            { asset: 'restaurant', gain: 0.16 },
            { asset: 'birds', gain: 0.13 }
        ],
        village: [
            { asset: 'birds', gain: 0.4 },
            { asset: 'wind', gain: 0.28 }
        ]
    });

    const FOOTSTEPS = Object.freeze({
        wood: ['woodStep1', 'woodStep2'],
        stone: ['stoneStep1', 'stoneStep2'],
        sand: ['sandStep1', 'sandStep2']
    });

    const CUE_POOLS = Object.freeze({
        knock: ['impactLight1', 'impactLight2', 'impactLight3'],
        door: ['impactLight2', 'impactLight3', 'impactLight1'],
        stumble: ['impactHeavy1', 'impactHeavy2', 'impactHeavy3'],
        bell: ['bell1', 'bell2', 'bell3'],
        success: ['bell2', 'bell3', 'bell1'],
        failure: ['impactHeavy2', 'impactHeavy3', 'impactHeavy1']
    });

    function clampGain(value, fallback) {
        return typeof value === 'number' && Number.isFinite(value)
            ? Math.min(1, Math.max(0, value))
            : fallback;
    }

    function create() {
        let enabled = true;
        let disposed = false;
        let currentScene = null;
        let ambienceGain = 0.28;
        let effectsGain = 0.55;
        let ducked = false;
        let bedAudios = new Map();
        let effectVoices = new Set();
        const rotation = new Map();

        function urlFor(asset) {
            const path = ASSETS[asset];
            if (!path || !root.location || !root.location.origin) return null;
            try {
                const url = new URL(path, root.location.origin);
                if (url.origin !== root.location.origin || url.pathname !== path || url.search || url.hash) return null;
                return url.href;
            } catch (_) {
                return null;
            }
        }

        function newAudio(asset, loop) {
            const url = urlFor(asset);
            if (!url || typeof root.Audio !== 'function') return null;
            try {
                const audio = new root.Audio();
                audio.preload = 'auto';
                audio.loop = !!loop;
                audio.volume = 0;
                audio.src = url;
                return audio;
            } catch (_) {
                return null;
            }
        }

        function release(audio) {
            if (!audio) return;
            try { audio.pause(); } catch (_) { }
            try { audio.currentTime = 0; } catch (_) { }
            try {
                audio.removeAttribute('src');
                audio.load();
            } catch (_) { }
        }

        function bedVolume(gain) {
            return clampGain(ambienceGain * gain * (ducked ? AMBIENCE_DUCK : 1), 0);
        }

        function updateBedVolumes() {
            bedAudios.forEach(function (entry) {
                entry.audio.volume = bedVolume(entry.gain);
            });
        }

        function stopBeds() {
            bedAudios.forEach(function (entry) { release(entry.audio); });
            bedAudios.clear();
        }

        function stopEffects() {
            effectVoices.forEach(function (voice) { release(voice.audio); });
            effectVoices.clear();
        }

        function playBed(spec) {
            const audio = newAudio(spec.asset, true);
            if (!audio) return false;
            const entry = { audio: audio, gain: spec.gain };
            bedAudios.set(spec.asset, entry);
            audio.volume = bedVolume(spec.gain);
            try {
                const result = audio.play();
                if (result && typeof result.catch === 'function') {
                    result.catch(function () {
                        if (bedAudios.get(spec.asset) === entry) {
                            bedAudios.delete(spec.asset);
                            release(audio);
                        }
                    });
                }
                return true;
            } catch (_) {
                if (bedAudios.get(spec.asset) === entry) {
                    bedAudios.delete(spec.asset);
                    release(audio);
                }
                return false;
            }
        }

        function startBeds() {
            stopBeds();
            if (disposed || !enabled || !currentScene) return;
            (SCENES[currentScene] || []).forEach(playBed);
        }

        function releaseVoice(voice) {
            if (!effectVoices.has(voice)) return;
            effectVoices.delete(voice);
            release(voice.audio);
        }

        function playEffect(asset, gain) {
            if (disposed || !enabled) return false;
            const audio = newAudio(asset, false);
            if (!audio) return false;
            const voiceGain = clampGain(gain, 1);
            const voice = { audio: audio, gain: voiceGain };
            effectVoices.add(voice);
            audio.volume = clampGain(effectsGain * voiceGain, 0);
            audio.addEventListener('ended', function () { releaseVoice(voice); }, { once: true });
            audio.addEventListener('error', function () { releaseVoice(voice); }, { once: true });
            while (effectVoices.size > MAX_EFFECT_VOICES) {
                releaseVoice(effectVoices.values().next().value);
            }
            try {
                const result = audio.play();
                if (result && typeof result.catch === 'function') {
                    result.catch(function () { releaseVoice(voice); });
                }
                return true;
            } catch (_) {
                releaseVoice(voice);
                return false;
            }
        }

        function pick(pool) {
            const index = rotation.get(pool) || 0;
            rotation.set(pool, index + 1);
            return pool[index % pool.length];
        }

        function stepAsset() {
            const material = currentScene === 'village' || currentScene === 'wedding'
                ? 'sand'
                : currentScene === 'kindergarten' || currentScene === 'driving'
                    ? 'stone'
                    : 'wood';
            return pick(FOOTSTEPS[material]);
        }

        function cue(id) {
            if (disposed || !enabled || !currentScene || typeof id !== 'string') return false;
            if (id === 'step') return playEffect(stepAsset());
            if (id === 'rustle') return playEffect('rustle');
            if (id === 'knock' || id === 'door' || id === 'stumble' ||
                id === 'bell' || id === 'success' || id === 'failure') {
                return playEffect(pick(CUE_POOLS[id]));
            }
            if (id === 'clink') return playEffect('metal');
            if (id === 'reveal') return playEffect('whoosh');
            if (id === 'applause') return playEffect('applause');
            if (id === 'rain') return playEffect('rainCue');
            if (id === 'splash') return playEffect('splash');
            if (id === 'bird') return playEffect('bird');
            if (id === 'magic') {
                const whoosh = playEffect('whoosh', 0.72);
                const bell = playEffect(pick(CUE_POOLS.bell), 0.58);
                return whoosh || bell;
            }
            return false;
        }

        function start(scene) {
            if (disposed) return false;
            if (typeof scene !== 'string' || !Object.prototype.hasOwnProperty.call(SCENES, scene)) {
                currentScene = null;
                stopBeds();
                stopEffects();
                return false;
            }
            currentScene = scene;
            stopEffects();
            startBeds();
            return true;
        }

        function setEnabled(value) {
            if (disposed) return false;
            enabled = !!value;
            if (enabled) {
                startBeds();
            } else {
                stopBeds();
                stopEffects();
            }
            return enabled;
        }

        function finish() {
            if (disposed || !currentScene) return;
            stopBeds();
            cue('applause');
            currentScene = null;
        }

        function setLevels(ambience, effects) {
            if (disposed) return { ambience: ambienceGain, effects: effectsGain };
            ambienceGain = clampGain(ambience, ambienceGain);
            effectsGain = clampGain(effects, effectsGain);
            updateBedVolumes();
            effectVoices.forEach(function (voice) {
                voice.audio.volume = clampGain(effectsGain * voice.gain, 0);
            });
            return { ambience: ambienceGain, effects: effectsGain };
        }

        function duck(value) {
            if (disposed) return false;
            ducked = !!value;
            updateBedVolumes();
            return ducked;
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            currentScene = null;
            stopBeds();
            stopEffects();
            rotation.clear();
        }

        return {
            start: start,
            finish: finish,
            setEnabled: setEnabled,
            cue: cue,
            duck: duck,
            setLevels: setLevels,
            dispose: dispose
        };
    }

    BY.sceneSound = Object.freeze({ create: create });
}(window));

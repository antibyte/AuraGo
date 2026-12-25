(function () {
    'use strict';
    const GC = window.GalaxaCore = window.GalaxaCore || {};

    const LAYER_GAIN_LIMITS = { max: 0.04 };

    const BIOME_LAYERS = {
        nebula: { wave: 'sine', vol: 0.032, notes: [{ f: 220, d: 4 }, { f: 349.23, d: 4 }, { f: 293.66, d: 4 }, { f: 329.63, d: 4 }] },
        asteroid: { wave: 'sawtooth', vol: 0.026, noise: true, freq: 2600, notes: [{ f: 146.83, d: 4 }, { f: 174.61, d: 4 }, { f: 196.00, d: 4 }, { f: 155.56, d: 4 }] },
        crystal: { wave: 'triangle', vol: 0.03, notes: [{ f: 1174.66, d: 1 }, { f: 1479.98, d: 1 }, { f: 1760, d: 1 }, { f: 2093, d: 1 }] },
        storm: { wave: 'sawtooth', vol: 0.036, noise: true, freq: 900, notes: [{ f: 82.41, d: 4 }, { f: 146.83, d: 4 }, { f: 130.81, d: 4 }, { f: 123.47, d: 4 }] },
        blackhole: { wave: 'sine', vol: 0.038, noise: true, freq: 240, notes: [{ f: 65.41, d: 4 }, { f: 69.30, d: 4 }, { f: 103.83, d: 4 }, { f: 98.00, d: 4 }] },
        void: { wave: 'triangle', vol: 0.028, notes: [{ f: 110, d: 4 }, { f: 880, d: 1 }, { f: 174.61, d: 4 }, { f: 1046.50, d: 1 }] }
    };

    GC.createAdaptiveMusic = function (ctx) {
        let activeLayers = {};
        let modulation = { combo: 0, bossPhase: 0, health: 3, enemies: 8, baseTempo: 1 };
        let lastAdaptive = !!(ctx.settings && ctx.settings.adaptiveMusic);

        function addLayer(themeId, layerId) {
            const layerDef = BIOME_LAYERS[layerId];
            if (!layerDef) return null;
            const gain = Math.min(LAYER_GAIN_LIMITS.max, layerDef.vol || 0.03);
            if (!ctx.MusicEngine) return null;
            const layer = ctx.MusicEngine.addLayer && ctx.MusicEngine.addLayer(layerId, layerDef);
            if (layer && ctx.MusicEngine.setLayerGain) {
                ctx.MusicEngine.setLayerGain(themeId, layerId, gain);
            }
            activeLayers[layerId] = { gain, themeId };
            return layer;
        }

        function removeLayer(themeId, layerId) {
            if (ctx.MusicEngine && ctx.MusicEngine.removeLayer) {
                ctx.MusicEngine.removeLayer(themeId, layerId);
            }
            delete activeLayers[layerId];
        }

        function recompute() {
            if (!ctx.MusicEngine) return;
            const adaptive = !!(ctx.settings && ctx.settings.adaptiveMusic);
            lastAdaptive = adaptive;
            if (!adaptive) {
                ctx.MusicEngine.setTempo && ctx.MusicEngine.setTempo(1);
                ctx.MusicEngine.transpose && ctx.MusicEngine.transpose(0);
                ctx.MusicEngine.setIntensity && ctx.MusicEngine.setIntensity(4);
                ctx.setMusicFilter && ctx.setMusicFilter(18000, 0.08);
                return;
            }
            const comboTempo = modulation.combo >= 20 ? 0.16 : modulation.combo >= 10 ? 0.09 : 0;
            const bossTempo = modulation.bossPhase >= 2 ? 0.06 : 0;
            ctx.MusicEngine.setTempo && ctx.MusicEngine.setTempo((modulation.baseTempo || 1) + comboTempo + bossTempo);
            const transpose = modulation.bossPhase >= 3 ? 3 : modulation.bossPhase >= 2 ? 2 : 0;
            ctx.MusicEngine.transpose && ctx.MusicEngine.transpose(transpose);
            const enemyScore = modulation.enemies <= 4 ? 2 : modulation.enemies <= 10 ? 3 : modulation.enemies <= 20 ? 4 : 5;
            const comboScore = modulation.combo >= 20 ? 3 : modulation.combo >= 10 ? 2 : modulation.combo >= 5 ? 1 : 0;
            const bossScore = modulation.bossPhase >= 3 ? 3 : modulation.bossPhase >= 2 ? 2 : modulation.bossPhase >= 1 ? 1 : 0;
            const lowHpScore = modulation.health <= 1 ? 2 : 0;
            const intensity = Math.max(2, Math.min(10, enemyScore + comboScore + bossScore + lowHpScore));
            ctx.MusicEngine.setIntensity && ctx.MusicEngine.setIntensity(intensity);
        }

        function modulate(type, value) {
            const adaptive = !!(ctx.settings && ctx.settings.adaptiveMusic);
            if (modulation[type] === value && adaptive === lastAdaptive && adaptive) return;
            modulation[type] = value;
            recompute();
        }

        function setBaseMusicTempo(mult) {
            modulation.baseTempo = Number.isFinite(mult) ? Math.max(0.8, Math.min(1.25, mult)) : 1;
            recompute();
        }

        function updateMusicAtmosphere() {
            if (!ctx.setMusicFilter || !ctx.G) return;
            if (!(ctx.settings && ctx.settings.adaptiveMusic)) { ctx.setMusicFilter(18000, 0.1); return; }
            if (ctx.G.freezeT > 0) ctx.setMusicFilter(880, 0.06);
            else if (ctx.G.timeScale < 0.7) ctx.setMusicFilter(1150, 0.06);
            else if (ctx.G.superPhase === 'charge') ctx.setMusicFilter(1550, 0.06);
            else if (ctx.G.st === 'SHOP') ctx.setMusicFilter(2600, 0.12);
            else if (ctx.G.st === 'PAUSED') ctx.setMusicFilter(1400, 0.08);
            else ctx.setMusicFilter(18000, 0.1);
        }

        function activeBaseTheme() {
            if (ctx.modesGetBaseMusicTheme && ctx.G) return ctx.modesGetBaseMusicTheme(!!ctx.G.chal);
            return ctx.G && ctx.G.chal ? 'challenge' : 'gameplay';
        }

        function applyBiomeAmbient(biomeId) {
            for (const layerId of Object.keys(activeLayers)) {
                removeLayer(activeLayers[layerId].themeId, layerId);
            }
            if (biomeId && BIOME_LAYERS[biomeId]) {
                addLayer(activeBaseTheme(), biomeId);
            }
        }

        ctx.addMusicLayer = addLayer;
        ctx.removeMusicLayer = removeLayer;
        ctx.modulateMusic = modulate;
        ctx.setBaseMusicTempo = setBaseMusicTempo;
        ctx.updateMusicAtmosphere = updateMusicAtmosphere;
        ctx.applyBiomeAmbient = applyBiomeAmbient;
    };
})();

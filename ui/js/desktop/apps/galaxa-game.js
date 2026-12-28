(function () {
    'use strict';
    const GC = window.GalaxaCore = window.GalaxaCore || {};
    GC.createGame = function (ctx) {
        function resize() {
            if (!ctx.wrapEl) return;
            const ww = ctx.wrapEl.clientWidth | 0;
            const hh = ctx.wrapEl.clientHeight | 0;
            const fit = Math.max(0.01, Math.min(ww / ctx.W, hh / ctx.H));
            ctx.displayScale = fit >= 1 ? Math.floor(fit) : fit;
            ctx.scale = ctx.displayScale * Math.min(2, window.devicePixelRatio || 1);
            const width = Math.round(ctx.W * ctx.scale), height = Math.round(ctx.H * ctx.scale);
            if (ctx.canvas.width !== width) ctx.canvas.width = width;
            ctx.wrapEl.style?.setProperty('--gc-display-scale', ctx.displayScale);
            if (ctx.canvas.height !== height) ctx.canvas.height = height;
            ctx.canvas.style.width = (ctx.W * ctx.displayScale) + 'px'; ctx.canvas.style.height = (ctx.H * ctx.displayScale) + 'px';
            ctx.c.imageSmoothingEnabled = false;
        }

        function isChal(s) {
            const m = ctx.settings.mode;
            if (ctx.isCampaign()) return GC.getStagePlan(s, m).kind === 'bonus';
            if (m === 'boss_rush') return false;
            if (m === 'endless' || m === 'hyperdrive' || m === 'gauntlet') return false;
            return s >= 3 && (s - 3) % 4 === 0;
        }

        function isMiniBossStage() { return ctx.settings.mode === 'boss_rush' || ctx.stagePlan().kind === 'boss'; }

        function restoreTimeScale() {
            return ctx.modesRestoreTimeScale ? ctx.modesRestoreTimeScale() : 1;
        }

        function baseMusicTheme(chal) {
            return ctx.modesGetBaseMusicTheme ? ctx.modesGetBaseMusicTheme(!!chal) : (chal ? 'challenge' : 'gameplay');
        }

        function resetRun(seed, demo) {
            const G = ctx.G;
            ctx.clearGameSchedule();
            accumulator = 0; ctx.tick = 0;
            Object.assign(G, { score: 0, displayScore: 0, stage: 1, lives: ctx.diffMod('lives'), killCount: 0,
                fTmr: 0, fX: 0, stageClearLock: 0, mineDropT: 0,
                simTime: 0, runGeneration: (G.runGeneration || 0) + 1, demoMode: !!demo,
                activePU: null, puTimer: 0, puUpgrade: null, shieldHits: 0, startShieldHits: 3,
                weaponLv: 1, weaponXP: 0, weaponEvo: null, evoChoiceOpen: false,
                superPhase: 'idle', superPhaseT: 0, superMeter: 0, superActive: 0, superCooldown: 0,
                superFreezeWorld: false, superBurstFired: false, parryActive: 0, parryCooldown: 0,
                parryCount: 0, parrySuccessFlash: 0, hitstopT: 0, timeScale: 1, slowMoT: 0,
                combo: 0, comboMult: 1, comboTimer: 0, scoreMult: 1, nextScoreMult: 0,
                contTmr: 0, contCnt: 0, perfectCount: 0, levelSkipTimer: 0, pendingBooms: [],
                deathParts: [], collectedPU: new Set(), drones: [], droneTimer: 0, clones: [],
                orbitalShields: null, orbitalShieldTimer: 0, playerMines: [], blackhole: null, gravityBomb: null
            });
            Object.assign(G.p, { dual: false, cap: null, alive: true, reviveTimer: 0 });
            ctx.resetPlanets();
            if (ctx.resetEnemyTactics) ctx.resetEnemyTactics();
            G.asteroids = []; G.asteroidEncounter = false;
            ctx.seedRun(seed); if (ctx.modesOnRunStart) ctx.modesOnRunStart();
        }

        function dailySeed(d = new Date()) {
            return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
        }


        function startDailyChallenge() {
            const seed = dailySeed();
            ctx.settings.mode = 'daily'; ctx.resetRun(seed);
            const rng = ctx.random; ctx.G.dailySeed = seed;
            const mods = ctx.STAGE_MODIFIERS;
            const mod1 = mods[Math.floor(rng() * mods.length)];
            let mod2 = mods[Math.floor(rng() * mods.length)];
            while (mod2.id === mod1.id && mods.length > 1) mod2 = mods[Math.floor(rng() * mods.length)];
            mod1.apply(ctx.G); mod2.apply(ctx.G);
            ctx.G.stageModifier = [mod1, mod2];
            ctx.settings.mode = 'daily';
            ctx.G.dailyMods = [mod1, mod2];
            ctx.startStage();
            ctx.MusicEngine.play('challenge');
            ctx.G.scorePopups.push({ x: ctx.W / 2, y: ctx.H / 2 - 40, text: ctx.t('galaxa.daily_challenge'), t: 0, dur: 2000, col: '#ff88ff', big: true });
        }

        function checkDailyStreak() {
            const today = dailySeed();
            const lastDaily = parseInt(localStorage.getItem('galaxa_last_daily') || '0');
            const streak = ctx.G.dailyStreak;
            if (lastDaily === today) return;
            const previousDay = new Date(); previousDay.setDate(previousDay.getDate() - 1);
            const yesterday = dailySeed(previousDay);
            if (lastDaily === yesterday) {
                ctx.G.dailyStreak = streak + 1;
            } else {
                ctx.G.dailyStreak = 1;
            }
            try {
                localStorage.setItem('galaxa_daily_streak', String(ctx.G.dailyStreak));
                localStorage.setItem('galaxa_last_daily', String(today));
            } catch (e) {}
            if (ctx.G.dailyStreak >= 7) ctx.unlockAchievement('daily_warrior');
            if (ctx.G.dailyStreak >= 3) { ctx.G.credits += 50; try { localStorage.setItem('galaxa_credits', String(ctx.G.credits)); } catch(e2) {} }
            if (ctx.G.dailyStreak >= 7) { ctx.G.credits += 100; try { localStorage.setItem('galaxa_credits', String(ctx.G.credits)); } catch(e3) {} }
        }

        function advanceToNextStage(fromSkip) {
            if (ctx.G.stageClearLock > 0 || ctx.G.st === 'STAGE_INTRO' || ctx.G.st === 'GAME_OVER') return;
            if (ctx.trackStageBoni) ctx.trackStageBoni(ctx.G);
            if (ctx.modesOnStageClearBeforeAdvance) {
                const clearResult = ctx.modesOnStageClearBeforeAdvance();
                if (clearResult === 'gauntlet_win') {
                    ctx.G.st = 'RUN_CLEAR'; ctx.G.runSummaryT = 5000; ctx.MusicEngine.play('victory'); return;
                }
            }
            if (ctx.settings.mode === 'boss_rush' && ctx.G.stage === 6) {
                ctx.G.st = 'RUN_CLEAR'; ctx.G.runSummaryT = 5000; ctx.MusicEngine.play('victory'); return;
            }
            ctx.G.stageClearLock = 600;
            ctx.G.stageEmptyT = 0;
            ctx.G.transitionType = 0;
            ctx.G.warpT = 1500;
            ctx.G.warpFlash = 50;
            ctx.G.swipeT = 0;
            ctx.G.portalT = 0;
            ctx.G.glitchT = 0;
            ctx.G.glitchStrips = [];
            ctx.G.stage++;
            const newBiome = GC.getBiomeForStage(ctx.G.stage);
            if (newBiome && newBiome.id !== ctx.G.biome) {
                ctx.G.biome = newBiome.id;
                ctx.G.biomeName = newBiome.name;
            }
            if (ctx.G.stage >= 10) ctx.unlockAchievement('survivor');
            if (ctx.G.stage >= 20) ctx.unlockAchievement('legend');
            if (ctx.G.score >= 1000000) ctx.unlockAchievement('millionaire');
            const stageTime = ctx.G.simTime - ctx.G.stageStartTime;
            if (stageTime < 30000 && ctx.G.stage > 2) ctx.unlockAchievement('speed_demon');
            // Intensity Director
            const _accuracy = (ctx.G.stageAccuracyShots || 0) > 0 ? (ctx.G.stageAccuracyHits || 0) / ctx.G.stageAccuracyShots : 0.5;
            const _killSpeed = (ctx.G.stageKills || 0) / Math.max(1, stageTime / 1000);
            let _intAdj = 0;
            if (_accuracy > 0.7) _intAdj--; if (_accuracy < 0.3) _intAdj++;
            if (_killSpeed > 3) _intAdj--; if (_killSpeed < 1) _intAdj++;
            if ((ctx.G.stageDamageTaken || 0) === 0) _intAdj--; if ((ctx.G.stageDamageTaken || 0) >= 3) _intAdj++;
            ctx.G.intensityScore = Math.max(0, Math.min(10, (ctx.G.intensityScore || 5) + _intAdj));
            ctx.MusicEngine.setIntensity(ctx.G.intensityScore);
            ctx.SFX.warpJump();
            // NEW: Warp speed-line streaks + filtered whoosh for the stage transition (galaxa-fx)
            if (ctx.fxWarpStart) ctx.fxWarpStart();
            if (ctx.SFX.warpWhoosh) ctx.SFX.warpWhoosh();
            if (!ctx.G.chal && !fromSkip) {
                ctx.MusicEngine.play('victory');
                const _victoryTheme = baseMusicTheme(false);
                ctx.scheduleGame(() => { if (!ctx.state.disposed && ctx.MusicEngine.playing === 'victory') ctx.MusicEngine.play(_victoryTheme); }, 3500);
                if (ctx.SFX.stageClear) ctx.SFX.stageClear();
                if (ctx.fxStageClearSetPiece) ctx.fxStageClearSetPiece();
            }
            if (ctx.isCampaign() && (ctx.G.stage - 1) % 30 === 0) {
                ctx.G.st = 'LOOP_CLEAR'; ctx.G.loopSummaryT = 5000;
                ctx.MusicEngine.play('victory');
            } else if ((ctx.isCampaign() ? (ctx.G.stage - 1) % 5 === 0 : ctx.G.stage % 3 === 0) && !fromSkip && ctx.openShop && (!ctx.modesShouldOpenShop || ctx.modesShouldOpenShop())) {
                ctx.openShop();
            } else {
                ctx.startStage();
            }
        }

        function startStage() {
            ctx.clearGameSchedule();
            ctx.G.enemies = [];
            ctx.G.chal = ctx.isChal(ctx.G.stage);
            ctx.G.st = 'STAGE_INTRO';
            ctx.G.introTmr = 1200;
            ctx.G.stageStartTime = ctx.G.simTime || 0;
            // NEW: Biome progression + reveal cinematic
            const _biome = GC.BIOMES.find(b => b.id === ctx.expansionSector());
            if (_biome) {
                const prevBiomeId = ctx.G.biome;
                ctx.G.biome = _biome.id; ctx.G.biomeName = _biome.name;
                if (prevBiomeId !== _biome.id && ctx.G.stage > 1) { ctx.G.biomeRevealT = 2200; if (ctx.SFX.biomeReveal) ctx.SFX.biomeReveal(); ctx.duckMusic(0.3, 600); }
                // Adaptive music: switch ambient layer when biome changes (and always initialize Stage 1)
                if ((prevBiomeId !== _biome.id || ctx.G.stage === 1) && ctx.applyBiomeAmbient) ctx.applyBiomeAmbient(ctx.G.biome);
            }
            // NEW: Bonus sub-stage scheduling (every BONUS_STAGE_EVERY stages, no death penalty)
            ctx.G.bonusStage = ctx.settings.mode !== 'gauntlet' && (ctx.G.stage > 1) && (ctx.G.stage % ctx.BONUS_STAGE_EVERY === 0) && !ctx.G.chal && !ctx.isMiniBossStage();
            if (ctx.G.bonusStage) { ctx.G.bonusStageT = ctx.BONUS_STAGE_DURATION; if (ctx.SFX.bonusStart) ctx.SFX.bonusStart(); }
            ctx.G.bul = []; ctx.G.ebul = []; ctx.G.exp = []; ctx.G.part = []; ctx.G.pendingBooms = []; ctx.G.levelSkipTimer = 0;
            ctx.G.playerMines = []; ctx.G.mineDropT = 0;
            ctx.G.beam = null; ctx.G.powerups = [];
            ctx.G.scorePopups = []; ctx.G.warpT = 0; ctx.G.warpFlash = 0; ctx.G.perfectT = 0;
            ctx.G.combo = 0; ctx.G.comboTimer = 0; ctx.G.comboMult = 1; ctx.G.comboBanner = null; ctx.G._comboLevel = 0; ctx.G.fxMegaComboBurst = 0;
            ctx.G.trails = []; ctx.G.timeScale = 1; ctx.G.timeSlowTimer = 0; ctx.G.freezeT = 0; ctx.G.damageVignetteT = 0;
            ctx.G.bossWarningT = 0; ctx.G.bossWarningShown = false;
            ctx.G.weaponLv = Math.max(1, ctx.G.weaponLv); ctx.G.upgradeBanner = null; ctx.G.killCount = 0; ctx.G.slowMoT = 0;
            ctx.G.swipeT = 0; ctx.G.portalT = 0; ctx.G.glitchT = 0; ctx.G.glitchStrips = [];
            ctx.G._closeCallCooldown = 0; ctx.G._synergyChecked = null; ctx.G.shieldReflect = false; ctx.G.laserSlow = false; ctx.G.droneRicochet = false;
            ctx.G.scoreMult = 1; ctx.G.glassCannon = false; ctx.G.bulletStorm = false; ctx.G.powerSurge = false; ctx.G.darkness = false; ctx.G.turbo = false;
            ctx.G.mirrorField = false; ctx.G.gravityWell = false; ctx.G.phasing = false; ctx.G.ricochetWorld = false;
            if (!(ctx.modesIsMirrorPermanent && ctx.modesIsMirrorPermanent())) {
                ctx.G.mirrorActive = false; ctx.G.mirrorTimer = 0;
            }

            ctx.G.stageKills = 0; ctx.G.stageDamageTaken = 0; ctx.G.stageAccuracyShots = 0; ctx.G.stageAccuracyHits = 0;
            ctx.G.stageRank = null;
            ctx.G.pacifistStage = true; ctx.G.overcharge = 0; ctx.G.overchargeTimer = 0;
            ctx.G.p.x = ctx.W / 2; ctx.G.p.y = ctx.H - 90; ctx.G.p.alive = true; ctx.G.p.inv = 2000; ctx.G.p.cap = null; ctx.G.p.reviveTimer = 0;
            ctx.G.stageEmptyT = 0;
            ctx.setPUClass(ctx.G.activePU && ctx.G.activePU.type);
            if (ctx.modesOnStageStart) ctx.modesOnStageStart();
            if (ctx.G.nextScoreMult) { ctx.G.scoreMult = ctx.G.nextScoreMult; ctx.G.nextScoreMult = 0; }
            if (ctx.settings.mode === 'daily') for (const mod of ctx.G.dailyMods || []) mod.apply(ctx.G);
            if (ctx.G.chal) ctx.SFX.challenge();
            const _loopTempo = Math.min(1.25, 1 + (ctx.stagePlan().loop - 1) * 0.05);
            if (ctx.setBaseMusicTempo) ctx.setBaseMusicTempo(_loopTempo);
            else ctx.MusicEngine.setTempo(_loopTempo);
            const _baseTheme = ctx.modesGetBaseMusicTheme ? ctx.modesGetBaseMusicTheme(ctx.G.chal) : (ctx.G.chal ? 'challenge' : 'gameplay');
            ctx.MusicEngine.play(_baseTheme);
            ctx.mkFormation();
            if (ctx.spawnHazards) ctx.spawnHazards();
            if (ctx.relic_applyRelics && ctx.G.relicAppliedRun !== ctx.G.runGeneration) {
                ctx.relic_applyRelics(ctx.G); ctx.G.relicAppliedRun = ctx.G.runGeneration;
            }
            // Mutation start notification
            if (ctx.G.stageModifier) { for (const _m of (Array.isArray(ctx.G.stageModifier) ? ctx.G.stageModifier : [ctx.G.stageModifier])) { if (_m && (_m.id === 'mirror_field' || _m.id === 'gravity_well' || _m.id === 'phasing' || _m.id === 'ricochet_world')) { ctx.SFX.mutationStart(); ctx.G.mutationStages = (ctx.G.mutationStages || 0) + 1; if (ctx.G.mutationStages >= 5) ctx.unlockAchievement('mutation_master'); } } }
            // NEW: Apply stage archetype if scheduled
            const archetypeId = ctx.isCampaign() || ctx.settings.mode === 'boss_rush' ? null : GC.ARCHETYPE_SCHEDULE[(ctx.G.stage - 1) % GC.ARCHETYPE_SCHEDULE.length];
            if (archetypeId === 'swarm_wave') {
                const arch = GC.ARCHETYPES[archetypeId];
                ctx.G.archetype = archetypeId;
                ctx.G.archetypeT = 0;
                ctx.G.archetypeDur = arch.duration;
                ctx.G.enemiesPerWave = arch.enemyCount;
                ctx.G.puDropBoost = arch.puDropRate || 1;
            } else if (archetypeId === 'escort') {
                const arch = GC.ARCHETYPES[archetypeId];
                ctx.G.archetype = archetypeId;
                ctx.G.archetypeT = 0;
                ctx.G.archetypeDur = arch.duration;
                ctx.G.vipShip = ctx.newEnemy('boss', GC.W / 2, 100, 0, arch.vipHp);
                ctx.G.enemies.push(ctx.G.vipShip);
            } else if (archetypeId === 'asteroid_field') {
                const arch = GC.ARCHETYPES[archetypeId];
                ctx.G.archetype = archetypeId;
                ctx.G.archetypeT = 0;
                ctx.G.archetypeDur = arch.duration;
            } else {
                ctx.G.archetype = null;
            }
            ctx.startAsteroids();
            if (ctx.resetEnemyTactics) ctx.resetEnemyTactics();
        }

        function updateExp(dt) {
            const dtMs = dt * 1000;
            let elen = 0;
            for (let i = 0; i < ctx.G.exp.length; i++) { const ex = ctx.G.exp[i]; ex.t += dtMs; if (ex.t < ex.dur) ctx.G.exp[elen++] = ex; }
            ctx.G.exp.length = elen;
            const _partCap = ctx.settings.particles === 'low' ? 60 : ctx.settings.particles === 'medium' ? 100 : 150;
            if (ctx.G.part.length > _partCap && ctx.recycleParticles) {
                const dead = ctx.G.part.splice(_partCap);
                ctx.recycleParticles(dead);
            } else if (ctx.G.part.length > _partCap) {
                ctx.G.part.length = _partCap;
            }
            let plen = 0;
            for (let i = 0; i < ctx.G.part.length; i++) {
                const p = ctx.G.part[i];
                p.x += p.vx * dt; p.y += p.vy * dt;
                if (ctx.G.bgTheme === 'blackhole') { const _bhDx = ctx.W/2 - p.x, _bhDy = ctx.H/3 - p.y, _bhDist = Math.hypot(_bhDx, _bhDy); if (_bhDist > 10 && _bhDist < 150) { const _bhF = 60 / _bhDist; p.vx += (_bhDx / _bhDist) * _bhF * dt; p.vy += (_bhDy / _bhDist) * _bhF * dt; } }
                if (p.debris) { p.vy += 60 * dt; p.vx *= 0.98; p.rot += dt * 3; }
                else if (p.smoke) { p.vy -= 8 * dt; p.size += dt * 2; }
                else if (p.bloom) { const _bp = p.t / p.life; if (_bp > 0.5) { p.vx *= 1 + dt * 3; p.vy *= 1 + dt * 3; } else { p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 2; } }
                else if (p.spark) { p.vx *= 0.95; p.vy *= 0.95; }
                p.t += dtMs; if (p.t < p.life) ctx.G.part[plen++] = p;
            }
            if (ctx.G.part.length > plen && ctx.recycleParticles) {
                const dead = ctx.G.part.splice(plen);
                ctx.recycleParticles(dead);
            } else {
                ctx.G.part.length = plen;
            }
            let tlen = 0;
            for (let i = 0; i < ctx.G.trails.length; i++) { const tr = ctx.G.trails[i]; tr.x += tr.vx * dt; tr.y += tr.vy * dt; tr.t += dtMs; if (tr.t < tr.life) ctx.G.trails[tlen++] = tr; }
            ctx.G.trails.length = tlen;
            let slen = 0;
            for (let i = 0; i < ctx.G.scorePopups.length; i++) { const sp = ctx.G.scorePopups[i]; sp.y -= 40 * dt; sp.t += dtMs; if (sp.t < sp.dur) ctx.G.scorePopups[slen++] = sp; }
            ctx.G.scorePopups.length = slen;
            if (ctx.G.flashT > 0) ctx.G.flashT -= dtMs;
            // NEW: Hitstop countdown — freezes gameplay timeScale briefly for impact weight

            // NEW: Biome reveal timer + bonus sub-stage timer
            if (ctx.G.biomeRevealT > 0) ctx.G.biomeRevealT -= dtMs;
            if (ctx.G.bonusStage && ctx.G.bonusStageT > 0) { ctx.G.bonusStageT -= dtMs; if (ctx.G.bonusStageT <= 0) ctx.G.bonusStageT = 0; }
            // REMOVED: Old superActive/superCooldown decrement — new cinematic super state machine in galaxa-supers.js manages its own lifecycle via updateSupers()
            // NEW: Parry timers
            if (ctx.G.parryActive > 0) { ctx.G.parryActive -= dtMs; if (ctx.G.parryActive <= 0) { ctx.G.parryActive = 0; ctx.G.parryCooldown = ctx.PARRY_COOLDOWN; } }
            if (ctx.G.parryCooldown > 0) ctx.G.parryCooldown -= dtMs;
            if (ctx.G.parrySuccessFlash > 0) ctx.G.parrySuccessFlash -= dtMs;
            // NEW: Combat text float update
            let _ctlen = 0; for (let _ci = 0; _ci < ctx.G.combatText.length; _ci++) { const _ct = ctx.G.combatText[_ci]; _ct.y -= 30 * dt; _ct.t += dtMs; if (_ct.t < _ct.dur) ctx.G.combatText[_ctlen++] = _ct; } ctx.G.combatText.length = _ctlen;

            if (ctx.G.damageVignetteT > 0) ctx.G.damageVignetteT -= dtMs;
            if (ctx.G.freezeT > 0) { ctx.G.freezeT -= dtMs; ctx.wrapEl.classList.add('galaxa-freeze'); if (ctx.G.freezeT <= 0) { ctx.G.freezeT = 0; ctx.wrapEl.classList.remove('galaxa-freeze'); if (ctx.G.activePU && ctx.G.activePU.type === 'freeze') { ctx.G.activePU = null; ctx.G.puTimer = 0; ctx.setPUClass(null); } } }
            if (ctx.G.warpT > 0) ctx.G.warpT -= dtMs;
            if (ctx.G.swipeT > 0) ctx.G.swipeT -= dtMs;
            if (ctx.G.portalT > 0) ctx.G.portalT -= dtMs;
            if (ctx.G.glitchT > 0) ctx.G.glitchT -= dtMs;
            if (ctx.G._closeCallCooldown > 0) ctx.G._closeCallCooldown -= dtMs;
            if (ctx.G.warpFlash > 0) ctx.G.warpFlash -= dtMs;
            if (ctx.G.perfectT > 0) ctx.G.perfectT -= dtMs;
            if (ctx.G.bossWarningT > 0) ctx.G.bossWarningT -= dtMs;
            if (ctx.G.comboBanner) { ctx.G.comboBanner.t += dtMs; if (ctx.G.comboBanner.t >= ctx.G.comboBanner.dur) ctx.G.comboBanner = null; }
            if (ctx.G.upgradeBanner) { ctx.G.upgradeBanner.t += dtMs; if (ctx.G.upgradeBanner.t >= ctx.G.upgradeBanner.dur) ctx.G.upgradeBanner = null; }
            if (ctx.G.slowMoT > 0) { ctx.G.slowMoT -= dtMs; if (ctx.G.slowMoT <= 0) ctx.G.timeScale = restoreTimeScale(); }
            if (ctx.G.chromAb > 0) ctx.G.chromAb -= dtMs;
            if (ctx.G.muzzleT > 0) ctx.G.muzzleT -= dtMs;
            if (ctx.G.displayScore < ctx.G.score) { ctx.G.displayScore += Math.max(1, Math.ceil((ctx.G.score - ctx.G.displayScore) * 0.1)); if (ctx.G.displayScore > ctx.G.score) ctx.G.displayScore = ctx.G.score; }
            ctx.G.beatT += dt; const _bpm = (ctx.MusicEngine.themes[ctx.MusicEngine.playing] || {}).bpm || 120; ctx.G.beatPhase = (ctx.G.beatT % (60 / (_bpm * ctx.MusicEngine.tempoMult))) / (60 / (_bpm * ctx.MusicEngine.tempoMult));
            let prlen = 0;
            for (let i = 0; i < ctx.G.plasmaRings.length; i++) { const _pr = ctx.G.plasmaRings[i]; _pr.t += dtMs; _pr.r = (_pr.t / _pr.dur) * _pr.maxR; if (_pr.t < _pr.dur) ctx.G.plasmaRings[prlen++] = _pr; }
            ctx.G.plasmaRings.length = prlen;
            let bmlen = 0;
            for (let i = 0; i < ctx.G.pendingBooms.length; i++) {
                const bm = ctx.G.pendingBooms[i]; bm.delay -= dtMs;
                if (bm.delay <= 0) { ctx.boom(bm.x, bm.y, bm.isBoss); } else { ctx.G.pendingBooms[bmlen++] = bm; }
            }
            ctx.G.pendingBooms.length = bmlen;
            if (ctx.G.stageClearLock > 0) ctx.G.stageClearLock -= dtMs;
            if (ctx.G.levelSkipTimer > 0) {
                ctx.G.levelSkipTimer -= dtMs;
                if (ctx.G.levelSkipTimer <= 0 && ctx.G.st === 'PLAYING' && ctx.G.stageClearLock <= 0) {
                    ctx.G.levelSkipTimer = 0;
                    ctx.advanceToNextStage(true);
                }
            }
            const inp2 = ctx.G.inp;
            // NEW: Eased ship banking toward target tilt (smoother than instant)
            ctx.G.shipTiltTarget = (inp2.l ? -0.18 : 0) + (inp2.r ? 0.18 : 0);
            ctx.G.shipPitchTarget = (inp2.u ? -0.16 : 0) + (inp2.d ? 0.16 : 0);
            ctx.G.shipTilt += (ctx.G.shipTiltTarget - ctx.G.shipTilt) * Math.min(1, dt * 8);
            ctx.G.shipPitch += (ctx.G.shipPitchTarget - ctx.G.shipPitch) * Math.min(1, dt * 8);
            if (!inp2.l && !inp2.r) ctx.G.shipTilt *= Math.max(0, 1 - dt * 4);
            if (!inp2.u && !inp2.d) ctx.G.shipPitch *= Math.max(0, 1 - dt * 4);
            let dlen = 0;
            for (let i = 0; i < ctx.G.deathParts.length; i++) {
                const dp = ctx.G.deathParts[i]; dp.x += dp.vx * dt; dp.y += dp.vy * dt; dp.vy += 40 * dt; dp.rot += dt * 4; dp.t += dtMs;
                if (dp.t < dp.life) ctx.G.deathParts[dlen++] = dp;
            }
            ctx.G.deathParts.length = dlen;
            if (ctx.random() < 0.008) {
                ctx.G.trails.push({ x: ctx.random() * ctx.W, y: 0, vx: -30 - ctx.random() * 50, vy: 100 + ctx.random() * 80, life: 400, t: 0, col: '#ffffff', size: 1, spark: true });
            }
            // NEW: Supplementary FX state update (rings, glints, ghosts, warp streaks, edge pulse)
            if (ctx.updateFX) ctx.updateFX(dt);
            // NEW: Enemy-side FX state update (telegraph glints, feint rings, kill chains, rage auras)
            if (ctx.updateEnemyFx) ctx.updateEnemyFx(dt);
            if (ctx.updateEnemyTactics) ctx.updateEnemyTactics(dt);
        }

        function update(dt, now) {
            if (dt > 0.1) dt = 0.1;
            const dtMs = dt * 1000;
            if (ctx.G.inp.p && !ctx.G.inp.pp) {
                if (ctx.G.st === 'PAUSED') { ctx.G.st = ctx.G._prevSt; } else if (ctx.G.st === 'PLAYING') { ctx.G._prevSt = ctx.G.st; ctx.G.st = 'PAUSED'; ctx.G.pauseSel = 0; }
                else if (ctx.G.st === 'SETTINGS') { ctx.G.st = 'TITLE'; }
            }
            if (ctx.G.st === 'PAUSED') { ctx.updatePauseMenu(); return; }
            if (ctx.G.hitstopT > 0 && ctx.G.st === 'PLAYING') { ctx.G.hitstopT = Math.max(0, ctx.G.hitstopT - dtMs); return; }
            ctx.G.animTime = (ctx.G.animTime || 0) + dtMs;
            for (const popup of ctx.G.achievementPopups) popup.t += dtMs;
            ctx.G.achievementPopups = ctx.G.achievementPopups.filter(p => p.t < p.dur);
            ctx.updateBackground(dt);
            if (ctx.updateDuck) ctx.updateDuck(dtMs);
            if (ctx.updateMusicAtmosphere) ctx.updateMusicAtmosphere();
            if (ctx.updateTweens) ctx.updateTweens(dtMs);
            if (ctx.G.st === 'PLAYING') ctx.updateCombo(dtMs);
            if (ctx.G.st === 'RUN_CLEAR') {
                ctx.G.runSummaryT -= dtMs;
                if (ctx.G.runSummaryT <= 0 || (ctx.G.inp.s && !ctx.G.inp.sp)) {
                    ctx.G.st = 'HIGH_SCORE'; ctx.G.ne = { ch: [65,65,65], pos: 0, done: false }; ctx.showHSOverlay();
                }
                return;
            }
            if (ctx.G.st === 'LOOP_CLEAR') {
                ctx.G.loopSummaryT -= dtMs;
                if (ctx.G.loopSummaryT <= 0 || (ctx.G.inp.s && !ctx.G.inp.sp)) ctx.openShop();
                return;
            }
            if (ctx.G.st === 'SETTINGS') { ctx.updateSettingsMenu(); return; }
            if (ctx.G.st === 'SHOP') { if (ctx.updateFX) ctx.updateFX(dt); ctx.updateShop(); return; }
            if (ctx.G.evoChoiceOpen) { if (ctx.updateFX) ctx.updateFX(dt); ctx.updateEvoChoice(); return; }
            if (ctx.G.st === 'TITLE') {
                if (ctx.G.inp.l && !ctx.G.inp.lp || ctx.G.inp.r && !ctx.G.inp.rp) GC.applySettingsInput(ctx, ctx.SETTINGS_ITEMS.find(item => item.key === 'ship'), ctx.G.inp.l ? -1 : 1);
                if (ctx.menu?.contains(document.activeElement)) ctx.G.tIdle = 0;
                else ctx.G.tIdle += dt * 1000;
                if (ctx.G.tIdle > ctx.TITLE_IDLE && !ctx.G.demoMode) { ctx.startDemo(); }
                else if (ctx.G.inp.s && !ctx.G.inp.sp) {
                    ctx.SFX.coinInsert();
                    ctx.resetRun(Date.now());
                    ctx.startStage();
                    const _theme = ctx.modesGetBaseMusicTheme ? ctx.modesGetBaseMusicTheme(false) : 'gameplay';
                    ctx.MusicEngine.play(_theme);
                }
                if (!ctx.G.demoMode) {
                    if (ctx.random() < 0.04) { const _tc = ['#4488ff','#ffcc00','#ff4444','#00ffcc','#ff88aa']; ctx.G.titleParts.push({ x: ctx.random() * ctx.W, y: ctx.H + 5, vx: (ctx.random()-0.5)*20, vy: -30 - ctx.random()*40, life: 2500, t: 0, col: _tc[Math.floor(ctx.random()*_tc.length)], size: 1 + Math.floor(ctx.random()*2) }); }
                    let _tplen = 0; for (let _ti = 0; _ti < ctx.G.titleParts.length; _ti++) { const _tp = ctx.G.titleParts[_ti]; _tp.x += _tp.vx * dt; _tp.y += _tp.vy * dt; _tp.t += dt * 1000; if (_tp.t < _tp.life && _tp.y >= -10) ctx.G.titleParts[_tplen++] = _tp; } ctx.G.titleParts.length = _tplen;
                }
                return;
            }
            if (ctx.G.st === 'STAGE_INTRO') {
                ctx.G.introTmr -= dt * 1000;
                ctx.updateP(dt, now);
                ctx.updateBul(dt);
                ctx.updateE(dt);
                ctx.updateExp(dt);
                if (ctx.G.introTmr <= 0) { ctx.G.st = 'PLAYING'; ctx.G.introTmr = 0; }
                return;
            }
            if (ctx.G.st === 'GAME_OVER') {
                ctx.G.sTmr -= dt * 1000; ctx.updateExp(dt);
                if (ctx.G.contTmr > 0) { ctx.G.contTmr -= dt; ctx.G.contCnt = Math.ceil(ctx.G.contTmr); }
                if (ctx.G.contTmr > 0 && ctx.G.inp.s && !ctx.G.inp.sp && (!ctx.modesAllowContinue || ctx.modesAllowContinue())) { ctx.G.lives = ctx.diffMod('lives'); ctx.G.st = 'PLAYING'; ctx.G.p.alive = true; ctx.G.p.x = ctx.W / 2; ctx.G.p.y = ctx.H - 90; ctx.G.p.inv = 3000; ctx.G.activePU = null; ctx.G.shieldHits = 0; ctx.G.powerups = []; ctx.G.timeScale = restoreTimeScale(); ctx.G.freezeT = 0; ctx.G.damageVignetteT = 0; ctx.G.combo = 0; ctx.G.comboMult = 1; ctx.clearGameSchedule(); ctx.mkFormation(); ctx.MusicEngine.play(baseMusicTheme(ctx.G.chal)); }
                if (ctx.G.sTmr <= 0 && ctx.G.contTmr <= 0) {
                    if (ctx.relic_earnShards) ctx.relic_earnShards(ctx.G.score, ctx.G.stage);
                    if (ctx.G.demoMode) { ctx.startDemo(); }
                    else if (ctx.G.score > 0 && ctx.isHS(ctx.G.score)) { ctx.G.st = 'HIGH_SCORE'; ctx.G.ne = { ch: [65, 65, 65], pos: 0, done: false }; ctx.showHSOverlay(); }
                    else { ctx.G.st = 'TITLE'; ctx.G.tIdle = 0; ctx.showTitle(); ctx.MusicEngine.play('title'); }
                }
                return;
            }
            if (ctx.G.st === 'HIGH_SCORE') { ctx.handleName(); return; }
            if (ctx.G.st === 'PLAYING') {
                ctx.tickGameSchedule(dtMs * ctx.G.timeScale);
                ctx.updateP(dt, now); ctx.updateAsteroids(dt); ctx.updateBul(dt); ctx.updateE(dt); ctx.updateExp(dt);
                if (ctx.isCampaign() || ctx.settings.mode === 'boss_rush') ctx.updateCampaign(dt * ctx.G.timeScale);
                if (ctx.updateHazards) ctx.updateHazards(dt);
                // Super activation check (C / left shoulder / Y button)
                if (ctx.G.inp.super && !ctx.G.inp.superp && ctx.G.superPhase === 'idle' && ctx.G.superMeter >= 100) {
                    if (ctx.startSuper) ctx.startSuper();
                }
                if (ctx.updateSupers) ctx.updateSupers(dt);
                if (ctx.updateBiomeTransitions) ctx.updateBiomeTransitions(dt);
                // Adaptive music modulation — drives tempo/transpose/intensity from live combat state
                if (ctx.modulateMusic) {
                    ctx.modulateMusic('combo', ctx.G.combo || 0);
                    ctx.modulateMusic('health', ctx.G.lives || 0);
                    ctx.modulateMusic('bossPhase', ctx.G.encounterBoss?.bossPhase || 0);
                }
                // NEW: Bonus sub-stage auto-advance when timer hits zero (no death penalty)
                if (ctx.G.bonusStage && ctx.G.bonusStageT <= 0 && ctx.G.stageClearLock <= 0) {
                    ctx.G.bonusStage = false;
                    const _rating = ctx.G.stageKills >= 30 ? 'S' : ctx.G.stageKills >= 20 ? 'A' : ctx.G.stageKills >= 10 ? 'B' : 'C';
                    ctx.G.bonusRating = _rating;
                    if (ctx.SFX.bonusEnd) ctx.SFX.bonusEnd(_rating);
                    ctx.G.scorePopups.push({ x: ctx.W / 2, y: ctx.H / 2, text: ctx.t('galaxa.stage_rank') + ': ' + _rating, t: 0, dur: 2000, col: '#ffcc00', big: true });
                    ctx.unlockAchievement('bonus_hunter');
                    ctx.advanceToNextStage(true);
                }
                if (ctx.G.shkT > 0) ctx.G.shkT -= dt * 1000;
                if (ctx.G.p.cap) { ctx.G.p.cap.y -= 100 * dt; if (ctx.G.p.cap.y < ctx.G.p.y - 20) { ctx.G.p.dual = true; ctx.G.p.cap = null; ctx.SFX.rescue(); ctx.unlockAchievement('dual_wielder'); } }
                let bossAlive = false, _aliveN = 0;
                for (const e of ctx.G.enemies) { if (e.st !== 'DEAD') { _aliveN++; if (e.sectorBoss) bossAlive = true; } }
                const baseTheme = ctx.modesGetBaseMusicTheme ? ctx.modesGetBaseMusicTheme(ctx.G.chal) : (ctx.G.chal ? 'challenge' : 'gameplay');
                const effectiveBossTheme = ctx.G.biome + '_boss';
                if (bossAlive && ctx.MusicEngine.playing !== effectiveBossTheme) ctx.MusicEngine.play(effectiveBossTheme);
                else if (!bossAlive && (ctx.MusicEngine.playing === 'boss' || ctx.MusicEngine.playing === 'miniboss' || ctx.MusicEngine.playing === 'deep_boss')) ctx.MusicEngine.play(baseTheme);
                else if (!bossAlive && ctx.MusicEngine.playing !== baseTheme && ctx.MusicEngine.playing !== 'challenge' && ctx.MusicEngine.playing !== 'victory') ctx.MusicEngine.play(baseTheme);
                if (ctx.modulateMusic) ctx.modulateMusic('enemies', _aliveN);
                else if (_aliveN !== ctx.MusicEngine._lastIntensity) { ctx.MusicEngine.setIntensity(_aliveN); ctx.MusicEngine._lastIntensity = _aliveN; }
            }
        }

        function activatePauseSelection(index) {
            const G = ctx.G;
            if (G.st !== 'PAUSED') return false;
            G.pauseSel = Math.max(0, Math.min(2, Number(index) || 0));
            if (G.pauseSel === 0) { G.st = G._prevSt; }
            else if (G.pauseSel === 1) { G.st = 'TITLE'; G.tIdle = 0; G.score = 0; G.lives = ctx.diffMod('lives'); G.stage = 1; G.p.dual = false; G.p.cap = null; G.activePU = null; G.shieldHits = 0; G.timeScale = 1; G.combo = 0; G.comboMult = 1; G.weaponLv = 1; G.killCount = 0; G.puUpgrade = null; G.displayScore = 0; G.deathParts = []; G.startShieldHits = 3; ctx.setPUClass(null); ctx.showTitle(); ctx.MusicEngine.play('title'); }
            else { G.st = 'TITLE'; G.tIdle = 0; ctx.showTitle(); ctx.MusicEngine.play('title'); }
            return true;
        }

        function updatePauseMenu() {
            const u = ctx.G.inp.u && !ctx.G.inp.up, d = ctx.G.inp.d && !ctx.G.inp.dp, f = ctx.G.inp.f && !ctx.G.inp.fp;
            if (u) ctx.G.pauseSel = (ctx.G.pauseSel + 2) % 3;
            if (d) ctx.G.pauseSel = (ctx.G.pauseSel + 1) % 3;
            if (f) ctx.activatePauseSelection(ctx.G.pauseSel);
        }

        function updateSettingsMenu() {
            const items = ctx.SETTINGS_ITEMS || [];
            const u = ctx.G.inp.u && !ctx.G.inp.up, d = ctx.G.inp.d && !ctx.G.inp.dp;
            const f = ctx.G.inp.f && !ctx.G.inp.fp, l = ctx.G.inp.l && !ctx.G.inp.lp, r = ctx.G.inp.r && !ctx.G.inp.rp;
            if (u) ctx.G.settingsSel = Math.max(0, ctx.G.settingsSel - 1);
            if (d) ctx.G.settingsSel = Math.min(items.length - 1, ctx.G.settingsSel + 1);
            const item = items[ctx.G.settingsSel];
            if (f && item) {
                if (item.type === 'action' && item.action === 'quit') { ctx.G.st = 'TITLE'; return; }
                if (item.type === 'toggle') { GC.applySettingsInput(ctx, item, 1); return; }
            }
            if ((l || r) && item) {
                if (GC.applySettingsInput(ctx, item, l ? -1 : 1) && ctx.SFX && ctx.SFX.uiClick) ctx.SFX.uiClick();
            }
        }

        function showTitle() { ctx.overlayEl.classList.remove('active'); ctx.overlayEl.innerHTML = ''; ctx.MusicEngine.play('title'); if (ctx.GalagaMusic) ctx.GalagaMusic.play(); }
        function showHSOverlay() {
            ctx.overlayEl.classList.add('active');
            let h = '<div class="galaxa-overlay-box"><h2>' + ctx.esc(ctx.t('galaxa.game_over')) + '</h2>';
            h += '<p>' + ctx.esc(ctx.t('galaxa.score')) + ': ' + ctx.G.score + '</p><p>' + ctx.esc(ctx.t('galaxa.stage')) + ': ' + ctx.G.stage + '</p>';
            h += '<p style="margin-top:12px">' + ctx.esc(ctx.t('galaxa.enter_name')) + '</p>';
            h += '<form class="galaxa-name-entry"><input aria-label="' + ctx.esc(ctx.t('galaxa.enter_name')) + '" maxlength="3" pattern="[A-Za-z]{1,3}" value="AAA" autocomplete="off" autocapitalize="characters" spellcheck="false"><button type="submit">' + ctx.esc(ctx.t('desktop.save')) + '</button><p role="alert"></p></form></div>';
            ctx.overlayEl.innerHTML = h;
            const form = ctx.overlayEl.querySelector('form'), input = form.querySelector('input');
            input.addEventListener('input', () => {
                input.value = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
                ctx.G.ne.ch = [...input.value.padEnd(3, 'A')].map(ch => ch.charCodeAt(0));
            });
            form.addEventListener('submit', event => {
                event.preventDefault(); if (ctx.G.ne.done) return;
                ctx.G.ne.done = true; ctx.submitHS(String.fromCharCode(...ctx.G.ne.ch), ctx.G.score, ctx.G.stage);
            });
        }

        function handleName() {
            const ne = ctx.G.ne; if (ne.done) return;
            const u = ctx.G.inp.u && !ctx.G.inp.up, d = ctx.G.inp.d && !ctx.G.inp.dp, l = ctx.G.inp.l && !ctx.G.inp.lp, f = ctx.G.inp.f && !ctx.G.inp.fp, r = ctx.G.inp.r && !ctx.G.inp.rp;
            if (u) ne.ch[ne.pos] = ne.ch[ne.pos] >= 90 ? 65 : ne.ch[ne.pos] + 1;
            if (d) ne.ch[ne.pos] = ne.ch[ne.pos] <= 65 ? 90 : ne.ch[ne.pos] - 1;
            if (l) ne.pos = Math.max(0, ne.pos - 1);
            if (r) ne.pos = Math.min(2, ne.pos + 1);
            const input = ctx.overlayEl.querySelector('input');
            if (input && document.activeElement !== input) { input.value = String.fromCharCode(...ne.ch); input.setSelectionRange(ne.pos, ne.pos + 1); }
            if (f) { if (ne.pos < 2) ne.pos++; else { ne.done = true; ctx.submitHS(String.fromCharCode(ne.ch[0], ne.ch[1], ne.ch[2]), ctx.G.score, ctx.G.stage); } }
        }

        function isHS(s) { return ctx.G.hiScores.length < 10 || s > ctx.G.hiScores[ctx.G.hiScores.length - 1].score; }
        async function loadHS() { try { const d = await ctx.api('/api/desktop/galaxa/highscore'); ctx.G.hiScores = Array.isArray(d) ? d : []; if (ctx.G.hiScores.length) ctx.G.hi = ctx.G.hiScores[0].score; } catch (e) {} }
        async function submitHS(name, score, stage) {
            try { const d = await ctx.api('/api/desktop/galaxa/highscore/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, score, stage }) }); ctx.G.hiScores = Array.isArray(d) ? d : []; if (ctx.G.hiScores.length) ctx.G.hi = ctx.G.hiScores[0].score; } catch (e) {
                if (ctx.state.disposed) return; ctx.G.ne.done = false;
                const error = ctx.overlayEl.querySelector('[role="alert"]'); if (error) error.textContent = ctx.t('desktop.request_failed'); return;
            }
            if (ctx.state.disposed) return;
            ctx.overlayEl.classList.remove('active'); ctx.overlayEl.innerHTML = ''; ctx.G.st = 'TITLE'; ctx.G.tIdle = 0; ctx.showTitle();
        }

        function pollGP() {
            Object.keys(ctx.G.gp).forEach(key => { ctx.G.gp[key] = false; });
            if (!ctx.isActive()) return;
            ctx.G.gp.l = false; ctx.G.gp.r = false; ctx.G.gp.u = false; ctx.G.gp.d = false; ctx.G.gp.f = false; ctx.G.gp.s = false; ctx.G.gp.p = false;
            try {
                const gps = navigator.getGamepads ? navigator.getGamepads() : [];
                for (const gp of gps) {
                    if (!gp) continue; const dz = 0.3, ax0 = gp.axes[0] || 0, ax1 = gp.axes[1] || 0;
                    if (ax0 < -dz || !!gp.buttons[14]?.pressed) ctx.G.gp.l = true;
                    if (ax0 > dz || !!gp.buttons[15]?.pressed) ctx.G.gp.r = true;
                    if (ax1 < -dz || !!gp.buttons[12]?.pressed) ctx.G.gp.u = true;
                    if (ax1 > dz || !!gp.buttons[13]?.pressed) ctx.G.gp.d = true;
                    if (!!gp.buttons[0]?.pressed) ctx.G.gp.f = true;
                    if (!!gp.buttons[9]?.pressed) ctx.G.gp.s = true;
                    if (!!gp.buttons[8]?.pressed) ctx.G.gp.p = true;
                    // NEW: parry on right shoulder (button 5) or X face button (button 2), super on Y face button (button 3) or left shoulder (button 4)
                    if (!!gp.buttons[5]?.pressed || !!gp.buttons[2]?.pressed) ctx.G.gp.parry = true;
                    if (!!gp.buttons[3]?.pressed || !!gp.buttons[4]?.pressed) ctx.G.gp.super = true;
                    break;
                }
            } catch (e) {}
        }

        function mergeInput() {
            ctx.G.inp.l = ctx.G.kb.l || ctx.G.gp.l; ctx.G.inp.r = ctx.G.kb.r || ctx.G.gp.r;
            ctx.G.inp.u = ctx.G.kb.u || ctx.G.gp.u; ctx.G.inp.d = ctx.G.kb.d || ctx.G.gp.d;
            ctx.G.inp.f = ctx.G.kb.f || ctx.G.gp.f; ctx.G.inp.s = ctx.G.kb.s || ctx.G.gp.s; ctx.G.inp.p = ctx.G.kb.p || ctx.G.gp.p;
            ctx.G.inp.parry = ctx.G.kb.parry || ctx.G.gp.parry;
            ctx.G.inp.super = ctx.G.kb.super || ctx.G.gp.super;
            if (ctx.G.demoMode) {
                ctx.G.inp.l = ctx.G.inp.l || ctx.G.ai.l;
                ctx.G.inp.r = ctx.G.inp.r || ctx.G.ai.r;
                ctx.G.inp.u = ctx.G.inp.u || ctx.G.ai.u;
                ctx.G.inp.d = ctx.G.inp.d || ctx.G.ai.d;
                ctx.G.inp.f = ctx.G.inp.f || ctx.G.ai.f;
            }
        }

        function onKey(e) {
            if (ctx.state.disposed || !ctx.isActive() || e.defaultPrevented) return;
            const k = e.key;
            if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName) &&
                !(ctx.G.st === 'TITLE' && ctx.menu?.contains(e.target) && ['s', 'd', 'r'].includes(k.toLowerCase()))) return;
            if (ctx.resumeAudio) ctx.resumeAudio();
            if (ctx.GalagaMusic) ctx.GalagaMusic.resumeFromGesture();
            if (ctx.G.demoMode) {
                ctx.G.demoMode = false;
                Object.keys(ctx.G.ai).forEach(function(ak) { ctx.G.ai[ak] = false; });
                ctx.G.st = 'TITLE'; ctx.G.tIdle = 0; ctx.G.score = 0;
                ctx.G.lives = ctx.diffMod('lives'); ctx.G.stage = 1;
                ctx.G.p.dual = false; ctx.G.p.cap = null; ctx.G.weaponLv = 1;
                ctx.G.killCount = 0; ctx.G.displayScore = 0; ctx.G.deathParts = [];
                ctx.G.activePU = null; ctx.G.shieldHits = 0; ctx.G.timeScale = 1;
                ctx.G.freezeT = 0; ctx.G.combo = 0; ctx.G.comboMult = 1;
                ctx.setPUClass(null);
                ctx.showTitle(); ctx.MusicEngine.play('title');
            }
            if (!e.repeat && ctx.G.st === 'TITLE' && k.toLowerCase() === 's') { titleAction('settings'); e.preventDefault(); return; }
            if (!e.repeat && ctx.G.st === 'TITLE' && k.toLowerCase() === 'd') { ctx.SFX.coinInsert(); ctx.startDailyChallenge(); e.preventDefault(); return; }
            if (!e.repeat && ctx.G.st === 'TITLE' && k.toLowerCase() === 'r') { ctx.renderRelics(); e.preventDefault(); return; }
            if (k === 'ArrowLeft' || k === 'a') { ctx.G.kb.l = true; e.preventDefault(); }
            if (k === 'ArrowRight' || k === 'd') { ctx.G.kb.r = true; e.preventDefault(); }
            if (k === 'ArrowUp' || k === 'w') { ctx.G.kb.u = true; e.preventDefault(); }
            if (k === 'ArrowDown' || k === 's') { ctx.G.kb.d = true; e.preventDefault(); }
            if (k === ' ' || k === 'Enter') { ctx.G.kb.f = true; ctx.G.kb.s = true; e.preventDefault(); }
            if (k === 'Escape') { ctx.G.kb.p = true; e.preventDefault(); }
            if (k === 'm' || k === 'M') { ctx.G.muted = !ctx.G.muted; ctx.settings.mute = ctx.G.muted; ctx.MusicEngine.setMuted(ctx.G.muted); ctx.saveSettings(); }
            if (k === 'x' || k === 'X') { ctx.G.kb.parry = true; e.preventDefault(); }
            if (k === 'c' || k === 'C') { ctx.G.kb.super = true; e.preventDefault(); }
            if ((k === 'S' || k === 's') && ctx.G.st === 'TITLE' && !ctx.G.demoMode && !ctx.G.kb.d) { ctx.G.st = 'SETTINGS'; ctx.G.settingsSel = 0; }
            if ((k === 'D' || k === 'd') && ctx.G.st === 'TITLE' && !ctx.G.demoMode && !ctx.G.kb.r) { ctx.SFX.coinInsert(); ctx.startDailyChallenge(); }
        }
        function onKeyUp(e) {
            const k = e.key;
            if (k === 'ArrowLeft' || k === 'a') ctx.G.kb.l = false;
            if (k === 'ArrowRight' || k === 'd') ctx.G.kb.r = false;
            if (k === 'ArrowUp' || k === 'w') ctx.G.kb.u = false;
            if (k === 'ArrowDown' || k === 's') ctx.G.kb.d = false;
            if (k === ' ' || k === 'Enter') { ctx.G.kb.f = false; ctx.G.kb.s = false; }
            if (k === 'Escape') ctx.G.kb.p = false;
            if (k === 'x' || k === 'X') ctx.G.kb.parry = false;
            if (k === 'c' || k === 'C') ctx.G.kb.super = false;
        }

        function onPauseKey(e) {
            if (ctx.state.disposed || !ctx.isActive() || e.defaultPrevented || e.key !== 'Escape') return;
            const G = ctx.G;
            if (G.st === 'PAUSED') {
                if (!e.repeat) activatePauseSelection(0);
                e.preventDefault(); e.stopPropagation();
                return;
            }
            if (G.st === 'PLAYING' || G.st === 'STAGE_INTRO') {
                if (!e.repeat) {
                    ctx.pauseForFocus();
                    ctx.MusicEngine.setPaused(true);
                }
                e.preventDefault(); e.stopPropagation();
            }
        }

        function savePrev() { ctx.G.inp.fp = ctx.G.inp.f; ctx.G.inp.sp = ctx.G.inp.s; ctx.G.inp.pp = ctx.G.inp.p; ctx.G.inp.lp = ctx.G.inp.l; ctx.G.inp.rp = ctx.G.inp.r; ctx.G.inp.up = ctx.G.inp.u; ctx.G.inp.dp = ctx.G.inp.d; ctx.G.inp.parryp = ctx.G.inp.parry; ctx.G.inp.superp = ctx.G.inp.super; }

        let touchJoystick = null;
        let touchFire = false;
        let touchStartY = 0;
        let touchStartX = 0;
        const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

        function onTouchStart(e) {
            if (ctx.state.disposed || !['PLAYING', 'STAGE_INTRO'].includes(ctx.G.st) || ctx.G.evoChoiceOpen) return;
            if (ctx.GalagaMusic) ctx.GalagaMusic.resumeFromGesture();
            e.preventDefault();
            for (const touch of e.changedTouches) {
                const rect = ctx.canvas.getBoundingClientRect();
                const tx = (touch.clientX - rect.left) * ctx.W / rect.width;
                const ty = (touch.clientY - rect.top) * ctx.H / rect.height;
                if (tx < ctx.W / 2) {
                    touchJoystick = { id: touch.identifier, startX: tx, startY: ty, curX: tx, curY: ty };
                    touchStartY = ty;
                    touchStartX = tx;
                } else {
                    touchFire = true;
                    ctx.G.kb.f = true; ctx.G.kb.s = true;
                }
            }
        }

        function onTouchMove(e) {
            if (ctx.state.disposed) return;
            e.preventDefault();
            for (const touch of e.changedTouches) {
                if (touchJoystick && touch.identifier === touchJoystick.id) {
                    const rect = ctx.canvas.getBoundingClientRect();
                    touchJoystick.curX = (touch.clientX - rect.left) * ctx.W / rect.width;
                    touchJoystick.curY = (touch.clientY - rect.top) * ctx.H / rect.height;
                    const dx = touchJoystick.curX - touchJoystick.startX;
                    const dy = touchJoystick.curY - touchJoystick.startY;
                    ctx.G.kb.l = dx < -8;
                    ctx.G.kb.r = dx > 8;
                    ctx.G.kb.u = dy < -8;
                    ctx.G.kb.d = dy > 8;
                }
            }
        }

        function onTouchEnd(e) {
            if (ctx.state.disposed) return;
            e.preventDefault();
            for (const touch of e.changedTouches) {
                if (touchJoystick && touch.identifier === touchJoystick.id) {
                    const dy = touchJoystick.curY - touchStartY;
                    const dx = touchJoystick.curX - touchStartX;
                    if (dy < -50 && Math.abs(dx) < 40) {
                        ctx.G.kb.s = true;
                        ctx.scheduleGame(() => { ctx.G.kb.s = false; }, 100);
                    }
                    touchJoystick = null;
                    ctx.G.kb.l = false;
                    ctx.G.kb.r = false;
                    ctx.G.kb.u = false;
                    ctx.G.kb.d = false;
                } else {
                    touchFire = false;
                    ctx.G.kb.f = false;
                    ctx.G.kb.s = false;
                }
            }
        }

        function titleAction(action, ship) {
            const G = ctx.G;
            if (G.st !== 'TITLE' || !ctx.isActive() || ctx.state.disposed) return;
            G.tIdle = 0;
            if (action === 'ship') { ctx.settings.ship = ship; ctx.saveSettings(); }
            else if (action === 'start') {
                G.inp.s = true; G.inp.sp = false; ctx.update(1 / 60, G.simTime); G.inp.s = false;
            } else if (action === 'mode') GC.applySettingsInput(ctx, ctx.SETTINGS_ITEMS.find(i => i.key === 'mode'), 1);
            else if (action === 'settings') { G.st = 'SETTINGS'; G.settingsSel = 0; }
            else if (action === 'daily') ctx.startDailyChallenge();
            else if (action === 'relics') ctx.renderRelics();
        }
        function onMenuPointer(event) {
            if (!ctx.isActive() || ctx.state.disposed) return;
            ctx.resumeAudio();
            const rect = ctx.canvas.getBoundingClientRect(), x = (event.clientX - rect.left) * ctx.W / rect.width, y = (event.clientY - rect.top) * ctx.H / rect.height;
            const G = ctx.G;
            function confirm(fn) { G.inp.f = true; G.inp.fp = false; fn(); G.inp.f = false; }
            if (G.evoChoiceOpen && y >= 239 && y < 239 + ctx.WEAPON_EVO_IDS.length * 46) { ctx.selectEvolution(Math.floor((y - 239) / 46)); return; }
            if (G.st === 'TITLE') {
                if (y >= 180 && y < 302 && x >= 30 && x < 518) titleAction('ship', Object.keys(ctx.SHIP_TYPES)[Math.min(3, Math.floor((x - 30) / 122))]);
                else if (y >= 397 && y <= 446) titleAction('start');
                else if (y >= 350 && y < 389) titleAction('mode');
                else if (y >= 633 && y < 664) titleAction(x < 160 ? 'settings' : x < 363 ? 'daily' : 'relics');
            } else if (G.st === 'SHOP' && y >= 104 && y <= 593) ctx.shopClick(Math.floor((y - 104) / 44));
            else if (G.st === 'PAUSED' && y >= 329 && y < 488) {
                G.pauseSel = Math.floor((y - 329) / 53); confirm(ctx.updatePauseMenu);
            } else if (['LOOP_CLEAR', 'RUN_CLEAR', 'GAME_OVER'].includes(G.st)) {
                G.inp.s = true; G.inp.sp = false; ctx.update(1 / 60, G.simTime); G.inp.s = false;
            }
        }
        function setupTouch() {
            ctx.canvas.addEventListener('pointerup', onMenuPointer);
            if (!isTouchDevice) return;
            ctx.canvas.addEventListener('touchstart', onTouchStart, { passive: false });
            ctx.canvas.addEventListener('touchmove', onTouchMove, { passive: false });
            ctx.canvas.addEventListener('touchend', onTouchEnd, { passive: false });
            ctx.canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
            const bar = document.createElement('div'); bar.className = 'galaxa-touch-actions';
            for (const action of ['parry', 'super']) {
                const button = document.createElement('button'); button.type = 'button'; button.textContent = ctx.t('galaxa.action_' + action);
                button.addEventListener('pointerdown', event => { event.preventDefault(); event.stopPropagation(); if (!ctx.isActive() || ctx.G.st !== 'PLAYING') return; button.setPointerCapture(event.pointerId); ctx.G.kb[action] = true; });
                const release = () => { ctx.G.kb[action] = false; };
                button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release);
                bar.appendChild(button);
            }
            ctx.wrapEl.appendChild(bar); ctx.touchActions = bar;
        }

        function syncGalagaMusic() {
            if (!ctx.GalagaMusic) return;
            const st = ctx.G.st;
            const isDemoPlay = ctx.G.demoMode && (st === 'PLAYING' || st === 'STAGE_INTRO' || st === 'STAGE_CLEAR' || st === 'GAME_OVER' || st === 'SHOP');
            const shouldPlay = (st === 'TITLE' || isDemoPlay) && ctx.isActive();
            if (shouldPlay) {
                ctx.MusicEngine.stop();
                if (!ctx.G.muted) ctx.GalagaMusic.play();
                else ctx.GalagaMusic.stop();
            } else {
                ctx.GalagaMusic.stop();
            }
        }
        let accumulator = 0;
        ctx.stepFrame = function (dt) {
            accumulator += Math.min(0.25, Math.max(0, dt));
            ctx.pollGP(); ctx.mergeInput();
            while (accumulator + 1e-9 >= 1 / 60) {
                const step = 1 / 60;
                if (ctx.G.demoMode && ctx.updateDemo) { ctx.updateDemo(step); ctx.mergeInput(); }
                if ((ctx.G.st === 'PLAYING' || ctx.G.st === 'STAGE_INTRO') && !ctx.G.evoChoiceOpen && ctx.G.hitstopT <= 0) ctx.G.simTime = (ctx.G.simTime || 0) + step * 1000 * ctx.G.timeScale;
                ctx.update(step, ctx.G.simTime || 0);
                ctx.savePrev(); ctx.tick++; accumulator -= step;
            }
        };
        function loop() {
            ctx.rafId = 0;
            if (ctx.state.disposed) return;
            if (!ctx.isActive()) {
                ctx.pauseForFocus();
                ctx.MusicEngine.setPaused(true);
                if (ctx.GalagaMusic) ctx.GalagaMusic.stop();
                return;
            }
            const dt = ctx.frameDelta();
            ctx.stepFrame(dt);
            syncGalagaMusic();
            ctx.MusicEngine.setPaused(ctx.G.st === 'PAUSED' || !ctx.isActive());
            ctx.renderFrame(dt);
            ctx.rafId = requestAnimationFrame(ctx.loop);
        }

        ctx.resize = resize;
        ctx.isChal = isChal;
        ctx.isMiniBossStage = isMiniBossStage;
        ctx.getBiomeForStage = GC.getBiomeForStage;
        ctx.advanceToNextStage = advanceToNextStage;
        ctx.startStage = startStage;
        ctx.resetRun = resetRun;
        ctx.updateExp = updateExp;
        ctx.update = update;
        ctx.startDailyChallenge = startDailyChallenge;
        ctx.checkDailyStreak = checkDailyStreak;
        ctx.updatePauseMenu = updatePauseMenu;
        ctx.activatePauseSelection = activatePauseSelection;
        ctx.updateSettingsMenu = updateSettingsMenu;
        ctx.showTitle = showTitle;
        ctx.showHSOverlay = showHSOverlay;
        ctx.handleName = handleName;
        ctx.isHS = isHS;
        ctx.loadHS = loadHS;
        ctx.submitHS = submitHS;
        ctx.pollGP = pollGP;
        ctx.mergeInput = mergeInput;
        ctx.onKey = onKey;
        ctx.onPauseKey = onPauseKey;
        ctx.titleAction = titleAction;
        ctx.onKeyUp = onKeyUp;
        ctx.savePrev = savePrev;
        ctx.loop = loop;
        ctx.setupTouch = setupTouch;
        ctx.isTouchDevice = function() { return isTouchDevice; };
    };
})();

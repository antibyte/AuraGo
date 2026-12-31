# Galaxa Deluxe

## Purpose

Classic arcade space shooter with campaign, modes, shop, relics and high scores.

## Ownership

- Files in `ui/js/desktop/apps/`: `galaxa-*.js`. Styles in `ui/css/`: `galaxa-deluxe.css`.
- `galaxa-*.js` implements Galaxa Deluxe, a modular Canvas 2D arcade shooter
  with procedural audio, biomed progression, parry/super combat, and persistent
  meta-progression. The title, settings and pause controls in
  `galaxa-render-stage.js` retain their canvas panels and expose translated
  native controls for visible action names. Keep keyboard focus, pointer/touch
  clicks and gamepad selection aligned with the same game actions; a short
  Escape must pause or resume without waiting for a simulation frame, and native
  pause actions must not also enter the game input path. Restore focus to the
  game or title action after leaving pause. Verify `TestGalaxaMenuKeyboardBrowser`,
  `TestGalaxaPauseControlsBrowser` and `TestGalaxaArcadeInputBrowser`.
- `galaxa-modes.js` - Game mode contracts (`gauntlet`, `hyperdrive`, `mirror`)
  and hooks (`modesOnRunStart`, `modesOnStageStart`, `modesShouldOpenShop`,
  `modesGetBaseMusicTheme`). Settings mode cycle reads/writes `settings.mode`.
  Achievements: `gauntlet_clear`, `hyper_survivor`, `mirror_master`.
- `galaxa-fx.js` retains capped particle/ring producers and `fxDrawBack`.
  Atlas explosions, impacts, shields and parries render through the common
  world renderer. Decorative effects precede `renderDangers`; HUD uses a
  fixed transform after camera shake. Do not restore removed overlay/ghost
  drawing passes or ordinary-hit hitstop. Respect particles, shake and
  reduced-motion settings.
- `galaxa-enemy-fx.js` owns the enemy-side FX (telegraph glints, feint/shuffle
  rings, rage auras, kill chains, hit pops, the muzzle charge bloom, the shy
  peek iris, the return-volley flare and the berserk flare) via
  `GC.createEnemyFx`, drawn between
  `fxDrawWorld` and `renderDangers` and ticked from `updateExp`. Keep its pools
  bounded by `GC.FX_CAPS` and clear them outside `PLAYING`/`STAGE_INTRO`.
- `galaxa-enemy-tactics.js` owns escort V-dives, Aegis Links, `flicker` mirage
  decoys, `martyr` beacons, `boomerang_shot`/`burst_orb` stepping, species hit
  marks, sniper lock-on reticles, dive intent chevrons, low-HP smoke and dive
  thrusters via `GC.createEnemyTactics`. Keep pools bounded by `GC.FX_CAPS` and
  clear them outside `PLAYING`/`STAGE_INTRO`.
- `galaxa-demo.js` - AI pilot and demo lifecycle; reactive combat AI (aim, fire,
  dodge, collect powerups), menu auto-tap for shop/evo, and game-over
  auto-restart loop. Attaches `ctx.startDemo()` and `ctx.updateDemo(dt)` via
  `GC.createDemo(ctx)`. Uses the `ctx.G.ai` input source merged in
  `galaxa-game.js` when `ctx.G.demoMode` is true.

## Local Contracts

- Galaxa modules attach to the shared `window.GalaxaCore` (GC) namespace and
  expose `GC.create<Name>(ctx)` factories that augment a per-instance `ctx`
  created via `Object.create(GC)` in `galaxa-deluxe.js`.
- Galaxa load order is defined under the `galaxa-deluxe` entry.
  `galaxa-constants.js` and `galaxa-tweens.js` must load before factory modules.
  Split modules (soft budget **≤1000 lines** per file): `galaxa-entities-{core,
  spawning, behaviors, combat, weapons}.js`, `galaxa-render-{effects, stage, hud,
  world}.js`, `galaxa-audio-{core, sfx, music}.js`, `galaxa-enemy-motion.js`,
  `galaxa-enemy-fx.js`, `galaxa-enemy-tactics.js`.
  Orchestrator glue stays in `galaxa-entities.js`, `galaxa-render.js`, and
  `galaxa-audio.js`.
- `galaxa-campaign.js` owns seeded run randomness, the pause-aware game
  scheduler, 30-stage sector waves and six sector-boss encounters. Classic,
  Mirror and Daily use `GC.getStagePlan`; Boss Rush uses those six bosses.
  Gauntlet remains twelve waves; Endless and Hyperdrive retain their spawners.
  Sector bosses use `sectorBoss` and three HP phases; legacy `boss` enemies
  remain formation commanders. Route all damage through `ctx.damageEnemy`
  and finalize sector-boss rewards/destruction once in `updateCampaign`.
- `galaxa-sprites.js` preloads and validates local `img/galaxa/atlas.json`
  and PNG sheets before the title screen. All atlas requests use the page's
  BuildVersion; fixed art revisions fail the resource server's version check.
  Verify with `node scripts/test-galaxa-assets.mjs`. Animation rectangles, durations,
  loops and anchors belong in that manifest; never restore inline pixel
  definitions or fixed frame counts. Collision geometry is independent of art.
  Asteroid animations opt into `blendFrames`; adjacent anchored frames, including
  the loop boundary, blend on one reusable scratch canvas without adding phases
  to the sprite cache. Preserve opacity and nearest-neighbor scaling. Verify
  `TestGalaxaAsteroidAnimationBrowser` for continuity, Reduced Motion and cleanup.
  Sprite canvases have a 768-entry cap. Asset failures expose localized retry.
- Galaxa background order is sector scenery, stars, planets, then gameplay/HUD.
  Planet frame blending uses one reusable logical-size canvas and preserves body
  opacity; dim the colors rather than the alpha so stars cannot show through.
  Keep the two-sheet limit and verify `TestGalaxaPlanetOcclusionBrowser`.
- `ctx.stepFrame` runs a fixed 60 Hz simulation independently of rendering.
  Use `ctx.scheduleGame`, not wall-clock timers, for combat transitions.
  `resetRun` resets the run generation and seeded RNG; delayed work cannot
  cross run/disposal boundaries. Desktop `isActive` gates all controls;
  focus loss pauses and releases held input. The 540x720 field fits the
  available viewport at DPR 1/2 without cropping; touch has Parry/Super buttons.
- New gameplay audio is synthesized. Dual-bus chains feed the master
  compressor: SFX go through `sfxTone` (4.5 kHz highshelf) with a dedicated
  `reverbBus -> reverbNode -> reverbGain -> sfxBus` return; music goes through
  `musicFilter` (dynamic lowpass) and `musicMidScoop` (1.9 kHz peaking dip)
  with an isolated `musicReverbBus -> musicReverbNode -> musicReverbGain ->
  musicBus` return reusing the 0.55 s stereo IR buffer. SFX keep a 32-voice
  priority cap, `ctx.sfxCooldown` throttling (64-key cap), cached noise, and
  scale-harmonized cues via `MusicEngine.getActiveScale()`; music keeps a
  40-voice cap, `opts.pitchDur`, optional ADSR (`sustain`/`decay`/`release`),
  optional vibrato LFO (`vibDepth`/`vibRate`), 6 distinct biome motifs
  (`scale`/`kickSteps`/`snareSteps`/`bassStyle`/`leadVib`), 8-bar phrasing,
  filtered-noise ambient layers, 120 ms lookahead and bar-boundary shimmer
  transitions. Keep `img/audio/galaga.mp3` unchanged for title and demo,
  sync its volume via `GalagaMusic.syncVolume()` (`vol * musicVol / 100`),
  and stop it before synthesized gameplay. Persist volume zero.
  Verify `scripts/test-galaxa-audio-system.mjs` and `TestGalaxaAudioSystem*`.
- Enemy movement visuals live in `galaxa-enemy-motion.js` with per-type presets
  in `GC.ENEMY_MOTION_FX` (pulse scale, dive trails, blink invisibility).
- Enemy-side effects live in `galaxa-enemy-fx.js` (`GC.createEnemyFx`, called from
  `galaxa-entities.js`): charge-up telegraph glints, feint/formation-shuffle blink
  rings, rage auras, rapid-kill lightning chains, per-hit impact pops, quantum
  phase-step rifts (`fxPhaseStep` + `fx.warp_rift`), shield-bee phalanx barrier
  ripples (`fxShieldGuardHit` + `fx.aegis_hex`), carrier launch-bay pulses
  (`fxCarrierDeploy`), kamikaze afterburner Mach cones (`fxAfterburnerSurge` +
  `fx.sonic_surge`), pincer launch links (`fxPincerCue`), non-lethal asteroid chip
  sparks (`fxAsteroidChip`), subtle formation weaver filaments, plus the
  smoldering crash-dive state (`SMOLDER`, tuned by `GC.SMOLDER`): hit enemies
  that tumble toward the player trailing smoke/embers and detonate after a seeded
  delay. It is
  drawn by `ctx.drawEnemyFxWorld(c)` between `fxDrawWorld` and `renderDangers`, and
  ticked by `ctx.updateEnemyFx(dt)` from `updateExp`. Pools are bounded by
  `GC.FX_CAPS` (`telegraph`, `enemyMarks`, `chain`, `smolder`, `dust`, `afterimage`, `charge`) via `ctx.settings.particles`,
  honour `ctx.settings.reducedMotion`/`prefers-reduced-motion`, and are cleared
  whenever the game leaves `PLAYING`/`STAGE_INTRO` so no mark freezes over menus.
- Attacker polish round (2026-11, second pass) adds the muzzle charge bloom
  (`drawMuzzleCharge` in `galaxa-enemy-fx.js`, tint from `GC.ENEMY_CHARGE_TINT`,
  cap `GC.FX_CAPS.*.charge`): every charging attacker grows a converging ring
  at its muzzle, and its progress is read from the live `e.shotWarning` against
  `e.shotWarnTotal`, so the tell can never drift away from the shot it warns
  about. Reduced motion keeps a static readiness dot instead of the bloom. The
  same round adds the shy peek iris (`fxShyPeek`), the return-volley flare
  (`fxVolleyReturn`), the berserk overdrive flare (`fxBerserkFlare`) and the
  mute-guarded `muzzleCharge`, `shyPeek`, `volleyReturn` and `berserkFlare`
  SFX. Tuning lives in `GC.MUZZLE_CHARGE`, `GC.FAKEOUT`, `GC.SHY`
  and `GC.BERSERK` in `galaxa-constants.js`.
- The quirk contracts are strict and are pinned by
  `scripts/test-galaxa-attacker-polish.mjs`: the "volley" quirk answers with
  exactly one shot (`e.volleySpent`), the "fakeout" quirk runs a longer tell
  than an ordinary shot (`GC.FAKEOUT.warningMult`) and displaces its muzzle,
  and the "shy" quirk never dives from the generic formation launcher - it
  peeks for `GC.SHY.noticeMs` first and only then commits.
- Enemy unpredictability (quirks, feints, squad/revenge/pincer dives, dive path
  profiles, species abilities) lives in `galaxa-entities-behaviors.js` with tuning in
  `galaxa-constants.js` (`GC.ENEMY_QUIRKS`, `GC.QUIRK_CHANCE`, `GC.FEINT`,
  `GC.SIDESTEP`, `GC.PINCER_DIVE`, `GC.SHIELD_GUARD`, `GC.CARRIER_DEPLOY`,
  `GC.SNIPER_REPOSITION`, `GC.KAMIKAZE_SURGE`, `GC.SQUAD_DIVE`, `GC.REVENGE_DIVE`,
  `GC.FORMATION_SHUFFLE`, `GC.DIVE_PATHS`, `GC.ATTACK_PATTERNS.cross_helix`).
  Quirks (`feint`, `fakeout`, `shy`, `volley`, `sidestep`, `berserk`) are assigned at both spawn sites through `ctx.assignEnemyQuirk` and are
  disabled on easy difficulty. The `FEINT` state aborts a dive and can never
  kill by body contact. Formation abilities (`shield_bee` guard, `carrier` live escort deploy, `sniper` post-shot glide, `sidestep` dodge) run only while `G.st === 'PLAYING'` so `STAGE_INTRO` formation geometry stays deterministic. Every gameplay decision must use the seeded `ctx.random`; only visual randomness may use
  `Math.random`, so fixed-step runs stay deterministic. Revenge dives are
  reported by `ctx.onEnemyKilled` from `registerKill`; rapid kills also spawn
  `ctx.fxKillChain`, and `damageEnemy` spawns the hit pop once per damage window.
- Weapon power-ups (rare/legendary): `rocket_launcher` / `mega_rocket` (homing
  salvo), `mine_layer` / `mega_mine_layer` (player mines via `ctx.pushPlayerMine`,
  cap `GC.PLAYER_MINE_MAX`), and instant `megabomb`. Mirror shots use
  `ctx.mirrorDuplicateBullets(fromIdx)` for rockets and normal fire. SFX:
  `rocketLaunch`, `rocketHit`, `mineDrop`, `mineExplode`, `megabomb`.
  `collectPU` tracks every pickup in `collectedPU` at entry for `power_collector`.
- `galaxa-enemy-tactics.js` owns the tactical enemy systems (`GC.createEnemyTactics`,
  loaded right after `galaxa-enemy-fx.js`, ticked from `updateExp`, cleared in
  `resetRun`/`startStage` and outside `PLAYING`/`STAGE_INTRO`, drawn via
  `ctx.drawEnemyTacticsWorld(c)` between `drawEnemyFxWorld` and `renderDangers`):
  escort V-formation dives and leader breaks (`GC.ESCORT_DIVE`), `shield_bee` Aegis
  Link conduits (`GC.AEGIS_LINK`), `flicker` mid-dive mirage decoys (`GC.FLICKER`),
  `martyr` delayed 4-bolt cross-bursts (`GC.MARTYR`), special bullet stepping
  (`boomerang_shot`, `burst_orb`), `boomerang`/`flank_cut` dive-path turn whips,
  species-specific hit marks, sniper lock-on reticle, dive intent chevrons,
  kamikaze surged cones, low-HP hull smoke, and attacker dive thruster plumes
  (`GC.ATTACKER_THRUST_COL`), all bounded by `GC.FX_CAPS` (`tactics`, `mirage`,
  `martyr`, `thruster`). Matching mute-guarded SFX: `escortLaunch`, `leaderBreak`,
  `mirageSplit`, `martyrWarn`, `martyrBurst`, `turnWhip`, `orbSplit`, `aegisLink`.
  Verify `scripts/test-galaxa-enemy-tactics.mjs` and `TestGalaxaEnemyTactics*`.
- Game mode logic lives in `galaxa-modes.js` (`GC.createModes(ctx)`): `gauntlet`
  (12 curated waves, no shop, 3 lives), `hyperdrive` (endless speed ramp +
  rotating modifiers; spawning/HP scaling matches `endless`), `mirror`
  (permanent horizontal mirror + 50% ghost damage; delayed enemy bullets mirror
  on spawn). Export `ctx.modesRestoreTimeScale()` for hitstop/slow-mo/continue/
  bullet-time recovery. Settings `mode` cycle plays `modeSelect` once via
  `GC.applySettingsInput`; daily challenge remains title hotkey `D`.
- Adaptive biome layers in `galaxa-adaptive-music.js` attach to the active base
  theme from `ctx.modesGetBaseMusicTheme`, not hardcoded `gameplay`; Stage 1
  initializes its ambient layer explicitly. `recompute()` unifies `baseTempo`,
  `combo`, `bossPhase`, `enemies` and `health` (resetting to neutral when
  `settings.adaptiveMusic` is false), and `updateMusicAtmosphere()` drives
  `ctx.setMusicFilter` for freeze, slow-mo, super charge, shop and pause.
- New Galaxa constants (biomes, super defs, parry tuning, explosion profiles)
  are added to `galaxa-constants.js`, not duplicated in game logic files.
- Galaxa visible UI strings use `galaxa.*` keys in all
  `ui/lang/desktop/*.json` files and must not rely on inline fallback text.
- Galaxa cancels RAF while
  inactive and restarts at most one loop on visibility/focus return.

### App theme bridge

- Galaxa remains excluded.

## Work Guidance

- Performance-sensitive Galaxa rendering respects the `ctx.settings.particles`
  setting (`low`/`medium`/`high`); particle/trail caps must scale accordingly.
- Galaxa audio uses Web Audio API synthesis only (no sample files). New SFX
  must check `ctx.G.muted` and respect `ctx.G.vol`.
- Juice pass (2026-08): `shootTyped`, `puCollectRarity`, `weaponArm`,
  `bossKillFanfare`, `megaComboStinger`, `stageClearFanfare`, plus
  `fxMuzzleSparks` / `fxBossKillSetPiece` / `fxMegaCombo` /
  `fxStageClearSetPiece`; signature FX honor `FX_CAPS` and
  `prefers-reduced-motion`.
- Combat-juice pack (2026-09) adds `superReady` / `heartbeat` / `multiKill`
  SFX (mute-guarded) plus a shimmer layer on `respawn`; `FX_SUPER_READY_DUR`,
  `FX_LASTLIFE_INTERVAL`, `FX_MULTIKILL_WINDOW/COUNT/HITSTOP` constants live in
  `galaxa-constants.js`.   `registerKill(x, y)` tracks the
  `multiKillCount`/`multiKillWindow` cluster and fires `fxMultiKill` once per
  cluster; `superReadyFired` (reset in `startSuper` and below 100 % meter)
  gates the one-shot super-ready cue in `updateFX`. Menu states (SHOP, evo
  choice) tick `updateFX` so leftover gameplay FX decay instead of freezing
  as artifacts over the menu panels.
- Enemy-behaviour pass (2026-10) and polish passes (2026-11) add `feintWhistle`,
  `squadDive`, `rageGrowl`, `shuffleRumble`, `smolderIgnite`, `smolderBlast`,
  `phaseShift`, `shieldGuard`, `carrierDeploy`, `sniperCharge`, `afterburner`,
  `helixShot`, `asteroidHit`, `asteroidShatter`, `muzzleCharge`, `shyPeek`,
  `volleyReturn` and `berserkFlare` SFX (mute-guarded), three
  eager 12-frame non-expansion FX sheets (`fx-warp-rift.webp`,
  `fx-aegis-hex.webp`, `fx-sonic-surge.webp` -> `fx.warp_rift`, `fx.aegis_hex`,
  `fx.sonic_surge`), plus the `galaxa-enemy-fx.js` effects
  and the quirk tables listed above. Keep quirk rolls, dive-path picks and
  squad/revenge/smolder selection on the seeded `ctx.random` (only the particle
  seeds may use `Math.random`, because particles never enter the simulation
  signature); smolder divers steer toward the player and detonate centrally in
  `smolderDetonate`. New enemy FX belongs in
  `galaxa-enemy-fx.js`, not in `galaxa-fx.js` (which is near the line budget).
- Galaxa canvas resource caches (`cachedRadialGradient`, `spriteAtlasCache`,
  `ensureNebulaCanvas`) must be reused; see
  `ui/desktop_runtime_performance_test.go` for enforced markers.

## Verification

- Arcade acceptance: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run
  'Galaxa|AdaptiveMusic' -count=1`; the 30-minute real-time browser run also
  needs `AURAGO_GALAXA_SOAK_SECONDS=1800` and Go `-timeout 35m`.
  `AURAGO_BROWSER_ARTIFACT_DIR` optionally saves screenshots/audio/metrics.
- `go test ./ui/ -run 'LineBudget|GalaxaMode|DesktopAppAssets|AdaptiveMusic'`
- `go test ./ui/ -run TestGalaxaDeluxeCachesCanvasResources`

## Child DOX Index

None.

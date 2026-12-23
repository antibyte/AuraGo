package ui

import (
	"encoding/binary"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

func TestThreeDeeThemeLoadsLocalDracoRobotAssets(t *testing.T) {
	t.Parallel()

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")

	for _, marker := range []string{
		`/js/vendor/GLTFLoader.min.js`,
		`/js/vendor/DRACOLoader.min.js`,
		`/js/vendor/three.min.js`,
	} {
		if !strings.Contains(effects, marker) {
			t.Fatalf("theme effect loader must lazy-load local ThreeDee robot dependency %q", marker)
		}
	}
	if strings.Index(effects, `/js/vendor/three.min.js`) > strings.Index(effects, `/js/vendor/GLTFLoader.min.js`) {
		t.Fatal("GLTFLoader must load after three.min.js")
	}
	if strings.Index(effects, `/js/vendor/GLTFLoader.min.js`) > strings.Index(effects, `/js/vendor/DRACOLoader.min.js`) {
		t.Fatal("DRACOLoader must load after GLTFLoader")
	}
	for _, asset := range []string{
		"3d/chat-threedee/v1/robot-white.glb",
		"3d/chat-threedee/v1/robot-red.glb",
		"js/vendor/GLTFLoader.min.js",
		"js/vendor/DRACOLoader.min.js",
		"js/vendor/draco/draco_wasm_wrapper.js",
		"js/vendor/draco/draco_decoder.wasm",
	} {
		if _, err := Content.ReadFile(asset); err != nil {
			t.Fatalf("ThreeDee robot asset %s must be embedded: %v", asset, err)
		}
	}

	for _, marker := range []string{
		"new THREE.GLTFLoader()",
		"new THREE.DRACOLoader()",
		"setDecoderPath('/js/vendor/draco/')",
		"loader.setDRACOLoader(dracoLoader)",
		"const ROBOT_WHITE_MODEL_URL = '/3d/chat-threedee/v1/robot-white.glb';",
		"const ROBOT_RED_MODEL_URL = '/3d/chat-threedee/v1/robot-red.glb';",
		"loader.load(url, onLoad, undefined, onError);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js must use local DRACO GLB loading marker %q", marker)
		}
	}
	if strings.Contains(shader, "https://") || strings.Contains(shader, "unpkg.com") || strings.Contains(shader, "cdn.jsdelivr") {
		t.Fatal("ThreeDee robot loader must not depend on remote libraries or assets")
	}
}

// Phones, reduced motion and browsers without WebGL see a still picture of the duel instead of the scene.
func TestThreeDeeStillPicturesReplaceTheScene(t *testing.T) {
	t.Parallel()

	css := readDesktopAssetText(t, "css/chat-themes.css")
	for _, still := range []string{"poster.webp", "poster-medium.webp", "poster-portrait.webp"} {
		path := "3d/chat-threedee/v1/" + still
		if !strings.Contains(css, "url('/"+path+"?v=") {
			t.Errorf("the ThreeDee page background must show %s", path)
		}
		if _, err := Content.ReadFile(path); err != nil {
			t.Errorf("still picture missing: %v", err)
		}
	}
}

// Drawing before the robots and shader programs are ready froze the chat for several seconds on theme start.
func TestThreeDeeStageWaitsForRobotsAndShaders(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	wait := strings.Index(shader, "realTime - startedAt < STAGE_ROBOT_WAIT) return;")
	prepare := strings.LastIndex(shader, "stage.prepare()")
	draw := strings.LastIndex(shader, "stage.render(stageFrame);")
	if wait < 0 || prepare < wait || draw < prepare {
		t.Fatalf("the stage must wait for robots (%d), then prepare shaders (%d), then draw (%d)", wait, prepare, draw)
	}
	if !strings.Contains(shader, "stage.compile()") {
		t.Fatal("the stage must start its shader builds in parallel")
	}
}

func TestThreeDeeRobotAssetsUseDracoCompression(t *testing.T) {
	t.Parallel()

	for _, asset := range []string{
		"3d/chat-threedee/v1/robot-white.glb",
		"3d/chat-threedee/v1/robot-red.glb",
	} {
		data, err := Content.ReadFile(asset)
		if err != nil {
			t.Fatalf("ThreeDee robot asset %s must be embedded: %v", asset, err)
		}
		jsonChunk := readGLBJSONChunk(t, asset, data)
		if !strings.Contains(jsonChunk, `"KHR_draco_mesh_compression"`) {
			t.Fatalf("ThreeDee robot asset %s must use KHR_draco_mesh_compression", asset)
		}
	}
}

func TestThreeDeeRobotUsesWavePhysicsAndBoundaryBounce(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"robotVelocity",
		"robotBounds",
		"loadFloatingRobot",
		"normalizeFloatingRobot",
		"sampleSurfaceNormal",
		"updateFloatingRobot",
		"bounceFloatingRobotWithinBounds",
		"heightAt(robotState.x, robotState.z, t, sampleOptions)",
		"surface.position.z",
		"robotGroup.position.lerp",
		"targetQuaternion.slerp",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot wave physics marker %q", marker)
		}
	}
}

func TestThreeDeeRobotsDuelWithEnergyProjectiles(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const ROBOT_DUEL_DISTANCE =",
		"const ROBOT_DUEL_COOLDOWN =",
		"const energyProjectiles = [];",
		"function createRobotConfig",
		"function loadRobotAsset",
		"function updateRobotDuel",
		"function spawnEnergyProjectile",
		"function updateEnergyProjectiles",
		"flashImpactLight",
		"energyProjectile",
		"spawnEnergyExplosion(",
		"cameraShake = Math.max(cameraShake",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot duel marker %q", marker)
		}
	}
}

func TestThreeDeeRobotsRequireCloseRangeAndReactToHits(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	if distance := extractJSConstFloat(t, shader, "ROBOT_DUEL_DISTANCE"); distance > 4.2 {
		t.Fatalf("ROBOT_DUEL_DISTANCE should require close robot range, got %.2f", distance)
	}
	if redScale := extractJSConstFloat(t, shader, "ROBOT_RED_TARGET_SIZE"); redScale <= 1.45 {
		t.Fatalf("ROBOT_RED_TARGET_SIZE should make red robot larger than blue, got %.2f", redScale)
	}

	for _, marker := range []string{
		"const ROBOT_HIT_RECOIL =",
		"function applyRobotHitRecoil",
		"target.velocity.x += recoil.x * ROBOT_HIT_RECOIL",
		"target.state.hitFlash",
		"target.state.hits",
		// the flames come from the nozzle bones of the rig, drawn by jets.js
		"window.AuraThreeDeeStage.createJets({",
		"nozzles: bot.rig.jets",
		"function updateRobotJets(bot, dt, t)",
		"bot.jets.update(dt, view);",
		"function spawnEnergyExplosion",
		"kind: 'energyImpactCore'",
		"emitSparks('energyImpactSpark'",
		"kind: 'energyImpactRing'",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing close duel/hit reaction marker %q", marker)
		}
	}
}

func TestThreeDeeSuperweaponHitsSpawnRobotSmokeAndDebris(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const ROBOT_SUPER_DAMAGE_SMOKE_DURATION =",
		"const ROBOT_SUPER_DAMAGE_SMOKE_INTERVAL =",
		"const ROBOT_SUPER_DAMAGE_DEBRIS_MIN =",
		"smokeUntil: -999",
		"lastDamageSmokeAt: -999",
		"function spawnRobotDamageDebris(target, damage)",
		"kind: 'robotDebrisShard'",
		"fireEmit('smoke', _firePoint, 0.3, 1.6, 0.35);",
		"function updateRobotDamageSmoke(t)",
		"target.state.smokeUntil = Math.max(target.state.smokeUntil || -999, globalTime + ROBOT_SUPER_DAMAGE_SMOKE_DURATION);",
		"spawnRobotDamageDebris(target, damage);",
		"if (isSuper) {",
		"updateRobotDamageSmoke(t);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing superweapon smoke/debris marker %q", marker)
		}
	}
}

func TestThreeDeeRobotHitsCreateMeshDentsAndScorchMarks(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"function robotAimPoint",
		"function resolveRobotDamageImpact",
		"function intersectRobotDamageBox",
		"function applyRobotDamage",
		"target.damage.add(damage, isSuper);",
		"const targetPosition = robotAimPoint(target);",
		"const targetPosition = robotAimPoint(projectile.target);",
		"const damage = resolveRobotDamageImpact(target, impactPosition, impactDirection);",
		"applyRobotDamage(target, impactPosition, recoil, isSuper);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot damage marker %q", marker)
		}
	}
	// the dents and scorch marks of the skinned models are bounded uniforms in robot-damage.js
	damage := readDesktopAssetText(t, "js/chat/threedee/robot-damage.js")
	for _, marker := range []string{
		"export const DAMAGE_MARKS =",
		"const DENT_RADIUS =",
		"const DENT_DEPTH =",
		"const DENT_MAX =",
		"dir.w = Math.min(DENT_MAX / unit, dir.w + depth * 0.45);",
		"next = (next + 1) % DAMAGE_MARKS;",
	} {
		if !strings.Contains(damage, marker) {
			t.Fatalf("robot-damage.js missing robot damage marker %q", marker)
		}
	}

	if strings.Contains(shader, "const scorch = new THREE.Sprite") ||
		strings.Contains(shader, "new THREE.SpriteMaterial({\n                map: texture,") {
		t.Fatal("robot scorch marks should be surface-aligned decals, not camera-facing sprites")
	}
}

func TestThreeDeeRobotsLiftAndDampenMatrixWaves(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const ROBOT_FLIGHT_MIN_INTERVAL =",
		"const ROBOT_FLIGHT_MAX_INTERVAL =",
		"const ROBOT_FLIGHT_DURATION =",
		"const ROBOT_FLIGHT_HEIGHT =",
		"const ROBOT_FLIGHT_MAX_HEIGHT =",
		"const ROBOT_WAVE_DAMPING_HEIGHT =",
		"flightLift",
		"nextFlightAt",
		"function scheduleNextRobotFlight",
		"function updateRobotFlight",
		"robotWaveInfluenceForFlightHeight",
		"height += hoverDepression * flightWaveInfluence",
		"waterY * flightWaveInfluence",
		"normal.lerp(bot.up, 1 - flightWaveInfluence).normalize()",
		"bot.thrusterLight.intensity = 1.4 + (bot.state.flightLift || 0) * 0.9",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot flight/wave damping marker %q", marker)
		}
	}
}

func TestThreeDeeRobotFlightsUseRandomHighAltitude(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	baseHeight := extractJSConstFloat(t, shader, "ROBOT_FLIGHT_HEIGHT")
	maxHeight := extractJSConstFloat(t, shader, "ROBOT_FLIGHT_MAX_HEIGHT")
	if maxHeight < baseHeight*2.6 {
		t.Fatalf("robot max flight height should be much higher than the base height, got base %.2f max %.2f", baseHeight, maxHeight)
	}
	for _, marker := range []string{
		"const flightHeightRange = ROBOT_FLIGHT_MAX_HEIGHT - ROBOT_FLIGHT_HEIGHT;",
		"state.flightPeak = ROBOT_FLIGHT_HEIGHT + Math.random() * flightHeightRange;",
		"state.flightPeak *= bot.id === 'red' ? 1.08 : 0.96;",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing random high flight marker %q", marker)
		}
	}
}

func TestThreeDeeWhiteRobotRisesFasterAndFlightsAreHigher(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	if maxHeight := extractJSConstFloat(t, shader, "ROBOT_FLIGHT_MAX_HEIGHT"); maxHeight < 3.65 {
		t.Fatalf("robot max flight height should be raised slightly, got %.2f", maxHeight)
	}
	whiteRise := extractJSConstFloat(t, shader, "ROBOT_WHITE_FLIGHT_RISE_SPEED")
	redRise := extractJSConstFloat(t, shader, "ROBOT_RED_FLIGHT_RISE_SPEED")
	if whiteRise <= redRise {
		t.Fatalf("white robot should rise faster than red robot, got white %.2f red %.2f", whiteRise, redRise)
	}

	for _, marker := range []string{
		"const ROBOT_WHITE_FLIGHT_RISE_SPEED =",
		"const ROBOT_RED_FLIGHT_RISE_SPEED =",
		"function robotFlightRiseProgress",
		"const riseSpeed = bot && bot.id === 'blue'",
		"? ROBOT_WHITE_FLIGHT_RISE_SPEED",
		": ROBOT_RED_FLIGHT_RISE_SPEED;",
		"return progress < 0.5 ? Math.min(0.5, progress * riseSpeed) : progress;",
		"const riseProgress = robotFlightRiseProgress(bot, progress);",
		"const rise = Math.sin(riseProgress * Math.PI);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing white faster flight marker %q", marker)
		}
	}
}

func TestThreeDeeRobotsDodgeApproachingSuperweaponsWorseAfterHits(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	baseRange := extractJSConstFloat(t, shader, "ROBOT_SUPERWEAPON_EVASION_RANGE")
	minRange := extractJSConstFloat(t, shader, "ROBOT_SUPERWEAPON_EVASION_MIN_RANGE")
	if minRange >= baseRange {
		t.Fatalf("damaged robots should detect superweapons later: min %.2f base %.2f", minRange, baseRange)
	}

	for _, marker := range []string{
		"const ROBOT_SUPERWEAPON_EVASION_RANGE =",
		"const ROBOT_SUPERWEAPON_EVASION_MIN_RANGE =",
		"const ROBOT_SUPERWEAPON_EVASION_HIT_PENALTY =",
		"evasionUntil: -999",
		"evasionVector: new THREE.Vector2(0, 0)",
		"evasionThreat: null",
		"function robotSuperweaponDetectionRange",
		"Math.max(ROBOT_SUPERWEAPON_EVASION_MIN_RANGE",
		"const hitPenalty = hits * ROBOT_SUPERWEAPON_EVASION_HIT_PENALTY * hitPenaltyScale;",
		"function projectileClosingSpeedToRobot",
		"projectile.direction.dot(toRobot)",
		"projectile.velocity3D.dot(toRobot)",
		"function tryRobotSuperweaponEvasion",
		"if (!projectile.isSuper || projectile.target !== bot)",
		"const detectionRange = robotSuperweaponDetectionRange(bot, projectile);",
		"if (distance > detectionRange || closingSpeed <= ROBOT_SUPERWEAPON_EVASION_MIN_CLOSING_SPEED)",
		"state.evasionUntil = t + ROBOT_SUPERWEAPON_EVASION_DURATION",
		"state.evasionThreat = projectile",
		"state.evasionVector.set(sideX, sideZ).normalize();",
		"state.flightStartedAt = t - ROBOT_SUPERWEAPON_EVASION_FLIGHT_PHASE",
		"state.flightPeak = Math.max(state.flightPeak || 0, ROBOT_SUPERWEAPON_EVASION_FLIGHT_HEIGHT);",
		"bot.state.pendingThrusterRipple = Math.max(bot.state.pendingThrusterRipple || 0, 1.18);",
		"tryRobotSuperweaponEvasion(projectile, t);",
		"if (bot.state.evasionUntil > t)",
		"bot.velocity.x += bot.state.evasionVector.x * ROBOT_SUPERWEAPON_EVASION_FORCE * dt",
		"bot.velocity.y += bot.state.evasionVector.y * ROBOT_SUPERWEAPON_EVASION_FORCE * dt",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot superweapon evasion marker %q", marker)
		}
	}
}

func TestThreeDeeWhiteRobotDetectsFastRedRocketsEarlier(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	bonus := extractJSConstFloat(t, shader, "ROBOT_WHITE_ROCKET_EVASION_BONUS")
	if bonus < 2.0 {
		t.Fatalf("white robot rocket detection bonus should be clearly visible, got %.2f", bonus)
	}
	if bonus > 3.4 {
		t.Fatalf("white robot rocket detection bonus should stay a small balance edge, got %.2f", bonus)
	}

	for _, marker := range []string{
		"const ROBOT_WHITE_ROCKET_EVASION_BONUS =",
		"function robotSuperweaponDetectionRange(bot, projectile)",
		"projectile.superType === 'rocket' && bot.id === 'blue'",
		"const rocketBonus =",
		"ROBOT_SUPERWEAPON_EVASION_RANGE + rocketBonus - hitPenalty",
		"const detectionRange = robotSuperweaponDetectionRange(bot, projectile);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing white robot rocket detection marker %q", marker)
		}
	}
}

func TestThreeDeeWhiteRobotDetectionFallsOffSlowerAfterHits(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	scale := extractJSConstFloat(t, shader, "ROBOT_WHITE_EVASION_HIT_PENALTY_SCALE")
	if scale <= 0 || scale >= 0.72 {
		t.Fatalf("white robot hit penalty scale should soften detection falloff without removing it, got %.2f", scale)
	}

	for _, marker := range []string{
		"const ROBOT_WHITE_EVASION_HIT_PENALTY_SCALE =",
		"const hitPenaltyScale = bot && bot.id === 'blue'",
		"? ROBOT_WHITE_EVASION_HIT_PENALTY_SCALE",
		": 1;",
		"const hitPenalty = hits * ROBOT_SUPERWEAPON_EVASION_HIT_PENALTY * hitPenaltyScale;",
		"ROBOT_SUPERWEAPON_EVASION_RANGE + rocketBonus - hitPenalty",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing white robot softened hit falloff marker %q", marker)
		}
	}
}

func TestThreeDeeRedRocketUsesSluggishTargetCorrection(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	if maxTurn := extractJSConstFloat(t, shader, "ROBOT_RED_ROCKET_MAX_TURN_STEP"); maxTurn > 0.18 {
		t.Fatalf("red rocket turn correction should stay sluggish, got max turn %.2f", maxTurn)
	}
	if turnRate := extractJSConstFloat(t, shader, "ROBOT_RED_ROCKET_TURN_RATE"); turnRate > 1.6 {
		t.Fatalf("red rocket turn rate should be much lower than the old aggressive homing, got %.2f", turnRate)
	}

	for _, marker := range []string{
		"const ROBOT_RED_ROCKET_TURN_RATE =",
		"const ROBOT_RED_ROCKET_MAX_TURN_STEP =",
		"const ROBOT_RED_ROCKET_ACCELERATION =",
		"const ROBOT_RED_ROCKET_MAX_SPEED =",
		"function updateRedRocketGuidance",
		"const targetDirection = toTarget.normalize();",
		"const correction = clamp(dt * ROBOT_RED_ROCKET_TURN_RATE, 0, ROBOT_RED_ROCKET_MAX_TURN_STEP);",
		"projectile.direction.lerp(targetDirection, correction).normalize();",
		"projectile.currentSpeed = Math.min(ROBOT_RED_ROCKET_MAX_SPEED, projectile.currentSpeed + dt * ROBOT_RED_ROCKET_ACCELERATION);",
		"updateRedRocketGuidance(projectile, dt);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing sluggish red rocket marker %q", marker)
		}
	}
	if strings.Contains(shader, "projectile.direction.lerp(toTarget.normalize(), clamp(dt * 5.5, 0, 0.65)).normalize();") {
		t.Fatal("red rocket must not use the old aggressive homing correction")
	}
}

func TestThreeDeeRobotThrustersUseUndersideOffsetsAndFadingRipples(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const ROBOT_THRUSTER_RIPPLE_LIFETIME =",
		"const ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT =",
		"const ROBOT_THRUSTER_RIPPLE_WIDTH =",
		"const MAX_ROBOT_THRUSTER_RIPPLES =",
		"const robotThrusterRipples = [];",
		"function addRobotThrusterRipple",
		"function updateRobotThrusterRipples",
		"function robotThrusterRippleHeightAt",
		"lastThrusterRippleAt: -999",
		"thrusterRipplePrimed: false",
		"flightWasActive: false",
		"const ignoreRobotOwner = options && options.ignoreRobotOwner;",
		"const hoverDepression = -0.2 * Math.exp",
		"height += hoverDepression * flightWaveInfluence;",
		"if (ignoreRobotOwner && botOwner === ignoreRobotOwner) continue;",
		"height += robotThrusterRippleHeightAt(x, z, t, ignoreRobotOwner);",
		"if (ignoreOwner && ripple.owner === ignoreOwner) continue;",
		"const sampleOptions = bot && bot.id ? { ignoreRobotOwner: bot.id, ignoreRobotFeedbackWaves: true } : { ignoreRobotFeedbackWaves: true };",
		"updateRobotThrusterRipples(t);",
		"nozzles: bot.rig.jets",
		"const owner = bot.id || 'robot';",
		"owner,",
		"activeForRobot >= ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT",
		"const rippleScale = strengthScale == null ? 1 : clamp(strengthScale, 0.35, 1.35);",
		"addRobotThrusterRipple(bot, t, pendingThrusterRipple);",
		"const ridge = Math.exp(-(delta * delta) / ROBOT_THRUSTER_RIPPLE_WIDTH);",
		"const trailingWake = Math.exp(-(wakeDelta * wakeDelta) / (ROBOT_THRUSTER_RIPPLE_WIDTH * 1.8));",
		"const rippleAttack = smoothstep",
		"const rippleRelease = 1 - smoothstep",
		"const rippleFade = rippleAttack * rippleRelease * rippleRelease",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing thruster underside/ripple marker %q", marker)
		}
	}
	if strings.Contains(shader, "const hoverRipple = Math.sin(distToRobot * 6.8 - t * 11.5)") {
		t.Fatal("thruster ripple must not be a continuous phase-resetting heightAt sine wave")
	}
	if strings.Contains(shader, "nextThrusterRippleAt") {
		t.Fatal("thruster ripples must be event-driven, not periodically rescheduled")
	}
	if strings.Contains(shader, "Math.cos(delta") {
		t.Fatal("thruster ripple must not use a cosine carrier that aliases on the matrix grid")
	}
}

func TestThreeDeeWaveRenderingUsesSmoothFrameCadence(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const DEFAULT_FRAME_INTERVAL = 1000 / 60;",
		"const elapsed = lastFrame > 0 ? (time - lastFrame) : DEFAULT_FRAME_INTERVAL;",
		// the water is drawn by the stage: every frame hands it the state of the waves, no interval, no toggle
		"stageFrame.water = fillWaterFrame(t);",
		"stage.render(stageFrame);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing smooth wave frame cadence marker %q", marker)
		}
	}
	if strings.Contains(shader, "const FRAME_INTERVAL = 1000 / 30;") {
		t.Fatal("ThreeDee waves must not be capped to 30 FPS")
	}
	if strings.Contains(shader, "time - lastFrame <") {
		t.Fatal("ThreeDee waves should not manually skip requestAnimationFrame ticks")
	}
	if strings.Contains(shader, "NORMAL_RECOMPUTE_INTERVAL") || strings.Contains(shader, "normalFrameToggle %") {
		t.Fatal("the water should follow every visible wave frame to avoid lighting jumps")
	}
}

func TestThreeDeeRobotThrusterRipplesStaySparse(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	lifetime := extractJSConstFloat(t, shader, "ROBOT_THRUSTER_RIPPLE_LIFETIME")
	if minGap := extractJSConstFloat(t, shader, "ROBOT_THRUSTER_RIPPLE_MIN_GAP"); minGap < lifetime {
		t.Fatalf("thruster ripple minimum gap should avoid dense ripple stacks, got %.2f", minGap)
	}
	if maxActive := extractJSConstFloat(t, shader, "ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT"); maxActive > 1 {
		t.Fatalf("thruster ripples should stay sparse per robot, got max %.0f", maxActive)
	}
	if maxRipples := extractJSConstFloat(t, shader, "MAX_ROBOT_THRUSTER_RIPPLES"); maxRipples > 6 {
		t.Fatalf("global thruster ripple pool should stay small enough to avoid jitter, got %.0f", maxRipples)
	}
	for _, marker := range []string{
		"t - lastRippleAt < ROBOT_THRUSTER_RIPPLE_MIN_GAP",
		"pendingThrusterRipple = Math.max(pendingThrusterRipple, 1)",
		"pendingThrusterRipple = Math.max(pendingThrusterRipple, 0.78)",
		"bot.state.flightWasActive = isFlightActive;",
		"updateFloatingRobot(dt, t);",
		"updateSurface(t);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing sparse event-driven ripple marker %q", marker)
		}
	}
	if strings.Contains(shader, "ROBOT_THRUSTER_RIPPLE_INTERVAL") {
		t.Fatal("thruster ripple interval scheduler should not exist")
	}
	if strings.Contains(shader, "ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT = 2") {
		t.Fatal("two active thruster ripples per robot can visually jump between overlapping fronts")
	}
}

func TestThreeDeeRobotSamplingIgnoresFeedbackWaves(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"const ignoreRobotFeedbackWaves = options && options.ignoreRobotFeedbackWaves;",
		"if (!ignoreRobotFeedbackWaves && robotState) {",
		"if (!ignoreRobotFeedbackWaves) {",
		"height += robotThrusterRippleHeightAt(x, z, t, ignoreRobotOwner);",
		"const sampleOptions = bot && bot.id ? { ignoreRobotOwner: bot.id, ignoreRobotFeedbackWaves: true } : { ignoreRobotFeedbackWaves: true };",
		"const sampledWaterY = bot.id === 'blue' ? heightAt(robotState.x, robotState.z, t, sampleOptions) : heightAt(bot.state.x, bot.state.z, t, sampleOptions);",
		"bot.state.visualWaterY",
		"const normal = sampleSurfaceNormal(bot.state.x, bot.state.z, t, bot, sampleOptions);",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing robot feedback damping marker %q", marker)
		}
	}
	if strings.Contains(shader, "sampleSurfaceNormal(bot.state.x, bot.state.z, t, bot);") {
		t.Fatal("robot normal sampling should receive feedback-free sample options")
	}
}

func TestThreeDeeThemeDisposesSceneWhenInactive(t *testing.T) {
	t.Parallel()

	shader := readDesktopAssetText(t, "js/chat/threedee-shader.js")
	for _, marker := range []string{
		"let sceneGeneration = 0;",
		"function clearPools()",
		"if (scene) scene.remove(s);",
		"if (s && s.material && typeof s.material.dispose === 'function') s.material.dispose();",
		"if (scene) scene.remove(m);",
		"if (m && m.material && typeof m.material.dispose === 'function') m.material.dispose();",
		"function disposeThreeDeeScene()",
		"disposeThreeObject(scene);",
		"renderer.dispose();",
		"renderer.forceContextLoss",
		"canvas.remove();",
		"const loadGeneration = sceneGeneration;",
		"loadGeneration !== sceneGeneration",
		"disposeThreeObject(model);",
		"disposeRobotLoader(bot, dracoLoader);",
		"stop();",
		"disposeThreeDeeScene();",
	} {
		if !strings.Contains(shader, marker) {
			t.Fatalf("threedee-shader.js missing theme-exit disposal marker %q", marker)
		}
	}
}

func readGLBJSONChunk(t *testing.T, asset string, data []byte) string {
	t.Helper()

	if len(data) < 20 {
		t.Fatalf("ThreeDee robot asset %s is too small to be a GLB", asset)
	}
	if string(data[:4]) != "glTF" {
		t.Fatalf("ThreeDee robot asset %s has invalid GLB magic", asset)
	}
	jsonLen := int(binary.LittleEndian.Uint32(data[12:16]))
	if string(data[16:20]) != "JSON" {
		t.Fatalf("ThreeDee robot asset %s first GLB chunk is not JSON", asset)
	}
	if 20+jsonLen > len(data) {
		t.Fatalf("ThreeDee robot asset %s has truncated GLB JSON chunk", asset)
	}
	return strings.TrimRight(string(data[20:20+jsonLen]), "\x00 ")
}

func extractJSConstFloat(t *testing.T, source, name string) float64 {
	t.Helper()

	re := regexp.MustCompile(`const\s+` + regexp.QuoteMeta(name) + `\s*=\s*([0-9]+(?:\.[0-9]+)?)`)
	match := re.FindStringSubmatch(source)
	if len(match) != 2 {
		t.Fatalf("missing numeric JS const %s", name)
	}
	value, err := strconv.ParseFloat(match[1], 64)
	if err != nil {
		t.Fatalf("invalid numeric JS const %s=%q: %v", name, match[1], err)
	}
	return value
}

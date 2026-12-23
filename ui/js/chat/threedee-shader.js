(function () {
    'use strict';

    let canvas, renderer, scene, camera;
    // the stage bundle (window.AuraThreeDeeStage) owns the passes, the camera rig, the director and the sounds
    let stage = null;
    let cameraRig = null;
    let director = null;
    let command = null;
    let sceneEvents = null;
    let contextLost = false;
    let restoreTried = false;
    let stageFailed = false;
    let pausedAt = 0;
    let directorGap = 0;
    let resizeTimer = 0;
    let repairUntil = -999;
    const directorSafe = { safe: false };
    const duelPass = { attacker: null, startedAt: 0, until: 0, nextAt: 8, turn: 0 };
    const cameraTargets = [
        { x: 0, y: 0, z: 0, radius: 0.5, height: 1.45, active: false },
        { x: 0, y: 0, z: 0, radius: 0.6, height: 1.62, active: false }
    ];
    const stageMood = { aspect: 0, tanH: 1, tanV: 0.4, camera: null, waterY: -2.55 };
    const stageFrame = { t: 0, dt: 0, frameMs: 16.7, planeY: -2.55, mood: stageMood, water: null, reflectionHidden: [null, null] };
    // what the water passes mirror of heightAt(); filled once per picture by fillWaterFrame()
    const waterFrame = {
        time: 0, impulses: null, ripples: null, bots: null, swell: 0, waveInfluence: null, heightAt: null,
        weights: { text: 0, mouse: 0, colour: 0, vortex: 0 },
        mouse: { x: 0, z: 0, active: false, down: false },
        textMask: { data: null, width: 0, height: 0 }, glowMask: { data: null, width: 0, height: 0 }, textSample: null, letters: null, textElapsed: 0,
        textRelief: 0, textArea: { width: 0, depth: 0, centreZ: 0 }
    };
    // mode colours over the water, one RGBA per point of the tint grid of the stage
    let tintData = null;
    let tinted = false;
    let animationId = null;
    let active = false;
    let sceneGeneration = 0;
    let lastFrame = 0;
    let globalTime = 0;
    // grid space of the water: parent of mines and slicks, its y is the calm water level
    let surface;
    // slicks have their own group so that the mirror pass can leave them out
    let slickLayer;
    let warm = null;
    let startedAt = 0;
    const STAGE_ROBOT_WAIT = 20;    // seconds
    let nextImpulseAt = 0;
    const impulses = [];

    let currentMode = 0;
    let previousMode = -1;
    let modeStartTime = 0;
    let previousModeStartTime = 0;
    let modeTransitionStart = 0;
    const MODE_DURATION = 18;
    const MODE_FADE = 2;
    const MODE_COUNT = 5;
    const COLOR_PATTERN_DURATION = 4;
    const COLOR_PATTERN_FADE = 1.4;

    // bolts, shots and sparks of the stage bundle, one batch each
    let fx = null;
    const fxView = { time: 0, camera: null, waterY: -2.55 };
    // size of the relief on the water, fitted between the robots by fitTextRelief
    let textWorldWidth = 9.0;
    let textWorldDepth = 24.0;
    const textFraming = { aspect: 0, raise: 0, back: 0 };
    let smokeTexture;
    const spheres = [];
    const sprites = [];
    const fogPlanes = [];
    const impactLights = [];
    const MAX_IMPACT_LIGHTS = 4;
    const MAX_EFFECT_SPRITES = 240;
    const shockwaves = [];
    let cameraShake = 0;

    const spritePool = [];
    const shockwavePool = [];

    function flashImpactLight(position, color, intensity, distance, life) {
        if (!scene || !impactLights.length) return;
        // Keep the light count constant: Three.js compiles shaders for each count.
        let slot = impactLights[0];
        for (const candidate of impactLights) {
            if (candidate.life < slot.life) slot = candidate;
        }
        slot.light.position.copy(position);
        slot.light.color.setHex(color);
        slot.light.distance = distance;
        slot.light.intensity = intensity;
        slot.baseIntensity = intensity;
        slot.life = slot.maxLife = life;
    }

    function acquireSprite(x, y, z, color, opacity, blending) {
        let sprite;
        const b = blending == null ? THREE.AdditiveBlending : blending;
        if (spritePool.length > 0) {
            sprite = spritePool.pop();
            sprite.material.color.setHex(color);
            sprite.material.opacity = opacity;
            sprite.material.blending = b;
            sprite.material.rotation = 0;
            sprite.position.set(x, y, z);
            sprite.scale.set(1, 1, 1);
            sprite.visible = true;
        } else {
            const material = new THREE.SpriteMaterial({
                map: smokeTexture,
                color: color,
                transparent: true,
                opacity: opacity,
                blending: b,
                depthWrite: false
            });
            sprite = new THREE.Sprite(material);
            sprite.position.set(x, y, z);
            scene.add(sprite);
        }
        return sprite;
    }

    function releaseSprite(sprite) {
        sprite.visible = false;
        spritePool.push(sprite);
    }

    const _ringNormal = new THREE.Vector3(0, 0, 1);

    function acquireShockwave(worldPos, color, opacity, worldNormal) {
        ensureImpactAssets();
        let mesh;
        if (shockwavePool.length > 0) {
            mesh = shockwavePool.pop();
            mesh.material.color.setHex(color).multiplyScalar(1.7);
            mesh.material.opacity = opacity;
            mesh.position.copy(worldPos);
            mesh.scale.set(1, 1, 1);
            mesh.quaternion.setFromUnitVectors(_ringNormal, worldNormal);
            mesh.visible = true;
        } else {
            const material = window.shockwaveMat.clone();
            material.color.setHex(color).multiplyScalar(1.7);
            material.opacity = opacity;
            mesh = new THREE.Mesh(window.shockwaveGeom, material);
            mesh.position.copy(worldPos);
            mesh.quaternion.setFromUnitVectors(_ringNormal, worldNormal);
            scene.add(mesh);
        }
        // a level ring belongs on the water, wherever the blow that raised it landed
        if (surface && worldNormal.y > 0.9) {
            mesh.position.y = surface.position.y + 0.05 +
                renderedWaterHeight(worldPos.x, worldPos.z - surface.position.z, globalTime);
        }
        return mesh;
    }

    function releaseShockwave(mesh) {
        mesh.visible = false;
        shockwavePool.push(mesh);
    }

    function clearPools() {
        while (spritePool.length) {
            const s = spritePool.pop();
            if (scene) scene.remove(s);
            else if (s && s.parent) s.parent.remove(s);
            if (s && s.material && typeof s.material.dispose === 'function') s.material.dispose();
        }
        while (shockwavePool.length) {
            const m = shockwavePool.pop();
            if (scene) scene.remove(m);
            else if (m && m.parent) m.parent.remove(m);
            if (m && m.material && typeof m.material.dispose === 'function') m.material.dispose();
        }
    }

    // Spark bursts by name: how many, how fast, how wide the cone, how long they live, how big the star.
    const SPARKS = {
        hit: { count: 16, speed: 2.4, spread: 0.8, life: 0.4, flash: 0.22 },
        heavyHit: { count: 56, speed: 4.2, spread: 0.85, life: 0.7, flash: 0.8 },
        energyImpactSpark: { count: 22, speed: 2.8, spread: 0.9, life: 0.4, flash: 0.35 },
        superExplosionSpark: { count: 70, speed: 5.2, spread: 1, life: 0.8, flash: 1.0 },
        blastBurst: { count: 34, speed: 3.8, spread: 0.9, life: 0.6, flash: 0.55 },
        clashSpark: { count: 120, speed: 6.5, spread: 1, life: 1.0, flash: 1.4 },
        beamMuzzle: { count: 10, speed: 1.8, spread: 0.5, life: 0.25, flash: 0.45 },
        beamHitSpark: { count: 30, speed: 3.4, spread: 0.9, life: 0.5, flash: 0.6 },
        beamImpactSpark: { count: 5, speed: 2.4, spread: 0.9, life: 0.35, flash: 0 },
        beamEndFlare: { count: 3, speed: 1.6, spread: 1, life: 0.25, flash: 0.25 },
        shieldActivate: { count: 12, speed: 1.6, spread: 1, life: 0.35, flash: 0 },
        shieldDeflectSpark: { count: 34, speed: 3.6, spread: 0.75, life: 0.5, flash: 0.55 },
        blinkImplode: { count: 16, speed: 1.4, spread: 1, life: 0.3, gravity: 0, drag: 4, flash: 0.3 },
        blinkRematerialize: { count: 34, speed: 2.6, spread: 1, life: 0.45, gravity: 1, flash: 0.45 },
        stasisMineSpark: { count: 50, speed: 4, spread: 0.8, life: 0.7, flash: 0.75 },
        blastMineSpark: { count: 60, speed: 4.6, spread: 0.8, life: 0.7, flash: 0.9 },
        repairSpark: { count: 9, speed: 1.0, spread: 0.9, life: 0.35, size: 0.008, flash: 0.1 }
    };
    const _arcStart = new THREE.Vector3();
    const _arcEnd = new THREE.Vector3();
    const _sprayPoint = new THREE.Vector3();
    const _chargeArc = { life: 0.13, width: 0.04, branches: 0 };
    const _stunArc = { life: 0.16, width: 0.035, branches: 1 };
    const _spraySettings = { count: 24, speed: 1.6 };

    function createEffects(api) {
        fx = {
            bolts: api.createBolts({ max: 10, segments: 32, random: Math.random }),
            tracers: api.createTracers({ max: MAX_ENERGY_PROJECTILES + 2 }),
            sparks: api.createSparks({ max: MAX_EFFECT_SPRITES, random: Math.random }),
            fire: api.createFire({ max: 96, random: Math.random })
        };
        FIRE = api.FIRE;
        scene.add(fx.bolts.object, fx.tracers.object, fx.sparks.object, fx.fire.object);
    }

    function disposeEffects() {
        if (!fx) return;
        fx.bolts.dispose();
        fx.tracers.dispose();
        fx.sparks.dispose();
        fx.fire.dispose();
        fx = null;
    }

    function emitSparks(kind, position, normal, color) {
        if (!fx) return;
        const settings = SPARKS[kind];
        settings.color = color;
        fx.sparks.burst(position, normal || UP_AXIS, settings);
    }

    function emitSpray(position, count, speed) {
        if (!fx) return;
        _spraySettings.count = count;
        _spraySettings.speed = speed;
        fx.sparks.spray(position, _spraySettings);
    }

    // spray from the water under a robot (take-off and landing)
    function splashUnder(bot, t, count, speed) {
        if (!surface) return;
        _sprayPoint.set(bot.state.x, surface.position.y + renderedWaterHeight(bot.state.x, bot.state.z, t),
            bot.state.z + surface.position.z);
        emitSpray(_sprayPoint, count, speed);
    }

    // arcs around a fist that charges a heavy weapon, and around a stunned robot
    function crackleRobot(bot, t) {
        const state = bot.state;
        if (!bot.loaded || !bot.group) return;
        if (state.isAiming && (state.isSuperweaponCharging || state.isBeamCharging) && t - bot.lastChargeArc >= 0.07) {
            bot.lastChargeArc = t;
            const muzzle = robotMuzzlePosition(bot);
            const reach = 0.42 * (1 - clamp((t - state.aimStart) / 0.95, 0, 1)) + 0.12;
            _arcStart.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
                .multiplyScalar(reach).add(muzzle);
            fx.bolts.spawn(_arcStart, muzzle, bot.projectileHex, _chargeArc);
        }
        if (robotIsStunned(bot, t) && t - bot.lastStunArc >= 0.11) {
            bot.lastStunArc = t;
            const centre = robotAimPoint(bot, _sprayPoint);
            const a = Math.random() * Math.PI * 2;
            _arcStart.set(centre.x + Math.cos(a) * 0.5, centre.y + (Math.random() - 0.5) * 0.8, centre.z + Math.sin(a) * 0.5);
            _arcEnd.set(centre.x + Math.cos(a + 1.5) * 0.5, centre.y + (Math.random() - 0.5) * 0.8, centre.z + Math.sin(a + 1.5) * 0.5);
            fx.bolts.spawn(_arcStart, _arcEnd, Math.random() < 0.6 ? 0x38bdf8 : 0xc084fc, _stunArc);
        }
    }

    function updateEffects(dt, t) {
        if (!fx) return;
        for (let i = 0; i < robotFleet.length; i++) crackleRobot(robotFleet[i], t);
        fxView.time = t;
        fxView.camera = camera;
        fxView.waterY = surface.position.y;
        fx.bolts.update(dt, fxView);
        fx.tracers.update(dt, fxView);
        fx.sparks.update(dt, fxView);
        fx.fire.update(dt, fxView);
    }

    let FIRE = null;
    const _firePoint = new THREE.Vector3();
    const _fireSide = new THREE.Vector3();
    const _fireHead = new THREE.Vector3();
    const _fireSettings = { size: 0.4, life: 0.7, rise: 0.45, smoke: 1 };
    // where a burning robot's tongues stand: real points of the moving body
    const BURN_BONES = ['pelvis', 'torso', 'upper_arm_l', 'upper_arm_r', 'thigh_l', 'thigh_r', 'forearm_l', 'forearm_r', 'shoulder_l', 'shoulder_r'];

    // how many particles a steady source owes this frame (nothing while time stands still)
    function fireDue(owner, key, rate, dt) {
        const owed = Math.min(4, (owner[key] || 0) + rate * dt);
        const count = Math.floor(owed);
        owner[key] = owed - count;
        return count;
    }

    function fireEmit(kind, position, size, life, rise, preset) {
        if (!fx) return;
        const colours = preset || FIRE.red;
        _fireSettings.size = size;
        _fireSettings.life = life;
        _fireSettings.rise = rise;
        _fireSettings.color = kind === 'smoke' ? undefined : colours.color;
        _fireSettings.core = colours.core;
        fx.fire[kind](position, _fireSettings);
    }

    function explode(position, size, smoke, preset) {
        if (!fx) return;
        const colours = preset || FIRE.red;
        fx.fire.explosion(position, { size: size, smoke: smoke, color: colours.color, core: colours.core, rim: colours.rim });
    }

    // the drawn water under a world point, so that no tongue floats or drowns
    function fireFoot(x, z, t) {
        return _firePoint.set(x, surface.position.y + renderedWaterHeight(x, z - surface.position.z, t) + 0.03, z);
    }

    function burnSlick(slick, dt, t, burning) {
        const flames = fireDue(slick, 'flameDue', Math.max(14, 32 / burning), dt);
        for (let i = 0; i < flames; i++) {
            const a = Math.random() * Math.PI * 2;
            const out = Math.sqrt(Math.random());
            const r = out * 0.8 * slick.spread;
            fireEmit('flame', fireFoot(slick.worldPos.x + Math.cos(a) * r, slick.worldPos.z + Math.sin(a) * r, t),
                0.2 + (1 - out) * 0.36 + Math.pow(Math.random(), 3) * 0.6, 0.75);
        }
        const puffs = fireDue(slick, 'smokeDue', Math.max(3, 7 / burning), dt);
        for (let i = 0; i < puffs; i++) {
            fireFoot(slick.worldPos.x + (Math.random() - 0.5) * slick.spread,
                slick.worldPos.z + (Math.random() - 0.5) * slick.spread, t).y += 0.37;
            fireEmit('smoke', _firePoint, 0.66, 2.1, 0.8);
        }
    }

    function burnRobot(bot, dt) {
        if (!fx || !bot.loaded || !bot.rig || !camera) return;
        const height = (bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE) * bot.group.scale.x;
        const flames = fireDue(bot, 'burnDue', 28, dt);
        const puffs = fireDue(bot, 'burnSmokeDue', 9, dt);
        if (!flames && !puffs) return;
        bot.model.updateWorldMatrix(true, true);
        _fireSide.set(1, 0, 0).applyQuaternion(camera.quaternion);
        bot.rig.bones.head.getWorldPosition(_fireHead);
        for (let i = 0; i < flames; i++) {
            const bone = bot.rig.bones[BURN_BONES[Math.floor(Math.random() * BURN_BONES.length)]];
            if (!bone) continue;
            bone.getWorldPosition(_firePoint);
            // from the belly, not from the middle of the chest
            if (bone === bot.rig.bones.torso) _firePoint.y -= height * 0.14;
            let size = height * (0.18 + Math.random() * 0.16);
            const across = Math.abs((_firePoint.x - _fireHead.x) * _fireSide.x + (_firePoint.z - _fireHead.z) * _fireSide.z);
            // under the face a tongue ends at the neck; one that starts too high for that burns behind the head
            let behind = false;
            if (across < height * 0.3) {
                const room = (_fireHead.y - _firePoint.y) / 1.25;
                if (room < height * 0.08) behind = true;
                else size = Math.min(size, Math.max(room, height * 0.14));
            }
            // well out of the body towards the eye, or the armour swallows it
            _arcStart.copy(camera.position).sub(_firePoint).normalize();
            _firePoint.addScaledVector(_arcStart, height * (behind ? -0.35 : (bot.id === 'red' ? 0.3 : 0.45)));
            fireEmit('flame', _firePoint, size, 0.55);
        }
        for (let i = 0; i < puffs; i++) {
            robotAimPoint(bot, _firePoint);
            _arcStart.copy(_firePoint).sub(camera.position).normalize();
            _firePoint.addScaledVector(_arcStart, height * 0.6);
            fireEmit('smoke', _firePoint, 0.55, 1.6, 0.55);
        }
    }

    const GRID = {
        width: 24,
        depth: 14,
        cols: 96,
        rows: 56
    };
    // The AURA GO relief under the flat camera: narrow enough to fit the picture, stretched in depth because the
    // view shortens it, and lower so that the front letters do not hide the rows behind.
    const TEXT_CENTRE_Z = -2.6;
    const TEXT_RELIEF_HEIGHT = 0.15;
    // blur of the height mask in mask pixels: rounded shoulders, so the letters stand up like water
    const TEXT_RELIEF_SOFTNESS = 5;
    // the flat camera sees waves from the side: the same swell at half the height still reads as a sea
    const STAGE_SWELL = 0.5;
    // the flat view has little room above the robots: the hops are drawn lower than they are simulated
    const STAGE_FLIGHT_SCALE = 0.55;
    // height of rings and storm on the stage; the water field multiplies by the same two numbers
    const STAGE_RING_SCALE = 0.5;
    const STAGE_STORM_SCALE = 0.5;

    const IMPULSE_LIFETIME = 3.6;
    const MAX_IMPULSES = 48;
    const DEFAULT_FRAME_INTERVAL = 1000 / 60;
    const IMPULSE_FADE_CUTOFF = 0.005;

    let colorLow;
    let colorMid;
    let colorHigh;
    let colorAccent;
    let colorAccentNext;

    let textCanvas;
    let textMask;
    let textGlow;
    const textMaskSize = { width: 720, height: 420 };
    const textLetters = [];

    let mouseGridX = 0;
    let mouseGridZ = 0;
    let mouseActive = false;
    let mouseDown = false;
    let mouseLastImpulseAt = 0;
    let raycaster;
    let mousePlane;
    let mouseGlow;

    let robotGroup;
    let robotModel;
    let robotThrusterLight;
    let robotModelBaseY = 0;
    let robotLoading = false;
    let robotLoaded = false;
    let robotLoadWarned = false;
    let robotDracoLoader;
    let robotTargetPosition;
    let robotSurfaceNormal;
    let targetQuaternion;
    let composedRobotQuaternion;
    let robotHeadingQuaternion;
    let robotSwayQuaternion;
    let robotForward;
    let robotUp;
    let robotState;
    let robotVelocity;
    let robotBounds;
    const ROBOT_DUEL_DISTANCE = 3.85;
    const ROBOT_DUEL_COOLDOWN = 1.05;
    const ROBOT_WHITE_MODEL_URL = '/3d/chat-threedee/v1/robot-white.glb';
    const ROBOT_RED_MODEL_URL = '/3d/chat-threedee/v1/robot-red.glb';
    const ROBOT_WHITE_TARGET_SIZE = 1.45;
    // rest height above the calm water: white about half its height, the soles of red about a quarter
    const ROBOT_WHITE_HOVER = 0.72;
    const ROBOT_RED_HOVER = 0.42;
    // room between the two: less than ROOM_DEPTH apart in depth, they keep ROOM_SIDE sideways
    const ROBOT_ROOM_DEPTH = 1.75;
    const ROBOT_ROOM_SIDE = 1.15;
    const ROBOT_ROOM_DASH_SIDE = 0.92;
    const ROBOT_PASS_LANE_GAP = 2.15;
    // seen from the camera the body turns at most this far, the head a little further: both visors stay in sight
    const ROBOT_BODY_TURN = 0.5;
    const ROBOT_HEAD_TURN = 0.62;
    // the robots stand at soft anchors left and right, so normal shots reach further than the close passes
    const ROBOT_STAGE_FIRE_RANGE = 7.2;
    const ROBOT_STAGE_PASS_MIN_GAP = 13;
    const ROBOT_STAGE_PASS_MAX_GAP = 18;
    const ROBOT_STAGE_PASS_DURATION = 5.6;
    const ROBOT_STAGE_PASS_SPEED = 3.6;
    const ROBOT_PROJECTILE_SPEED = 7.4;
    const ROBOT_HIT_RECOIL = 1.55;
    const ROBOT_RED_TARGET_SIZE = 1.62;
    const ROBOT_RED_ROCKET_TURN_RATE = 1.18;
    const ROBOT_RED_ROCKET_MAX_TURN_STEP = 0.12;
    const ROBOT_RED_ROCKET_ACCELERATION = 8.2;
    const ROBOT_RED_ROCKET_MAX_SPEED = 13.5;
    const ROBOT_FLIGHT_MIN_INTERVAL = 6.4;
    const ROBOT_FLIGHT_MAX_INTERVAL = 12.5;
    const ROBOT_FLIGHT_DURATION = 2.05;
    const ROBOT_FLIGHT_HEIGHT = 1.12;
    const ROBOT_FLIGHT_MAX_HEIGHT = 3.75;
    const ROBOT_WHITE_FLIGHT_RISE_SPEED = 1.18;
    const ROBOT_RED_FLIGHT_RISE_SPEED = 1.0;
    const ROBOT_WAVE_DAMPING_HEIGHT = 1.35;
    const ROBOT_SUPERWEAPON_EVASION_RANGE = 5.4;
    const ROBOT_SUPERWEAPON_EVASION_MIN_RANGE = 1.15;
    const ROBOT_SUPERWEAPON_EVASION_HIT_PENALTY = 0.62;
    const ROBOT_WHITE_EVASION_HIT_PENALTY_SCALE = 0.48;
    const ROBOT_WHITE_ROCKET_EVASION_BONUS = 2.45;
    const ROBOT_SUPERWEAPON_EVASION_MIN_CLOSING_SPEED = 1.15;
    const ROBOT_SUPERWEAPON_EVASION_DURATION = 0.92;
    const ROBOT_SUPERWEAPON_EVASION_FORCE = 7.2;
    const ROBOT_SUPERWEAPON_EVASION_FLIGHT_HEIGHT = 2.85;
    const ROBOT_SUPERWEAPON_EVASION_FLIGHT_PHASE = 0.18;
    const ROBOT_SUPER_DAMAGE_SMOKE_DURATION = 4.2;
    const ROBOT_SUPER_DAMAGE_SMOKE_INTERVAL = 0.16;
    const ROBOT_SUPER_DAMAGE_DEBRIS_MIN = 34;
    const ROBOT_SUPER_DAMAGE_DEBRIS_EXTRA = 18;
    const ROBOT_THRUSTER_RIPPLE_LIFETIME = 2.8;
    const ROBOT_THRUSTER_RIPPLE_MIN_GAP = 3.05;
    const ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT = 1;
    const ROBOT_THRUSTER_RIPPLE_WIDTH = 0.72;
    const MAX_ROBOT_THRUSTER_RIPPLES = 6;
    const MAX_ENERGY_PROJECTILES = 18;
    const energyProjectiles = [];
    const robotFleet = [];
    const robotThrusterRipples = [];

    // --- Battle Overdrive: Prism Lance beam weapon ---
    const ROBOT_BEAM_COOLDOWN = 11.0;
    const ROBOT_BEAM_CHARGE_TIME = 0.95;
    const ROBOT_BEAM_DURATION = 0.72;
    const ROBOT_BEAM_HIT_RADIUS = 0.68;
    const ROBOT_BEAM_IMPULSE_STRENGTH = 0.34;
    const ROBOT_BEAM_IMPULSE_INTERVAL = 0.11;
    const ROBOT_BEAM_MAX_LENGTH = 15.0;
    const ROBOT_BEAM_GROUND_STEP = 0.6;
    const ROBOT_BEAM_TRACK_BLEND = 0.4;
    // --- Battle Overdrive: deflector shield with ricochet ---
    const ROBOT_SHIELD_COOLDOWN = 14.0;
    const ROBOT_SHIELD_DURATION = 1.45;
    const ROBOT_SHIELD_MIN_HITS = 3;
    const ROBOT_SHIELD_RADIUS_SCALE = 1.55;
    const ROBOT_SHIELD_RICOCHET_SPEED = 9.6;
    const ROBOT_SHIELD_TRIGGER_RANGE = 8.85;
    // --- Battle Overdrive: teleport blink & barrel roll ---
    const ROBOT_BLINK_CHANCE = 0.4;
    const ROBOT_BLINK_TRAVEL_TIME = 0.42;
    const ROBOT_BLINK_DISTANCE = 3.4;
    const ROBOT_BLINK_TIMESTOP_SCALE = 0.22;
    const ROBOT_BLINK_TRAIL_INTERVAL = 0.14;
    const ROBOT_BLINK_GHOST_LIFE = 0.9;
    const ROBOT_BLINK_GHOST_OPACITY = 0.08;
    const MAX_BLINK_GHOSTS = 6;
    const ROBOT_BARREL_ROLL_DURATION = 0.62;
    // --- Battle Overdrive: nova clash event ---
    const ROBOT_CLASH_WINDOW = 1.3;
    const ROBOT_CLASH_MIN_HITS = 2;
    const ROBOT_CLASH_COOLDOWN = 45.0;
    const ROBOT_CLASH_GUIDANCE_RATE = 4.2;
    const ROBOT_CLASH_COLLIDE_RANGE = 0.85;
    const ROBOT_CLASH_SLOWMO_SCALE = 0.35;
    const ROBOT_CLASH_SLOWMO_DURATION = 1.65;
    // --- Battle Overdrive: plasma burst & ramming dash ---
    const ROBOT_BURST_CHANCE = 0.25;
    const ROBOT_BURST_SPREAD = 0.18;
    const ROBOT_DASH_COOLDOWN = 9.0;
    const ROBOT_DASH_RANGE = 2.3;
    const ROBOT_DASH_DURATION = 0.5;
    const ROBOT_DASH_FORCE = 10.5;
    const ROBOT_DASH_COLLIDE_RANGE = 0.95;
    const ROBOT_HELIX_CHANCE = 0.3;
    const ROBOT_EMP_COOLDOWN = 20;
    const ROBOT_EMP_RANGE = 5.5;
    // --- Battle Overdrive: surface proximity mines, white fuel slick & red cryo-EMP stasis trap ---
    // Mines are naval-mine style floaters (half submerged, tilting with the wave, blinking beacon, sonar pulse);
    // fuel slicks are iridescent oil films whose mesh hugs the rendered water. Both are children of `surface`.
    // Each hazard lives a random 30-120 s; new ones only spawn into a free slot (existing ones are never evicted).
    const MAX_SURFACE_MINES = 6;
    const ROBOT_MINE_COOLDOWN = 14;
    const ROBOT_MINE_ARM_DELAY = 0.75;
    const ROBOT_MINE_LIFETIME_MIN = 30;
    const ROBOT_MINE_LIFETIME_MAX = 120;
    const ROBOT_MINE_TRIGGER_RADIUS = 1.65;
    const ROBOT_MINE_STASIS_DURATION = 2.75;
    const MAX_FUEL_SLICKS = 6;
    const ROBOT_FUEL_DROP_COOLDOWN = 12;
    const ROBOT_FUEL_SLICK_LIFETIME_MIN = 30;
    const ROBOT_FUEL_SLICK_LIFETIME_MAX = 120;
    const ROBOT_FUEL_IGNITE_RADIUS = 1.72;
    const ROBOT_FUEL_BURN_DURATION = 2.85;
    const ROBOT_INCAPACITATED_FIRE_INTERVAL = 0.065;
    const MAX_ROBOT_LOAD_RETRIES = 4;

    const UP_AXIS = new THREE.Vector3(0, 1, 0);
    let worldTimeScale = 1;
    let worldTimeSlowUntil = -999;
    let novaClashReadyAt = 0;
    let realTime = 0;
    let blinkSlowUntilReal = -999;
    const blinkGhosts = [];
    const activeBeams = [];
    const surfaceMines = [];
    const surfaceMinePool = [];
    const fuelSlicks = [];
    const fuelSlickPool = [];
    const _hazardQuat = new THREE.Quaternion();
    const _hazardNormal = new THREE.Vector3();
    // The slick is a window of the water mesh itself (same vertices, same diagonal), lifted a hair on the GPU.
    // Its size in cells of the coarse GRID:
    const FUEL_SLICK_PATCH_SIZE = 16;

    // Oil film: the vertex stage only places the water patch and derives the slick-local coordinates from
    // the heightfield position; the fragment stage cuts the organic outline, paints the muted iridescence,
    // the sun glint and (when ignited) the burning front.
    const FUEL_SLICK_VERTEX_SHADER = [
        'uniform vec2 center;',
        'uniform float spread;',
        'varying vec2 vUnit;',
        'varying vec3 vWorldPos;',
        'void main() {',
        '    vUnit = (position.xz - center) / spread;',
        '    vec4 wp = modelMatrix * vec4(position, 1.0);',
        '    vWorldPos = wp.xyz;',
        '    gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
    ].join('\n');

    const FUEL_SLICK_FRAGMENT_SHADER = [
        'precision highp float;',
        'uniform float time;',
        'uniform float fade;',
        'uniform float burn;',
        'uniform float seed;',
        'uniform vec3 lightDir;',
        'varying vec2 vUnit;',
        'varying vec3 vWorldPos;',
        'float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float vnoise(vec2 p) {',
        '    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '    float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0));',
        '    float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));',
        '    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
        '}',
        'float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }',
        'void main() {',
        '    vec2 uv = vUnit;',
        '    float r = length(uv);',
        '    // The patch is a square window; everything beyond the outline (max edge 0.98) is transparent anyway.',
        '    if (r > 1.0) discard;',
        '    float tt = time * 0.1;',
        '    float wobble = vnoise(uv * 2.1 + seed + tt);',
        '    float edge = 0.86 + (wobble - 0.5) * 0.3;',
        '    float body = 1.0 - smoothstep(edge - 0.26, edge, r);',
        '    vec3 V = normalize(cameraPosition - vWorldPos);',
        // a slow swell of its own, so that the light lies on a body and not on a flat stain
        '    float swellA = vnoise(uv * vec2(2.2, 3.4) + seed + vec2(tt, -tt));',
        '    float swellB = vnoise(uv * vec2(3.1, 5.2) - seed + vec2(-tt, tt * 1.4));',
        '    vec3 N = normalize(vec3((swellA - 0.5) * 0.5 - uv.x * r * r * 0.35, 1.0, (swellB - 0.5) * 0.5 - uv.y * r * r * 0.35));',
        '    vec3 R = reflect(-V, N);',
        '    float spec = pow(max(dot(N, normalize(normalize(lightDir) + V)), 0.0), 90.0);',
        '    float sky = smoothstep(0.0, 0.55, R.y);',
        '    float streak = smoothstep(0.52, 0.86, vnoise(vec2(R.x * 3.0 + seed, R.y * 11.0 + tt)));',
        '    vec3 gloss = mix(vec3(0.004, 0.055, 0.07), vec3(0.05, 0.022, 0.11), smoothstep(-0.35, 0.35, R.x));',
        // thin-film colours: widest soft at the rim, gone towards the middle
        '    float inward = (edge - r) / 0.55;',
        '    float band = smoothstep(-0.05, 0.4, inward) * (1.0 - smoothstep(0.3, 1.0, inward));',
        '    float film = inward * 1.3 + swellA * 0.9 + tt * 0.4;',
        '    vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (film + vec3(0.0, 0.33, 0.67)));',
        '    vec3 col = vec3(0.0015, 0.0022, 0.005) + gloss * sky * (0.25 + 0.9 * streak);',
        '    col += mix(vec3(0.4), rainbow, 0.75) * band * (0.012 + 0.028 * swellB);',
        '    col += vec3(0.8, 0.9, 1.0) * spec * 0.35;',
        // almost opaque: a tenth of a bright reflection shows through as much as the film itself
        '    float alpha = body * 0.975;',
        '    if (burn > 0.0) {',
        '        float ember = fbm(uv * 5.0 + seed - vec2(0.0, time * 1.7));',
        '        ember = smoothstep(0.42, 0.85, ember + 0.12 * sin(time * 9.0 + seed + r * 6.0));',
        '        vec3 fire = mix(vec3(1.0, 0.26, 0.02), vec3(1.0, 0.82, 0.3), ember);',
        '        float front = smoothstep(edge - 0.3, edge - 0.08, r);',
        // tongues of flame on black oil, not a filled orange disc
        '        vec3 burning = vec3(0.012, 0.008, 0.006) + fire * (0.04 + ember * ember * 1.9 + front * ember * 1.6);',
        '        col = mix(col, burning, burn);',
        '        alpha = mix(alpha, body * (0.55 + 0.4 * ember), burn);',
        '    }',
        '    gl_FragColor = vec4(col, alpha * fade);',
        '    #include <colorspace_fragment>',
        '}'
    ].join('\n');

    function prefersReducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function shouldRun() {
        return document.documentElement.getAttribute('data-theme') === 'threedee' &&
            !prefersReducedMotion() &&
            window.innerWidth >= 768 &&
            !!window.THREE;
    }

    function createCanvas() {
        canvas = document.createElement('canvas');
        canvas.id = 'threedee-overlay';
        canvas.setAttribute('aria-hidden', 'true');
        Object.assign(canvas.style, {
            position: 'fixed', inset: '0',
            width: '100vw', height: '100vh',
            pointerEvents: 'none', zIndex: '0',
            opacity: '0',
            transition: 'opacity 600ms ease',
            mixBlendMode: 'normal',
            display: 'none'
        });
        const mine = canvas;
        mine.addEventListener('webglcontextlost', function (event) {
            // our own forceContextLoss() on dispose ends up here too: the canvas is no longer current then
            if (mine !== canvas) return;
            event.preventDefault();
            contextLost = true;
            active = false;
            stopLoop();
            // free everything now; the canvas stays, hidden, to hear the restore
            disposeThreeDeeScene();
        });
        mine.addEventListener('webglcontextrestored', function () {
            if (mine !== canvas) return;
            canvas = null;
            mine.remove();
            contextLost = false;
            // one retry: a driver that loses the context again keeps the still picture
            if (restoreTried) {
                stageFailed = true;
                return;
            }
            restoreTried = true;
            sync();
        });
        // first child: positioned elements after it paint above the scene
        document.body.insertBefore(canvas, document.body.firstChild);
    }

    function showStage() {
        if (!canvas || canvas.style.opacity === '1') return;
        canvas.style.opacity = '1';
        document.documentElement.setAttribute('data-threedee-stage', 'on');
    }

    function disposeThreeMaterial(material, seenTextures) {
        if (!material) return;
        const materials = Array.isArray(material) ? material : [material];
        materials.forEach(function (mat) {
            if (!mat) return;
            [
                'map',
                'alphaMap',
                'aoMap',
                'bumpMap',
                'displacementMap',
                'emissiveMap',
                'envMap',
                'lightMap',
                'metalnessMap',
                'normalMap',
                'roughnessMap'
            ].forEach(function (key) {
                const texture = mat[key];
                if (texture && texture.dispose && !seenTextures.has(texture)) {
                    seenTextures.add(texture);
                    texture.dispose();
                }
            });
            if (mat.dispose) mat.dispose();
        });
    }

    function disposeThreeObject(root) {
        if (!root) return;
        const seenGeometries = new Set();
        const seenTextures = new Set();
        root.traverse(function (node) {
            if (node.geometry && node.geometry.dispose && !seenGeometries.has(node.geometry)) {
                seenGeometries.add(node.geometry);
                node.geometry.dispose();
            }
            disposeThreeMaterial(node.material, seenTextures);
        });
    }

    function disposeRobotLoader(bot, fallbackLoader) {
        const loader = (bot && bot.dracoLoader) || fallbackLoader;
        if (loader && typeof loader.dispose === 'function') {
            loader.dispose();
        }
        if (bot) bot.dracoLoader = null;
        if (loader === robotDracoLoader) robotDracoLoader = null;
    }

    function disposeWindowThreeAsset(name) {
        const asset = window[name];
        if (asset && typeof asset.dispose === 'function') asset.dispose();
        window[name] = null;
    }

    function disposeCachedThreeDeeAssets() {
        if (window.sphereMat && window.sphereMat.emissiveMap) window.sphereMat.emissiveMap.dispose();
        [
            'sphereGeom',
            'sphereMat',
            'shockwaveGeom',
            'shockwaveMat',
            'mineHullGeom',
            'mineHornGeom',
            'mineBandGeom',
            'mineBeaconGeom',
            'mineWaterlineGeom',
            'mineRingGeom'
        ].forEach(disposeWindowThreeAsset);
        if (smokeTexture && typeof smokeTexture.dispose === 'function') smokeTexture.dispose();
        smokeTexture = null;
    }

    function disposeRobotParts(bot) {
        if (!bot) return;
        if (bot.shieldFx) bot.shieldFx.dispose();
        if (bot.jets) bot.jets.dispose();
        if (bot.ghostPool) bot.ghostPool.dispose();
        if (bot.animator) bot.animator.dispose();
        if (bot.damage) bot.damage.dispose();
        if (bot.rig) bot.rig.dispose();
        bot.shieldFx = null;
        bot.jets = null;
        bot.ghostPool = null;
        bot.animator = null;
        bot.damage = null;
        bot.rig = null;
    }

    function resetRobotRuntime(bot) {
        if (!bot) return;
        const wasLoading = !!bot.loading;
        disposeRobotParts(bot);
        bot.disposed = true;
        bot.loadGeneration = -1;
        bot.group = null;
        bot.model = null;
        bot.thrusterLight = null;
        bot.loading = false;
        bot.loaded = false;
        bot.loadRetryCount = 0;
        bot.nextLoadRetryAt = 0;
        if (bot.state) {
            bot.state.isBeamCharging = false;
            bot.state.shieldUntil = -999;
            bot.state.blinkStartReal = -999;
            bot.state.blinkUntilReal = -999;
            bot.state.rollUntil = -999;
            bot.state.dashUntil = -999;
            bot.state.burningUntil = -999;
            bot.state.stunnedUntil = -999;
            bot.state.lastBurnTickAt = -999;
        }
        if (!wasLoading) {
            disposeRobotLoader(bot);
        }
    }

    function disposePooledHazardGroup(entry) {
        if (!entry) return;
        // Hazards are children of the water mesh, so detach them from whatever parent they have.
        const root = entry.group || entry.mesh;
        if (root && root.parent) root.parent.remove(root);
        if (entry.disposables) {
            entry.disposables.forEach(function (item) {
                if (item && typeof item.dispose === 'function') item.dispose();
            });
        }
    }

    function clearThreeDeeRuntimeState() {
        clearPools();
        impulses.length = 0;
        spheres.length = 0;
        sprites.length = 0;
        if (fx) fx.fire.clear();
        fogPlanes.length = 0;
        impactLights.length = 0;
        shockwaves.length = 0;
        energyProjectiles.length = 0;
        robotThrusterRipples.length = 0;
        activeBeams.length = 0;
        while (surfaceMines.length) {
            disposePooledHazardGroup(surfaceMines.pop());
        }
        while (surfaceMinePool.length) {
            disposePooledHazardGroup(surfaceMinePool.pop());
        }
        while (fuelSlicks.length) {
            disposePooledHazardGroup(fuelSlicks.pop());
        }
        while (fuelSlickPool.length) {
            disposePooledHazardGroup(fuelSlickPool.pop());
        }
        worldTimeScale = 1;
        worldTimeSlowUntil = -999;
        novaClashReadyAt = 0;
        realTime = 0;
        blinkSlowUntilReal = -999;
        while (blinkGhosts.length) {
            // the ghost pool of the robot owns the materials
            const ghost = blinkGhosts.pop();
            if (ghost && ghost.root && ghost.root.parent) ghost.root.parent.remove(ghost.root);
        }
        robotFleet.forEach(resetRobotRuntime);
        robotFleet.length = 0;
        surface = null;
        slickLayer = null;
        tintData = null;
        tinted = false;
        waterFrame.textMask.data = null;
        textCanvas = null;
        textMask = null;
        textGlow = null;
        textLetters.length = 0;
        raycaster = null;
        mousePlane = null;
        mouseGlow = null;
        robotGroup = null;
        robotModel = null;
        robotThrusterLight = null;
        robotModelBaseY = 0;
        robotLoading = false;
        robotLoaded = false;
        robotLoadWarned = false;
        robotDracoLoader = null;
        robotTargetPosition = null;
        robotSurfaceNormal = null;
        targetQuaternion = null;
        composedRobotQuaternion = null;
        robotHeadingQuaternion = null;
        robotSwayQuaternion = null;
        robotForward = null;
        robotUp = null;
        robotState = null;
        robotVelocity = null;
        robotBounds = null;
        mouseActive = false;
        mouseDown = false;
        cameraShake = 0;
        previousMode = -1;
        currentMode = 0;

        updateRobotDuel.lastPulse = 0;
        duelPass.attacker = null;
        duelPass.nextAt = 8;
        duelPass.turn = 0;
        repairUntil = -999;
        directorGap = 0;
        cameraTargets[0].active = false;
        cameraTargets[1].active = false;
        stageFrame.water = null;
        stageFrame.reflectionHidden[0] = null;
        stageFrame.reflectionHidden[1] = null;
        stageMood.camera = null;
        stageMood.aspect = 0;
    }

    function disposeThreeDeeScene() {
        sceneGeneration++;
        exitMode(currentMode);
        clearEnergyProjectiles();
        document.documentElement.removeAttribute('data-threedee-stage');
        robotFleet.forEach(disposeRobotParts);
        disposeEffects();
        if (stage) stage.dispose(contextLost);
        if (scene) disposeThreeObject(scene);
        if (renderer) {
            if (renderer.renderLists && typeof renderer.renderLists.dispose === 'function') renderer.renderLists.dispose();
            renderer.dispose();
            if (!contextLost && typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss();
        }
        disposeCachedThreeDeeAssets();
        if (canvas) {
            if (contextLost) {
                canvas.style.opacity = '0';
            } else {
                canvas.remove();
                canvas = null;
            }
        }
        if (cameraRig) cameraRig.dispose();
        if (sceneEvents) sceneEvents.dispose();
        stage = null;
        cameraRig = null;
        director = null;
        command = null;
        sceneEvents = null;
        renderer = null;
        scene = null;
        camera = null;
        clearThreeDeeRuntimeState();
    }

    function addImpulse(x, z, strength) {
        // Compact expired impulses in-place (avoids splice shifting)
        let write = 0;
        for (let read = 0; read < impulses.length; read++) {
            if (globalTime - impulses[read].start <= IMPULSE_LIFETIME) {
                if (write !== read) impulses[write] = impulses[read];
                write++;
            }
        }
        impulses.length = write;

        impulses.push({
            x,
            z,
            strength,
            start: globalTime
        });

        // Only evict if truly over capacity after pruning
        while (impulses.length > MAX_IMPULSES) {
            impulses.shift();
        }
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function smoothstep(edge0, edge1, value) {
        const x = clamp((value - edge0) / (edge1 - edge0), 0, 1);
        return x * x * (3 - 2 * x);
    }

    function softClip(value, limit) {
        return Math.tanh(value / limit) * limit;
    }

    function modeWeight(mode, t) {
        if (mode === previousMode) {
            return 1 - smoothstep(0, MODE_FADE, t - modeTransitionStart);
        }
        if (mode === currentMode) {
            return previousMode >= 0 ? smoothstep(0, MODE_FADE, t - modeTransitionStart) : 1;
        }
        return 0;
    }

    function modeElapsed(mode, t) {
        if (mode === previousMode) return Math.max(0, t - previousModeStartTime);
        if (mode === currentMode) return Math.max(0, t - modeStartTime);
        return 0;
    }

    function resetModeTransition(t) {
        previousMode = -1;
        previousModeStartTime = t;
        modeTransitionStart = t;
        modeStartTime = t;
    }

    // A line of light: soft across (black adds nothing) and uneven along the ring.
    function createSoftRingGeometry(inner = 0.022, outer = 0.01) {
        const geometry = new THREE.RingGeometry(0.33, 0.42, 128, 8);
        const position = geometry.attributes.position;
        const colours = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++) {
            const x = position.getX(i);
            const y = position.getY(i);
            const off = (Math.hypot(x, y) - 0.39) / (Math.hypot(x, y) < 0.39 ? inner : outer);
            const a = Math.atan2(y, x);
            const along = 0.6 + 0.25 * Math.sin(a * 3 + 1.3) + 0.15 * Math.sin(a * 7 + 0.4);
            colours.fill(Math.exp(-off * off) * along, i * 3, i * 3 + 3);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        return geometry;
    }

    // Jagged glowing cracks on black, for the shell of a meteor.
    function createSeamTexture() {
        const seams = document.createElement('canvas');
        seams.width = 128;
        seams.height = 64;
        const ctx = seams.getContext('2d');
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 128, 64);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (let line = 0; line < 4; line++) {
            ctx.beginPath();
            ctx.moveTo(0, 8 + line * 16);
            for (let x = 16; x <= 128; x += 16) ctx.lineTo(x, 8 + line * 16 + (Math.random() - 0.5) * 18);
            ctx.stroke();
        }
        return new THREE.CanvasTexture(seams);
    }

    function ensureImpactAssets() {
        if (!window.sphereGeom) {
            window.sphereGeom = new THREE.IcosahedronGeometry(0.12, 1);
            window.sphereMat = new THREE.MeshStandardMaterial({
                color: 0x1c1414,
                emissive: 0xff6a18,
                emissiveMap: createSeamTexture(),
                emissiveIntensity: 2.6,
                roughness: 0.55,
                metalness: 0.5,
                flatShading: true
            });
            window.shockwaveGeom = createSoftRingGeometry();
            window.shockwaveMat = new THREE.MeshBasicMaterial({
                color: 0xffaa00,
                transparent: true,
                opacity: 0.8,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                vertexColors: true
            });
        }
        if (!window.mineHullGeom) {
            window.mineHullGeom = new THREE.SphereGeometry(0.2, 28, 18);
        }
        if (!window.mineHornGeom) {
            // Horn base sits on the origin and points along +Y so it can be placed on the hull surface.
            window.mineHornGeom = new THREE.CylinderGeometry(0.02, 0.05, 0.15, 10);
            window.mineHornGeom.translate(0, 0.075, 0);
        }
        if (!window.mineBandGeom) {
            window.mineBandGeom = new THREE.TorusGeometry(0.2, 0.013, 8, 48);
            window.mineBandGeom.rotateX(Math.PI / 2);
        }
        if (!window.mineBeaconGeom) {
            window.mineBeaconGeom = new THREE.SphereGeometry(0.04, 12, 10);
        }
        if (!window.mineWaterlineGeom) {
            window.mineWaterlineGeom = new THREE.RingGeometry(0.2, 0.3, 48);
        }
        if (!window.mineRingGeom) {
            window.mineRingGeom = createSoftRingGeometry(0.006, 0.02);
        }
    }

    function createSmokeTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
        grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.34)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 32, 32);
        return new THREE.CanvasTexture(canvas);
    }

    function createSmokeSprite(x, y, z, color, scale, life, options) {
        const opts = options || {};
        // Reserve the last slots for impact smoke instead of continuous trails.
        const limit = opts.blending === THREE.NormalBlending ? MAX_EFFECT_SPRITES : MAX_EFFECT_SPRITES - 40;
        if (!scene || sprites.length >= limit) return;
        const opacity = opts.opacity == null ? 0.5 : opts.opacity;
        const b = opts.blending || THREE.AdditiveBlending;
        const sprite = acquireSprite(x, y, z, color, opacity, b);
        sprite.scale.setScalar(scale);
        // Pooled sprites are reused, so always reset the order. Hazard effects ask for a later pass so
        // they are drawn over the water and the oil film instead of being dimmed by them.
        sprite.renderOrder = opts.renderOrder || 0;

        sprites.push({
            sprite,
            life,
            maxLife: life,
            initialScale: scale,
            baseOpacity: opacity,
            vx: opts.vx || 0,
            vy: opts.vy || 0,
            vz: opts.vz || 0,
            spin: opts.spin || 0,
            expansion: opts.expansion == null ? 1.0 : opts.expansion,
            fadePower: opts.fadePower == null ? 1.0 : opts.fadePower,
            kind: opts.kind || 'smoke'
        });
    }

    function createTrailParticle(s, kind) {
        const trailCone = kind || 'trailCone';
        const heat = Math.random();
        const spark = trailCone === 'debrisSpark';
        const drift = spark ? 0.9 : 0.24;
        const scale = spark ? 0.045 + Math.random() * 0.07 : 0.14 + Math.random() * 0.16;
        const life = spark ? 0.24 + Math.random() * 0.22 : 0.34 + Math.random() * 0.3;
        const backX = -s.vx * (0.04 + Math.random() * 0.05);
        const backZ = -s.vz * (0.04 + Math.random() * 0.05);
        const color = spark
            ? (heat > 0.5 ? 0xfff2a8 : 0xff7a18)
            : (heat > 0.58 ? 0xffa23a : 0x7dd3fc);

        createSmokeSprite(
            s.x + backX + (Math.random() - 0.5) * 0.14,
            s.y + 0.08 + (Math.random() - 0.5) * 0.12,
            s.zScene + backZ + (Math.random() - 0.5) * 0.14,
            color,
            scale,
            life,
            {
                vx: backX * 7 + (Math.random() - 0.5) * drift,
                vy: spark ? 0.8 + Math.random() * 1.6 : 0.12 + Math.random() * 0.28,
                vz: backZ * 7 + (Math.random() - 0.5) * drift,
                spin: (Math.random() - 0.5) * 3.5,
                opacity: spark ? 0.85 : 0.42,
                expansion: spark ? 0.35 : 1.65,
                fadePower: spark ? 1.7 : 1.25,
                kind: trailCone
            }
        );
    }

    function spawnImpactBurst(x, y, z, strength) {
        // Calculate the local coordinates on the heightfield
        const worldPos = new THREE.Vector3(x, y, z);
        const localPos = worldPos.clone();
        if (surface) {
            surface.worldToLocal(localPos);
        }

        // Compute local surface normal
        const localNormal = new THREE.Vector3(0, 1, 0);
        if (surface) {
            const eps = 0.22;
            const t = globalTime;
            const left = heightAt(clamp(localPos.x - eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const right = heightAt(clamp(localPos.x + eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const back = heightAt(localPos.x, clamp(localPos.z - eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            const front = heightAt(localPos.x, clamp(localPos.z + eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            localNormal.set(left - right, eps * 2, back - front).normalize();
        }

        // Transform local normal to world space
        const worldNormal = new THREE.Vector3(0, 1, 0);
        if (surface) {
            worldNormal.copy(localNormal).transformDirection(surface.matrixWorld);
        }

        _sprayPoint.set(x, y + 0.04, z);
        emitSparks('blastBurst', _sprayPoint, worldNormal, 0xff8a1c);
        emitSpray(_sprayPoint, 30, 2.4);

        // Position it offset along the normal
        const lightPos = new THREE.Vector3(x, y, z).addScaledVector(worldNormal, 0.12);
        flashImpactLight(lightPos, 0xffb347, 13 * strength, 20, 0.72);

        for (let ring = 0; ring < 2; ring++) {
            // Position it offset along the normal to prevent z-fighting
            const offsetPos = new THREE.Vector3(x, y, z).addScaledVector(worldNormal, 0.04 + ring * 0.018);
            const baseOpacity = 0.88 - ring * 0.16;
            const shock = acquireShockwave(offsetPos, 0xffaa00, baseOpacity, worldNormal);

            shockwaves.push({
                mesh: shock,
                life: 0.68 + ring * 0.14,
                maxLife: 0.68 + ring * 0.14,
                maxScale: 7.0 + ring * 2.4,
                baseOpacity: baseOpacity,
                kind: 'blastRing'
            });
        }

        cameraShake = Math.max(cameraShake, 0.16 + strength * 0.12);
    }

    function spawnImpulse(t, immediate) {
        if (!immediate && t < nextImpulseAt) return;

        const marginX = GRID.width * 0.36;
        const marginZ = GRID.depth * 0.36;
        const x = (Math.random() - 0.5) * marginX * 2;
        const z = (Math.random() - 0.5) * marginZ * 2;
        const strength = 0.55 + Math.random() * 0.45;
        
        ensureImpactAssets();
        
        const driftX = (Math.random() - 0.5) * 2.2;
        const driftZ = 1.8 + Math.random() * 1.6;
        const fallTime = 0.82 + Math.random() * 0.22;
        const startX = x - driftX;
        const startZScene = z - 5.3 - driftZ;

        const mesh = new THREE.Mesh(window.sphereGeom, window.sphereMat);
        mesh.position.set(startX, 6, startZScene);
        scene.add(mesh);
        
        spheres.push({
            mesh: mesh,
            x: startX,
            y: 6,
            zScene: startZScene,
            vx: driftX / fallTime,
            vz: driftZ / fallTime,
            vy: -8 - Math.random() * 4,
            spinX: 2 + Math.random() * 4,
            spinZ: 1.2 + Math.random() * 3,
            strength: strength
        });

        nextImpulseAt = t + 1.2 + Math.random() * 1.7;
    }

    function pruneImpulses(t) {
        let write = 0;
        for (let read = 0; read < impulses.length; read++) {
            if (t - impulses[read].start <= IMPULSE_LIFETIME) {
                if (write !== read) impulses[write] = impulses[read];
                write++;
            }
        }
        impulses.length = write;
    }

    function updateParticles(dt, t) {
        for (let i = sprites.length - 1; i >= 0; i--) {
            let p = sprites[i];
            p.life -= dt;
            if (p.life <= 0) {
                releaseSprite(p.sprite);
                sprites.splice(i, 1);
            } else {
                const ratio = p.life / p.maxLife;
                p.sprite.material.opacity = p.baseOpacity * Math.pow(ratio, p.fadePower);
                const s = p.initialScale * (1 + p.expansion * (1 - ratio));
                p.sprite.scale.set(s, s, s);
                if (p.kind === 'vortexEmber') {
                    const dx = p.sprite.position.x;
                    const dz = p.sprite.position.z - (surface ? surface.position.z : -5.3);
                    const dist = Math.sqrt(dx * dx + dz * dz);
                    if (dist > 0.1) {
                        const rotSpeed = 3.6 / (dist + 0.8);
                        const angle = rotSpeed * dt;
                        const cos = Math.cos(angle);
                        const sin = Math.sin(angle);
                        const rx = dx * cos - dz * sin;
                        const rz = dx * sin + dz * cos;
                        const pull = 0.82;
                        p.sprite.position.x = rx * (1 - dt * pull);
                        p.sprite.position.z = rz * (1 - dt * pull) + (surface ? surface.position.z : -5.3);
                        p.sprite.position.y += (p.vy - 0.95) * dt;
                    }
                } else if (p.kind === 'robotDebrisShard') {
                    p.vy -= dt * 4.8;
                    p.sprite.position.x += p.vx * dt;
                    p.sprite.position.y += p.vy * dt;
                    p.sprite.position.z += p.vz * dt;
                } else {
                    p.sprite.position.x += p.vx * dt;
                    p.sprite.position.y += (p.vy + 0.12) * dt;
                    p.sprite.position.z += p.vz * dt;
                }
                p.sprite.material.rotation += p.spin * dt;
            }
        }

        for (let i = spheres.length - 1; i >= 0; i--) {
            let s = spheres[i];
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.zScene += s.vz * dt;
            s.mesh.position.set(s.x, s.y, s.zScene);
            s.mesh.rotation.x += s.spinX * dt;
            s.mesh.rotation.z += s.spinZ * dt;
            
            if (Math.random() < Math.min(1, dt * 46.8)) {
                createTrailParticle(s, 'trailCone');
            }
            if (Math.random() < Math.min(1, dt * 16.8)) {
                createTrailParticle(s, 'debrisSpark');
            }

            if (surface) {
                const worldPos = new THREE.Vector3(s.x, s.y, s.zScene);
                const localPos = worldPos.clone();
                surface.worldToLocal(localPos);
                
                const localHeight = heightAt(localPos.x, localPos.z, t);
                if (localPos.y <= localHeight) {
                    const localCollision = new THREE.Vector3(localPos.x, localHeight, localPos.z);
                    const worldCollision = surface.localToWorld(localCollision);
                    
                    addImpulse(localPos.x, localPos.z, s.strength * 1.38);
                    spawnImpactBurst(worldCollision.x, worldCollision.y, worldCollision.z, s.strength);
                    
                    scene.remove(s.mesh);
                    spheres.splice(i, 1);
                }
            } else {
                const gridZ = s.zScene + 5.3;
                if (s.y <= heightAt(s.x, gridZ, t) - 2.55) {
                    addImpulse(s.x, gridZ, s.strength * 1.38);
                    spawnImpactBurst(s.x, s.y, s.zScene, s.strength);
                    
                    scene.remove(s.mesh);
                    spheres.splice(i, 1);
                }
            }
        }
        
        for (let i = impactLights.length - 1; i >= 0; i--) {
            let l = impactLights[i];
            l.life = Math.max(0, l.life - dt);
            l.light.intensity = l.life > 0 ? l.baseIntensity * Math.pow(l.life / l.maxLife, 1.15) : 0;
        }
        
        for (let i = shockwaves.length - 1; i >= 0; i--) {
            let s = shockwaves[i];
            s.life -= dt;
            if (s.life <= 0) {
                releaseShockwave(s.mesh);
                shockwaves.splice(i, 1);
            } else {
                const progress = 1.0 - (s.life / s.maxLife);
                const scale = 1.0 + progress * (s.maxScale || 6.0);
                s.mesh.scale.set(scale, scale, scale);
                s.mesh.material.opacity = (s.baseOpacity || 0.8) * (1.0 - progress) * (1.0 - progress);
                s.mesh.position.y += dt * 0.08;
            }
        }
        
        fogPlanes.forEach(p => {
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.z += p.vz * dt;
            p.mesh.position.y = p.baseY + Math.sin(t * 0.5 + p.mesh.position.x) * 0.2;
            
            if (p.mesh.position.x > 15) {
                p.mesh.position.x = -15;
                p.mesh.position.z = -14 - Math.random() * 16;
            }
        });

        // Spawn ambient fireflies/embers floating upwards from the wave field
        if (active && Math.random() < Math.min(1, dt * 10.8) && sprites.length < 160) {
            const rx = (Math.random() - 0.5) * GRID.width;
            const rz = (Math.random() - 0.5) * GRID.depth;
            const h = heightAt(rx, rz, t);
            const ry = h + (surface ? surface.position.y : -2.55) + 0.08;
            
            // Pick ember color based on mode
            let emberColor = 0x7dd3fc; // Default ice blue
            if (currentMode === 0) {
                emberColor = 0xc084fc; // Purple during text mode
            } else if (currentMode === 2) {
                emberColor = 0xffa23a; // Fiery orange during meteor storm
            } else if (currentMode === 4) {
                emberColor = Math.random() < 0.5 ? 0xff4bb5 : 0x22d3ee; // Swirling pink/cyan in vortex mode
            } else if (h > 0.3) {
                emberColor = 0xb9d9ff; // Brighter highlights on peaks
            }
            
            createSmokeSprite(rx, ry, rz + (surface ? surface.position.z : -5.3), emberColor, 0.03 + Math.random() * 0.04, 1.8 + Math.random() * 1.4, {
                vx: currentMode === 4 ? 0 : (Math.random() - 0.5) * 0.4,
                vy: currentMode === 4 ? 0.02 + Math.random() * 0.08 : 0.35 + Math.random() * 0.45,
                vz: currentMode === 4 ? 0 : (Math.random() - 0.5) * 0.4,
                spin: (Math.random() - 0.5) * 2.5,
                opacity: 0.65,
                expansion: 0.08,
                fadePower: 1.4,
                kind: currentMode === 4 ? 'vortexEmber' : 'ember'
            });
        }
    }

    function buildTextMask() {
        if (textMask) return;

        textCanvas = document.createElement('canvas');
        textCanvas.width = textMaskSize.width;
        textCanvas.height = textMaskSize.height;
        const ctx = textCanvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.clearRect(0, 0, textCanvas.width, textCanvas.height);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 132px Inter, system-ui, sans-serif';
        ctx.fillText('AURA GO', textCanvas.width / 2, textCanvas.height / 2 + 8);
        // the glow keeps the sharp letters, the height gets a softened copy
        textGlow = ctx.getImageData(0, 0, textCanvas.width, textCanvas.height).data;
        ctx.clearRect(0, 0, textCanvas.width, textCanvas.height);
        ctx.filter = `blur(${TEXT_RELIEF_SOFTNESS}px)`;
        ctx.fillText('AURA GO', textCanvas.width / 2, textCanvas.height / 2 + 8);
        textMask = ctx.getImageData(0, 0, textCanvas.width, textCanvas.height).data;
        textLetters.length = 0;
        const spans = [0.06, 0.20, 0.34, 0.48, 0.60, 0.74, 0.88];
        for (let i = 0; i < spans.length; i++) {
            textLetters.push({ center: spans[i], delay: i * 0.18 });
        }
    }

    function sampleTextMask(x, z) {
        if (!textMask) return { alpha: 0, letterIndex: -1 };

        const u = clamp(x / textWorldWidth + 0.5, 0, 1);
        const v = clamp((z - TEXT_CENTRE_Z) / textWorldDepth + 0.5, 0, 1);
        const px = Math.floor(u * (textMaskSize.width - 1));
        const py = Math.floor(v * (textMaskSize.height - 1));
        const alpha = textMask[(py * textMaskSize.width + px) * 4 + 3] / 255;
        let letterIndex = -1;
        let nearest = Infinity;

        for (let i = 0; i < textLetters.length; i++) {
            const distance = Math.abs(u - textLetters[i].center);
            if (distance < nearest) {
                nearest = distance;
                letterIndex = i;
            }
        }

        return { alpha, letterIndex };
    }

    function textHeightAt(x, z, t) {
        const weight = Math.max(modeWeight(0, t), 0);
        if (weight <= 0.001) return 0;

        const sample = sampleTextMask(x, z);
        if (sample.alpha <= 0.02 || sample.letterIndex < 0) return 0;

        const elapsed = Math.max(0, modeElapsed(0, t) - textLetters[sample.letterIndex].delay);
        const rise = smoothstep(0, 1.4, elapsed);
        const overshoot = Math.sin(clamp(elapsed / 1.45, 0, 1) * Math.PI) * Math.exp(-elapsed * 0.9) * 0.34;
        const settle = 0.9 + Math.sin(t * 0.9 + sample.letterIndex * 0.7) * 0.08;
        const edgeLift = smoothstep(0.04, 0.6, sample.alpha);
        return edgeLift * (rise * TEXT_RELIEF_HEIGHT + overshoot * 0.2) * settle * weight;
    }

    function mouseHeightAt(x, z, t) {
        const weight = Math.max(modeWeight(1, t), 0);
        if (weight <= 0.001 || !mouseActive) return 0;

        const dx = x - mouseGridX;
        const dz = z - mouseGridZ;
        const distSq = dx * dx + dz * dz;
        const dist = Math.sqrt(distSq);
        const radius = mouseDown ? 3.4 : 2.5;
        const push = Math.exp(-distSq / radius) * (mouseDown ? 1.15 : 0.7);
        const ring = Math.sin(dist * 5.2 - t * 8.4) * Math.exp(-dist * 0.72) * 0.26;
        // the ring starts beside the pointer, like in the field (uMouseRound)
        return (push + ring * (1 - Math.exp(-distSq * 0.45))) * weight;
    }

    function colorPatternAt(pattern, x, z, height, t, target) {
        if (pattern === 0) {
            target.setHSL(((x + z) * 0.035 + t * 0.12) % 1, 0.9, 0.58);
        } else if (pattern === 1) {
            const distSq = x * x + z * z;
            const rings = Math.sin(Math.sqrt(distSq) * 1.9 - t * 5.1) * 0.5 + 0.5;
            target.setHSL(0.56 + rings * 0.25, 0.95, 0.48 + rings * 0.18);
        } else if (pattern === 2) {
            const fire = clamp((height + 0.9) / 1.8 + Math.sin(x * 0.8 + t * 4.2) * 0.12, 0, 1);
            target.setRGB(0.2 + fire * 1.2, 0.04 + fire * 0.42, fire * fire * 0.08);
        } else {
            const pulse = Math.pow(Math.sin(x * 1.2 - z * 0.9 + t * 7.5) * 0.5 + 0.5, 2.2);
            target.setRGB(0.08 + pulse * 0.35, 0.35 + pulse * 0.65, 0.75 + pulse * 0.25);
        }
    }

    function colorOverrideForPosition(x, z, height, t, target) {
        const weight = Math.max(modeWeight(3, t), 0);
        if (weight <= 0.001) {
            colorForHeight(height, target);
            return;
        }

        const cycle = modeElapsed(3, t) / COLOR_PATTERN_DURATION;
        const pattern = Math.floor(cycle) % 4;
        const cycleProgress = cycle - Math.floor(cycle);
        const nextPattern = (pattern + 1) % 4;
        const blend = smoothstep(1 - COLOR_PATTERN_FADE / COLOR_PATTERN_DURATION, 1, cycleProgress);

        colorPatternAt(pattern, x, z, height, t, colorAccent);
        if (blend > 0.001) {
            colorPatternAt(nextPattern, x, z, height, t, colorAccentNext);
            colorAccent.lerp(colorAccentNext, blend);
        }

        colorForHeight(height, target);
        target.lerp(colorAccent, weight * 0.88);
    }

    function colorVortexForPosition(x, z, height, t, target) {
        const weight = Math.max(modeWeight(4, t), 0);
        if (weight <= 0.001) return;

        const distSq = x * x + z * z;
        const dist = Math.sqrt(distSq);
        const angle = Math.atan2(z, x);
        const swirlVal = Math.sin(dist * 1.5 - angle * 2.0 - t * 5.5) * 0.5 + 0.5;

        // mix neon pink/magenta and electric blue
        colorAccent.setHSL(0.82 + swirlVal * 0.12, 0.95, 0.55); // pink to magenta
        colorAccentNext.setHSL(0.58, 0.95, 0.5); // electric blue

        colorAccent.lerp(colorAccentNext, Math.sin(dist * 0.8 - t * 2.0) * 0.5 + 0.5);
        target.lerp(colorAccent, weight * 0.88);
    }

    function vortexHeightAt(x, z, t) {
        const weight = Math.max(modeWeight(4, t), 0);
        if (weight <= 0.001) return 0;

        const distSq = x * x + z * z;
        const dist = Math.sqrt(distSq);
        const angle = Math.atan2(z, x);

        // swirling whirlpool waves
        const swirl = Math.sin(dist * 1.6 - angle * 2.0 - t * 5.5) * 0.36;
        // vortex funnel shape pulled down at the center and lifted around the walls
        const funnel = -0.9 * Math.exp(-distSq / 1.4) + 0.45 * Math.exp(-((dist - 3.2) * (dist - 3.2)) / 2.5);

        return (swirl + funnel) * weight;
    }

    function projectMouseToGrid(event) {
        if (!raycaster || !camera || !mousePlane || !canvas) return;

        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -(((event.clientY - rect.top) / rect.height) * 2 - 1)
        );
        const hit = new THREE.Vector3();
        raycaster.setFromCamera(ndc, camera);
        if (raycaster.ray.intersectPlane(mousePlane, hit)) {
            mouseGridX = clamp(hit.x, -GRID.width * 0.5, GRID.width * 0.5);
            mouseGridZ = clamp(hit.z - surface.position.z, -GRID.depth * 0.5, GRID.depth * 0.5);
            mouseActive = true;
        }
    }

    function onMouseMove(event) {
        projectMouseToGrid(event);
    }

    function onMouseDown(event) {
        mouseDown = true;
        projectMouseToGrid(event);
        ensureImpactAssets();
        addImpulse(mouseGridX, mouseGridZ, 1.35);
        spawnImpactBurst(mouseGridX, surface.position.y + 0.18, mouseGridZ + surface.position.z, 0.92);
    }

    function onMouseUp() {
        mouseDown = false;
    }

    function enterMode(mode, t) {
        if (mode === 0) {
            buildTextMask();
        } else if (mode === 1 && canvas) {
            mouseActive = false;
            mouseDown = false;
            canvas.style.pointerEvents = 'auto';
            canvas.classList.add('threedee-mouse-mode');
            window.addEventListener('mousemove', onMouseMove, true);
            window.addEventListener('mousedown', onMouseDown, true);
            window.addEventListener('mouseup', onMouseUp, true);
        } else if (mode === 2) {
            nextImpulseAt = Math.min(nextImpulseAt, t + 0.4);
        } else if (mode === 4) {
            // Mode 4 setup: spawn central energy blast
            ensureImpactAssets();
            spawnImpactBurst(0, surface ? surface.position.y + 0.5 : -2.0, surface ? surface.position.z : -5.3, 1.45);
        }
    }

    function exitMode(mode) {
        if (mode === 1 && canvas) {
            canvas.style.pointerEvents = 'none';
            canvas.classList.remove('threedee-mouse-mode');
            window.removeEventListener('mousemove', onMouseMove, true);
            window.removeEventListener('mousedown', onMouseDown, true);
            window.removeEventListener('mouseup', onMouseUp, true);
            mouseActive = false;
            mouseDown = false;
        }
    }

    function setMode(mode, t) {
        if (!active) return;
        const nextMode = ((mode % MODE_COUNT) + MODE_COUNT) % MODE_COUNT;
        if (nextMode === currentMode) return;
        const now = typeof t === 'number' ? t : globalTime;
        exitMode(currentMode);
        previousMode = currentMode;
        previousModeStartTime = modeStartTime;
        currentMode = nextMode;
        modeStartTime = now;
        modeTransitionStart = now;
        enterMode(currentMode, now);
    }

    function updateMode(dt, t) {
        if (previousMode >= 0 && t - modeTransitionStart >= MODE_FADE) {
            previousMode = -1;
        }
        if (t - modeStartTime >= MODE_DURATION) {
            setMode(currentMode + 1, t);
        }
        if (currentMode === 1 && mouseActive) {
            const interval = mouseDown ? 0.12 : 0.22;
            if (t - mouseLastImpulseAt >= interval) {
                addImpulse(mouseGridX, mouseGridZ, mouseDown ? 0.34 : 0.18);
                mouseLastImpulseAt = t;
            }
        }

        if (mouseGlow) {
            const glowWeight = modeWeight(1, t) * (mouseActive ? 1 : 0);
            mouseGlow.visible = glowWeight > 0.01;
            mouseGlow.position.set(mouseGridX, surface.position.y + 0.5, mouseGridZ + surface.position.z);
            mouseGlow.material.opacity = 0.34 * glowWeight;
            const scale = 0.85 + Math.sin(t * 8) * 0.08 + (mouseDown ? 0.35 : 0);
            mouseGlow.scale.set(scale, scale, scale);
        }
    }

    function heightAt(x, z, t, options) {
        const slowWave = Math.sin(x * 0.46 + t * 0.72) * 0.22;
        const crossWave = Math.sin(z * 0.68 - t * 0.58) * 0.18;
        const diagonalWave = Math.sin((x + z) * 0.32 + t * 0.42) * 0.12;
        let height = slowWave + crossWave + diagonalWave;
        const ignoreRobotOwner = options && options.ignoreRobotOwner;
        const ignoreRobotFeedbackWaves = options && options.ignoreRobotFeedbackWaves;

        for (const impulse of impulses) {
            const age = t - impulse.start;
            if (age < 0 || age > IMPULSE_LIFETIME) continue;
            const fade = Math.pow(1 - age / IMPULSE_LIFETIME, 1.4);
            if (fade < IMPULSE_FADE_CUTOFF) continue;

            const dx = x - impulse.x;
            const dz = z - impulse.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            const radius = age * 3.05;
            const ring = Math.sin((dist - radius) * 3.65);
            const envelope = Math.exp(-Math.abs(dist - radius) * 0.78);
            const strength = softClip(impulse.strength, 1.08);
            height += softClip(ring * envelope * fade * strength, 0.72) * (STAGE_RING_SCALE + (STAGE_STORM_SCALE - STAGE_RING_SCALE) * modeWeight(2, t));
        }

        height *= STAGE_SWELL;

        // Only evaluate mode-specific height contributions when that mode is active
        if (currentMode === 0 || previousMode === 0) height += textHeightAt(x, z, t);
        if (currentMode === 1 || previousMode === 1) height += mouseHeightAt(x, z, t);
        if (currentMode === 4 || previousMode === 4) height += vortexHeightAt(x, z, t);

        // Robot thruster downdraft and ripples under the robot
        if (!ignoreRobotFeedbackWaves && robotState) {
            const activeRobots = robotFleet.length ? robotFleet : [{ id: 'blue', state: robotState }];
            for (let ri = 0; ri < activeRobots.length; ri++) {
                const bot = activeRobots[ri];
                if (!bot || !bot.state) continue;
                const botOwner = bot.id || 'robot';
                if (ignoreRobotOwner && botOwner === ignoreRobotOwner) continue;
                const rx = x - (bot.state.px || bot.state.x);
                const rz = z - (bot.state.pz || bot.state.z);
                const distSq = rx * rx + rz * rz;
                // Skip far-away robots (Gaussian is negligible beyond ~2.5 units)
                if (distSq > 6.25) continue; // 2.5 * 2.5 = 6.25
                const flightWaveInfluence = robotWaveInfluenceForFlightHeight(bot.state.flightLift || 0);
                const hoverDepression = -0.2 * Math.exp(-distSq / 0.72);
                height += hoverDepression * flightWaveInfluence;
            }
        }

        if (!ignoreRobotFeedbackWaves) {
            height += robotThrusterRippleHeightAt(x, z, t, ignoreRobotOwner);
        }

        return height;
    }

    // launches and high flights level off under the ceiling instead of leaving the picture
    function softCeiling(y, limit) {
        const soft = 0.7;
        return y <= limit - soft ? y : limit - soft * Math.exp(-(y - limit + soft) / soft);
    }

    function robotWaveInfluenceForFlightHeight(flightLift) {
        return 1 - smoothstep(0.18, ROBOT_WAVE_DAMPING_HEIGHT, Math.max(0, flightLift || 0)) * 0.86;
    }

    function robotThrusterRippleHeightAt(x, z, t, ignoreOwner) {
        let height = 0;
        for (const ripple of robotThrusterRipples) {
            if (ignoreOwner && ripple.owner === ignoreOwner) continue;
            const age = t - ripple.start;
            if (age < 0 || age > ROBOT_THRUSTER_RIPPLE_LIFETIME) continue;

            const dx = x - ripple.x;
            const dz = z - ripple.z;
            const distSq = dx * dx + dz * dz;
            if (distSq > 3.24) continue; // Skip far ripples

            const dist = Math.sqrt(distSq);
            const progress = age / ROBOT_THRUSTER_RIPPLE_LIFETIME;
            const radius = 0.18 + age * 1.25;
            const delta = dist - radius;
            const ridge = Math.exp(-(delta * delta) / ROBOT_THRUSTER_RIPPLE_WIDTH);
            const wakeDelta = delta + 0.66;
            const trailingWake = Math.exp(-(wakeDelta * wakeDelta) / (ROBOT_THRUSTER_RIPPLE_WIDTH * 1.8));
            const rippleAttack = smoothstep(0, 0.18, age);
            const rippleRelease = 1 - smoothstep(0.58, 1, progress);
            const rippleFade = rippleAttack * rippleRelease * rippleRelease;
            height += (ridge - trailingWake * 0.32) * rippleFade * ripple.strength;
        }
        return softClip(height, 0.18);
    }

    function colorForHeight(height, target) {
        const normalized = Math.max(0, Math.min(1, (height + 0.75) / 1.5));
        target.copy(colorLow).lerp(colorMid, Math.min(1, normalized * 1.2));
        if (normalized > 0.55) {
            target.lerp(colorHigh, (normalized - 0.55) / 0.45 * 0.62);
        }
    }

    function createRobotConfig(options) {
        return {
            id: options.id,
            url: options.url,
            group: null,
            model: null,
            thrusterLight: null,
            modelBaseY: 0,
            lastChargeArc: -999,
            lastStunArc: -999,
            lastRepairAt: -999,
            loading: false,
            loaded: false,
            disposed: false,
            loadGeneration: -1,
            dracoLoader: null,
            loadWarned: false,
            loadRetryCount: 0,
            nextLoadRetryAt: 0,
            state: {
                x: options.x,
                z: options.z,
                y: 0,
                waterY: 0,
                yaw: 0,
                seed: options.seed == null ? Math.random() * Math.PI * 2 : options.seed,
                lastBounce: 0,
                lastShot: -999,
                lastSuperweaponAt: options.id === 'blue' ? 3.0 : 7.5,
                isSuperweaponCharging: false,
                recoil: 0,
                hitFlash: 0,
                hits: 0,
                empHits: 0,
                empReadyAt: 0,
                flightLift: 0,
                flightStartedAt: -999,
                flightDuration: ROBOT_FLIGHT_DURATION,
                flightPeak: ROBOT_FLIGHT_HEIGHT,
                nextFlightAt: NaN,
                lastThrusterRippleAt: -999,
                thrusterRipplePrimed: false,
                flightWasActive: false,
                pendingThrusterRipple: 0,
                evasionUntil: -999,
                evasionVector: new THREE.Vector2(0, 0),
                evasionThreat: null,
                smokeUntil: -999,
                lastDamageSmokeAt: -999,
                isBeamCharging: false,
                lastBeamAt: -999,
                shieldUntil: -999,
                shieldReadyAt: 4.0,
                shieldHitFlash: 0,
                blinkStartReal: -999,
                blinkUntilReal: -999,
                blinkFromX: 0,
                blinkFromZ: 0,
                blinkToX: 0,
                blinkToZ: 0,
                blinkFromGroupY: 0,
                blinkTrailLastAt: -999,
                blinkReadyAt: 8.0,
                rollUntil: -999,
                rollDirection: 1,
                dashUntil: -999,
                dashReadyAt: 3.0,
                dashVector: new THREE.Vector2(0, 0),
                burningUntil: -999,
                stunnedUntil: -999,
                lastBurnTickAt: -999,
                lastMineAt: options.id === 'red' ? 2.2 : 4.8,
                lastFuelDropAt: 1.8,
                px: options.x,
                pz: options.z
            },
            velocity: new THREE.Vector2(options.vx, options.vz),
            targetPosition: new THREE.Vector3(),
            surfaceNormal: new THREE.Vector3(0, 1, 0),
            targetQuaternion: new THREE.Quaternion(),
            composedQuaternion: new THREE.Quaternion(),
            headingQuaternion: new THREE.Quaternion(),
            swayQuaternion: new THREE.Quaternion(),
            forward: new THREE.Vector3(0, 0, 1),
            up: new THREE.Vector3(0, 1, 0),
            accentHex: options.accentHex,
            projectileHex: options.projectileHex,
            accentColor: new THREE.Color(options.accentHex),
            opponent: null,
            shieldFx: null,
            lookPoint: new THREE.Vector3(),
            frameDt: 0,
            unstackUntil: -999,
            shieldView: { intensity: 0, time: 0, anchor: new THREE.Vector3() },
            jets: null,
            jetView: { thrust: 0, time: 0, waterY: -2.55, levels: [-2.55, -2.55], velocity: new THREE.Vector3(), camera: null },
            rig: null,
            damage: null,
            animator: null,
            ghostPool: null,
            localBoxSize: null,
            muzzlePoint: new THREE.Vector3(),
            opponentAim: new THREE.Vector3(),
            opponentLook: new THREE.Vector3(),
            rollView: { t: 0, direction: 1 },
            view: {
                time: 0, dt: 0, velocity: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, 1), height: 0,
                phase: 'float', phaseT: 0, opponent: null, aiming: false, aimKind: null, beam: false, shield: 0,
                dash: 0, roll: null, blink: 0, stunned: false, burning: false, damage: 0, look: null,
                hold: false, truce: false, thinking: false, tempo: 1
            }
        };
    }

    function aliasPrimaryRobot(bot) {
        if (!bot) return;
        robotGroup = bot.group;
        robotModel = bot.model;
        robotThrusterLight = bot.thrusterLight;
        robotModelBaseY = bot.modelBaseY;
        robotLoading = bot.loading;
        robotLoaded = bot.loaded;
        robotLoadWarned = bot.loadWarned;
        robotTargetPosition = bot.targetPosition;
        robotSurfaceNormal = bot.surfaceNormal;
        targetQuaternion = bot.targetQuaternion;
        composedRobotQuaternion = bot.composedQuaternion;
        robotHeadingQuaternion = bot.headingQuaternion;
        robotSwayQuaternion = bot.swayQuaternion;
        robotForward = bot.forward;
        robotUp = bot.up;
        robotState = bot.state;
        robotVelocity = bot.velocity;
    }

    function ensureRobotPhysicsState() {
        if (!robotBounds) {
            robotBounds = {
                x: GRID.width * 0.5 - 1.7,
                z: GRID.depth * 0.5 - 1.35
            };
        }
        if (robotFleet.length === 0) {
            const blueRobot = createRobotConfig({
                id: 'blue',
                url: ROBOT_WHITE_MODEL_URL,
                x: -4.2,
                z: 0.6,
                vx: 0.5,
                vz: 0.2,
                accentHex: 0x22d3ee,
                projectileHex: 0x5cf6ff
            });
            const redRobot = createRobotConfig({
                id: 'red',
                url: ROBOT_RED_MODEL_URL,
                x: 3.2,
                z: 2.9,
                vx: -0.45,
                vz: -0.2,
                accentHex: 0xff3b6d,
                projectileHex: 0xff4f8a
            });
            blueRobot.opponent = redRobot;
            redRobot.opponent = blueRobot;
            if (cameraRig) {
                // fly in from just outside the anchors
                const layout = cameraRig.layout;
                blueRobot.state.x = blueRobot.state.px = layout.white.x - 0.9;
                blueRobot.state.z = blueRobot.state.pz = layout.white.z + 5.3;
                redRobot.state.x = redRobot.state.px = layout.red.x + 0.6;
                redRobot.state.z = redRobot.state.pz = layout.red.z + 5.3;
            }
            robotFleet.push(blueRobot, redRobot);
        }
        aliasPrimaryRobot(robotFleet[0]);
    }




    // The models are 1.0 high with the origin in the middle of their box; the group origin is their foot.
    function normalizeFloatingRobot(root, bot) {
        const targetSize = bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE;
        root.scale.setScalar(targetSize);
        root.position.set(0, targetSize * 0.5, 0);
        root.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(root);
        bot.localBoxSize = box.getSize(new THREE.Vector3());
        bot.modelBaseY = root.position.y;
        if (bot.id === 'blue') robotModelBaseY = root.position.y;

        const aim = box.getCenter(new THREE.Vector3());
        aim.y = box.min.y + (box.max.y - box.min.y) * 0.52;
        bot.aimPointLocal = root.worldToLocal(aim);
    }

    function loadFloatingRobot() {
        if (!scene) return;
        ensureRobotPhysicsState();
        robotFleet.forEach(loadRobotAsset);
        aliasPrimaryRobot(robotFleet[0]);
    }

    function resolveThreeDeeAssetURL(url) {
        const value = String(url || '').trim();
        if (!value || !value.startsWith('/') || value.startsWith('//') || /(?:[?&])v=/.test(value)) {
            return value;
        }
        const version = window.BUILD_VERSION || '';
        if (!version) return value;
        return value + (value.includes('?') ? '&' : '?') + 'v=' + encodeURIComponent(version);
    }

    function loadRobotAsset(bot) {
        if (!bot || bot.loaded || bot.loading || !scene) return;
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if ((bot.loadRetryCount || 0) >= MAX_ROBOT_LOAD_RETRIES || nowMs < (bot.nextLoadRetryAt || 0)) return;
        bot.disposed = false;
        if (!THREE.GLTFLoader || !THREE.DRACOLoader) {
            if (window.AuraChatThemeEffects && typeof window.AuraChatThemeEffects.ensure === 'function') {
                if (!bot.requestedThemeEffects) {
                    bot.requestedThemeEffects = true;
                    window.AuraChatThemeEffects.ensure('threedee');
                }
                return;
            }
            if (!bot.loadWarned) {
                console.warn('[ThreeDeeShader] GLTFLoader or DRACOLoader unavailable for ' + bot.url);
                bot.loadWarned = true;
                if (bot.id === 'blue') robotLoadWarned = true;
            }
            return;
        }

        bot.loading = true;
        const loadGeneration = sceneGeneration;
        bot.loadGeneration = loadGeneration;
        const group = new THREE.Group();
        const url = bot.id === 'blue' ? ROBOT_WHITE_MODEL_URL : ROBOT_RED_MODEL_URL;
        group.name = 'threedee-floating-robot-' + bot.id;
        group.visible = false;
        group.position.set(bot.state.x, surface.position.y + 0.7, bot.state.z + surface.position.z);
        scene.add(group);
        bot.group = group;

        const loader = new THREE.GLTFLoader();
        const dracoLoader = new THREE.DRACOLoader();
        if (loader.manager && typeof loader.manager.setURLModifier === 'function') {
            loader.manager.setURLModifier(resolveThreeDeeAssetURL);
        }
        if (dracoLoader.manager && typeof dracoLoader.manager.setURLModifier === 'function') {
            dracoLoader.manager.setURLModifier(resolveThreeDeeAssetURL);
        }
        dracoLoader.setDecoderPath('/js/vendor/draco/');
        loader.setDRACOLoader(dracoLoader);
        bot.dracoLoader = dracoLoader;

        if (bot.id === 'blue') {
            robotGroup = group;
            robotLoading = true;
            robotDracoLoader = dracoLoader;
        }

        const onLoad = function (gltf) {
            const model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
            disposeRobotLoader(bot, dracoLoader);
            if (bot.disposed || loadGeneration !== sceneGeneration || !scene || !group.parent) {
                bot.loading = false;
                if (bot.id === 'blue') robotLoading = false;
                if (model) disposeThreeObject(model);
                return;
            }
            if (!model) {
                bot.loading = false;
                if (bot.id === 'blue') robotLoading = false;
                scene.remove(group);
                bot.group = null;
                console.warn('[ThreeDeeShader] ' + bot.url + ' contained no scene');
                return;
            }
            let parts = null;
            try {
                parts = window.AuraThreeDeeStage.createRobotParts(gltf, {
                    id: bot.id,
                    size: bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE,
                    maxGhosts: MAX_BLINK_GHOSTS,
                    random: Math.random
                });
            } catch (err) {
                disposeThreeObject(model);
                onError(err);
                return;
            }
            bot.rig = parts.rig;
            bot.damage = parts.damage;
            bot.animator = parts.animator;
            bot.ghostPool = parts.ghosts;
            bot.model = model;
            normalizeFloatingRobot(model, bot);
            ensureRobotShield(bot);
            // flames live in world space: they bend and splash on the water
            bot.jets = window.AuraThreeDeeStage.createJets({
                nozzles: bot.rig.jets, field: stage && stage.field, kind: bot.id === 'red' ? 'red' : 'white', random: Math.random
            });
            scene.add(bot.jets.object);

            group.add(model);
            group.visible = true;
            bot.loaded = true;
            bot.loading = false;
            bot.loadRetryCount = 0;
            bot.nextLoadRetryAt = 0;
            if (bot.id === 'blue') {
                robotModel = model;
                robotLoaded = true;
                robotLoading = false;
            }
        };
        const onError = function (err) {
            disposeRobotLoader(bot, dracoLoader);
            bot.loading = false;
            if (bot.id === 'blue') robotLoading = false;
            if (scene) scene.remove(group);
            bot.group = null;
            if (!bot.disposed && loadGeneration === sceneGeneration) {
                bot.loadRetryCount = (bot.loadRetryCount || 0) + 1;
                const retryDelay = Math.min(4800, 950 * bot.loadRetryCount);
                bot.nextLoadRetryAt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + retryDelay;
                if (bot.loadRetryCount >= MAX_ROBOT_LOAD_RETRIES) {
                    console.warn('[ThreeDeeShader] Could not load floating robot ' + bot.url + ':', err);
                }
            }
        };

        loader.load(url, onLoad, undefined, onError);
    }

    function sampleSurfaceNormal(x, z, t, bot, options) {
        ensureRobotPhysicsState();
        const targetNormal = bot && bot.surfaceNormal ? bot.surfaceNormal : robotSurfaceNormal;
        const eps = 0.22;
        const sampleOptions = bot && bot.id ? { ignoreRobotOwner: bot.id, ignoreRobotFeedbackWaves: true } : { ignoreRobotFeedbackWaves: true };
        if (options) Object.assign(sampleOptions, options);
        const left = heightAt(clamp(x - eps, -robotBounds.x, robotBounds.x), z, t, sampleOptions);
        const right = heightAt(clamp(x + eps, -robotBounds.x, robotBounds.x), z, t, sampleOptions);
        const back = heightAt(x, clamp(z - eps, -robotBounds.z, robotBounds.z), t, sampleOptions);
        const front = heightAt(x, clamp(z + eps, -robotBounds.z, robotBounds.z), t, sampleOptions);
        targetNormal.set(left - right, eps * 2, back - front).normalize();
        return targetNormal;
    }

    // Water height exactly as the rendered mesh shows it (robot hover dips and thruster ripples included):
    // heightAt at the three corners of the mesh triangle under the point. The cell is split along the same
    // diagonal as PlaneGeometry (vertex 01 - vertex 10); a plain bilinear mix would differ on sharp ripples.
    function renderedWaterHeight(x, z, t) {
        const field = stage && stage.field;
        if (!field) return heightAt(x, z, t);
        const stepX = GRID.width / field.cols;
        const stepZ = GRID.depth / field.rows;
        const fx = (x + GRID.width * 0.5) / stepX;
        const fz = (z + GRID.depth * 0.5) / stepZ;
        const ix = clamp(Math.floor(fx), 0, field.cols - 1);
        const iz = clamp(Math.floor(fz), 0, field.rows - 1);
        const tx = clamp(fx - ix, 0, 1);
        const tz = clamp(fz - iz, 0, 1);
        const x0 = ix * stepX - GRID.width * 0.5;
        const z0 = iz * stepZ - GRID.depth * 0.5;
        const h10 = heightAt(x0 + stepX, z0, t);
        const h01 = heightAt(x0, z0 + stepZ, t);
        if (tx + tz <= 1) {
            const h00 = heightAt(x0, z0, t);
            return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
        }
        const h11 = heightAt(x0 + stepX, z0 + stepZ, t);
        return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
    }

    // Surface normal of the rendered water (heightfield-local frame), for tilting floating hazards.
    function hazardSurfaceNormal(x, z, t, target) {
        const out = target || _hazardNormal;
        const eps = 0.2;
        const minX = robotBounds ? -robotBounds.x : -Infinity;
        const maxX = robotBounds ? robotBounds.x : Infinity;
        const minZ = robotBounds ? -robotBounds.z : -Infinity;
        const maxZ = robotBounds ? robotBounds.z : Infinity;
        const left = renderedWaterHeight(clamp(x - eps, minX, maxX), z, t);
        const right = renderedWaterHeight(clamp(x + eps, minX, maxX), z, t);
        const back = renderedWaterHeight(x, clamp(z - eps, minZ, maxZ), t);
        const front = renderedWaterHeight(x, clamp(z + eps, minZ, maxZ), t);
        return out.set(left - right, eps * 2, back - front).normalize();
    }

    // largest |x| and the depth range (grid coordinates) in which a robot stays inside the picture
    const stageFence = { x: 0, minZ: 0, maxZ: 0 };

    function robotStageFence(stateZ) {
        if (!cameraRig || !surface) {
            stageFence.x = robotBounds.x;
            stageFence.minZ = -robotBounds.z;
            stageFence.maxZ = robotBounds.z;
            return stageFence;
        }
        stageFence.minZ = Math.max(-robotBounds.z, cameraRig.farZ - surface.position.z);
        // (0.8 short of the near edge of the water, or feet and flames slip behind the composer)
        stageFence.maxZ = Math.min(robotBounds.z, cameraRig.nearZ - 0.8 - surface.position.z);
        const worldZ = clamp(stateZ, stageFence.minZ, stageFence.maxZ) + surface.position.z;
        stageFence.x = Math.min(robotBounds.x, Math.max(0.9, cameraRig.halfWidth(worldZ, 0.97) - (0.8 - 0.4 * narrowness())));
        return stageFence;
    }

    function bounceFloatingRobotWithinBounds(t, bot) {
        const state = bot && bot.state ? bot.state : robotState;
        const velocity = bot && bot.velocity ? bot.velocity : robotVelocity;
        let bounced = false;
        const fence = robotStageFence(state.z);
        if (state.x > fence.x) {
            state.x = fence.x;
            if (velocity.x > 0) {
                velocity.x = -velocity.x * 0.88;
                bounced = true;
            }
        } else if (state.x < -fence.x) {
            state.x = -fence.x;
            if (velocity.x < 0) {
                velocity.x = -velocity.x * 0.88;
                bounced = true;
            }
        }

        if (state.z > fence.maxZ) {
            state.z = fence.maxZ;
            if (velocity.y > 0) {
                velocity.y = -velocity.y * 0.88;
                bounced = true;
            }
        } else if (state.z < fence.minZ) {
            state.z = fence.minZ;
            if (velocity.y < 0) {
                velocity.y = -velocity.y * 0.88;
                bounced = true;
            }
        }

        if (bounced && t - state.lastBounce > 0.16) {
            state.lastBounce = t;
            addImpulse(state.x, state.z, bot && bot.id === 'red' ? 0.38 : 0.32);
            cameraShake = Math.max(cameraShake, bot && bot.id === 'red' ? 0.045 : 0.035);
        }
    }

    // Keeps a dropped mine or slick on water that is inside the picture. point: { x, z } in grid coordinates.
    const hazardDrop = { x: 0, z: 0 };

    function visibleWaterPoint(x, z) {
        hazardDrop.x = x;
        hazardDrop.z = z;
        if (cameraRig && surface) {
            hazardDrop.z = clamp(z, cameraRig.farZ - surface.position.z, cameraRig.nearZ - surface.position.z - 0.55);
            const half = Math.max(0.6, cameraRig.halfWidth(hazardDrop.z + surface.position.z, 0.84));
            hazardDrop.x = clamp(x, -half, half);
        }
        return hazardDrop;
    }

    function robotPassActive(bot, t) {
        return duelPass.attacker === bot && t < duelPass.startedAt + ROBOT_STAGE_PASS_DURATION * 0.66;
    }

    // Close passes: every so often one robot crosses the picture to the other side, brushes past the
    // opponent (where dashes, mines and slicks happen) and returns to its anchor.
    function updateDuelPass(t) {
        if (duelPass.attacker) {
            if (t >= duelPass.until || robotIsIncapacitated(duelPass.attacker, t) || duelHeld()) {
                // a charge that was stopped in its first half is tried again soon by the same robot
                const cutShort = t - duelPass.startedAt < ROBOT_STAGE_PASS_DURATION * 0.5;
                if (cutShort) duelPass.turn--;
                duelPass.attacker = null;
                duelPass.nextAt = t + (cutShort ? 2.5
                    : ROBOT_STAGE_PASS_MIN_GAP + Math.random() * (ROBOT_STAGE_PASS_MAX_GAP - ROBOT_STAGE_PASS_MIN_GAP));
            }
            return;
        }
        if (t < duelPass.nextAt || duelHeld()) return;
        const attacker = robotFleet[duelPass.turn % 2];
        if (!attacker || robotIsIncapacitated(attacker, t)) return;
        duelPass.turn++;
        duelPass.attacker = attacker;
        duelPass.laneZ = passLaneZ(attacker);
        duelPass.across = false;
        duelPass.startedAt = t;
        duelPass.until = t + ROBOT_STAGE_PASS_DURATION;
        if (attacker.state.isAiming && !attacker.state.isSuperweaponCharging && !attacker.state.isBeamCharging) {
            attacker.state.isAiming = false;
        }
    }

    // The depth on which `bot` can pass its opponent: behind it, or in front when there is no room behind.
    function passLaneZ(bot) {
        const foeZ = bot.opponent.state.z;
        const fence = robotStageFence(foeZ);
        return foeZ - ROBOT_PASS_LANE_GAP >= fence.minZ ? foeZ - ROBOT_PASS_LANE_GAP : foeZ + ROBOT_PASS_LANE_GAP;
    }

    // Soft anchors: white left, red right, with a slow wander around them.
    function steerRobotTowardDuel(bot, dt, t) {
        if (bot) bot.frameDt = dt;
        if (!bot || !bot.opponent || !bot.opponent.state) return;
        const dx = bot.opponent.state.x - bot.state.x;
        const dz = bot.opponent.state.z - bot.state.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < 0.001) return;

        const nx = dx / dist;
        const nz = dz / dist;
        const white = bot.id === 'blue';
        const side = white ? -1 : 1;
        let homeX = white ? -3.3 : 2.3;
        let homeZ = white ? 1.0 : 3.2;
        let foeX = -homeX;
        if (cameraRig && surface) {
            const own = white ? cameraRig.layout.white : cameraRig.layout.red;
            const other = white ? cameraRig.layout.red : cameraRig.layout.white;
            homeZ = own.z - surface.position.z;
            // the anchor is a place in the picture: farther away it lies farther out in the world
            const eye = cameraRig.nearZ + 4.1;
            const depth = eye - (bot.state.z + surface.position.z);
            homeX = own.x * clamp(depth / (eye - own.z), 0.85, 1.5);
            foeX = other.x;
        }
        let targetX = homeX + Math.sin(t * 0.37 + bot.state.seed) * 0.22;
        let targetZ = homeZ + Math.cos(t * 0.29 + bot.state.seed * 2.0) * 0.3;
        let stiffness = 1.9;
        let damping = 1.7;
        const wrongSide = (bot.state.x - bot.opponent.state.x) * side < ROBOT_ROOM_SIDE;
        if (robotPassActive(bot, t)) {
            // first into the lane, then past the opponent
            if (Math.abs(dz) >= ROBOT_ROOM_DEPTH) duelPass.across = true;
            targetX = duelPass.across ? foeX - side * 1.2 : homeX * 0.85;
            targetZ = duelPass.laneZ;
            stiffness = 3.6;
            damping = 0.9;
        } else if (duelPass.attacker === bot) {
            stiffness = 3.0;
            if (wrongSide) targetZ = duelPass.laneZ;
        } else if (duelPass.attacker) {
            targetX = homeX * 1.05;
        } else if (wrongSide && white) {
            targetZ = passLaneZ(bot);
        }
        // the middle belongs to the text: a robot that drifts into it is pulled back harder
        // and one that recoil has thrown towards the edge comes back before it is cut off
        const out = bot.state.x * side;
        bot.hurry = (!duelPass.attacker && out < homeX * side * 0.8) || (wrongSide && !robotPassActive(bot, t));
        if (!duelPass.attacker && (out < homeX * side * 0.85 || out > homeX * side + 0.45)) {
            stiffness = 3.4;
            damping = 2.1;
        }
        bot.velocity.x += ((targetX - bot.state.x) * stiffness - bot.velocity.x * damping) * dt;
        bot.velocity.y += ((targetZ - bot.state.z) * stiffness - bot.velocity.y * damping) * dt;

        const orbit = white ? 1 : -1;
        bot.velocity.x += -nz * orbit * 0.12 * dt;
        bot.velocity.y += nx * orbit * 0.22 * dt;

        if (dist < 1.55) {
            bot.velocity.x -= nx * 0.62 * dt;
            bot.velocity.y -= nz * 0.62 * dt;
        }

        const closeWeight = 1 - clamp(dist / ROBOT_DUEL_DISTANCE, 0, 1);
        bot.velocity.x += Math.sin(t * 1.7 + bot.state.seed) * closeWeight * 0.03 * dt;
        bot.velocity.y += Math.cos(t * 1.9 + bot.state.seed) * closeWeight * 0.03 * dt;
    }

    // 0 on wide pages, 1 on upright ones (the same ramp as the camera anchors)
    function narrowness() {
        return cameraRig ? clamp((1.5 - cameraRig.view.aspect) / 0.75, 0, 1) : 0;
    }

    let stackedSince = -1;

    // where a robot stands across the picture, -1 to 1
    function screenSide(bot) {
        const depth = camera.position.z - (bot.state.z + surface.position.z);
        return (bot.state.x - camera.position.x) / (cameraRig.view.tanH * Math.max(1, depth));
    }

    // At different depths one may cover the other, but not for long: then the one on the way (or both) hurry on.
    function unstackRobots(a, b, t) {
        if (!cameraRig || !surface || Math.abs(screenSide(a) - screenSide(b)) > 0.24) {
            stackedSince = -1;
            return;
        }
        if (stackedSince < 0 || t < stackedSince) stackedSince = t;
        if (t - stackedSince < 0.1) return;
        const attacker = duelPass.attacker;
        for (let i = 0; i < robotFleet.length; i++) {
            const bot = robotFleet[i];
            const passing = attacker && robotPassActive(attacker, t);
            if (passing && bot !== attacker) continue;
            const home = bot.id === 'blue' ? -1 : 1;
            let way = home;
            if (passing) {
                // past an opponent at the edge there is no room: back to the middle; else straight through
                const foe = screenSide(bot.opponent);
                way = Math.abs(foe) > 0.45 ? -Math.sign(foe) : (Math.sign(screenSide(bot) - foe) || -home);
            }
            bot.velocity.x += way * 14 * bot.frameDt;
            // and a direct step, which no spring can hold back
            bot.state.x += way * 1.4 * bot.frameDt;
            bot.state.px = bot.state.x;
            bot.unstackUntil = t + 0.3;
        }
    }

    // Neither robot stands on the other: at a similar depth they keep their distance sideways, so a crossing
    // only happens one in front of the other.
    function keepRobotsApart(t) {
        if (robotFleet.length < 2) return;
        const a = robotFleet[0];
        const b = robotFleet[1];
        if (!a.group || !b.group || robotIsBlinking(a) || robotIsBlinking(b)) return;
        if (Math.abs(b.state.z - a.state.z) >= ROBOT_ROOM_DEPTH) {
            unstackRobots(a, b, t);
            return;
        }
        const dashing = a.state.dashUntil > t || b.state.dashUntil > t;
        const dx = b.state.x - a.state.x;
        const need = (dashing ? ROBOT_ROOM_DASH_SIDE : ROBOT_ROOM_SIDE) - Math.abs(dx);
        if (need <= 0) return;
        const order = dx >= 0 ? 1 : -1;
        a.state.x -= order * need * 0.5;
        b.state.x += order * need * 0.5;
        a.state.px = a.state.x;
        b.state.px = b.state.x;
        if ((b.velocity.x - a.velocity.x) * order < 0) {
            a.velocity.x = b.velocity.x = (a.velocity.x + b.velocity.x) * 0.5;
        }
    }

    function scheduleNextRobotFlight(bot, t) {
        if (!bot || !bot.state) return;
        const span = ROBOT_FLIGHT_MAX_INTERVAL - ROBOT_FLIGHT_MIN_INTERVAL;
        const stagger = bot.id === 'red' ? 1.15 : 0;
        const firstDelay = bot.state.nextFlightAt !== bot.state.nextFlightAt ? 2.2 + Math.random() * 3.2 : 0;
        bot.state.nextFlightAt = t + firstDelay + ROBOT_FLIGHT_MIN_INTERVAL + Math.random() * span + stagger;
    }

    function robotFlightRiseProgress(bot, progress) {
        const riseSpeed = bot && bot.id === 'blue'
            ? ROBOT_WHITE_FLIGHT_RISE_SPEED
            : ROBOT_RED_FLIGHT_RISE_SPEED;
        return progress < 0.5 ? Math.min(0.5, progress * riseSpeed) : progress;
    }

    function updateRobotFlight(bot, t) {
        if (!bot || !bot.state) return;
        const state = bot.state;
        if (!Number.isFinite(state.nextFlightAt)) {
            scheduleNextRobotFlight(bot, t);
        }

        if (state.flightStartedAt < 0 && t >= state.nextFlightAt) {
            state.flightStartedAt = t;
            state.flightDuration = ROBOT_FLIGHT_DURATION * (0.84 + Math.random() * 0.34);
            const flightHeightRange = ROBOT_FLIGHT_MAX_HEIGHT - ROBOT_FLIGHT_HEIGHT;
            state.flightPeak = ROBOT_FLIGHT_HEIGHT + Math.random() * flightHeightRange;
            state.flightPeak *= bot.id === 'red' ? 1.08 : 0.96;
        }

        if (state.flightStartedAt >= 0) {
            const progress = clamp((t - state.flightStartedAt) / state.flightDuration, 0, 1);
            const riseProgress = robotFlightRiseProgress(bot, progress);
            const rise = Math.sin(riseProgress * Math.PI);
            const hoverBeat = 1 + Math.sin(progress * Math.PI * 4 + state.seed) * 0.035;
            state.flightLift = Math.max(0, rise * state.flightPeak * hoverBeat);
            if (progress >= 1) {
                state.flightStartedAt = -999;
                state.flightLift = 0;
                scheduleNextRobotFlight(bot, t);
            }
        } else {
            state.flightLift = Math.max(0, (state.flightLift || 0) * 0.82);
        }
    }

    function addRobotThrusterRipple(bot, t, strengthScale) {
        if (!bot || !bot.state) return;
        const flightWaveInfluence = robotWaveInfluenceForFlightHeight(bot.state.flightLift || 0);
        const owner = bot.id || 'robot';
        const lastRippleAt = Number.isFinite(bot.state.lastThrusterRippleAt) ? bot.state.lastThrusterRippleAt : -999;
        if (t - lastRippleAt < ROBOT_THRUSTER_RIPPLE_MIN_GAP) {
            return false;
        }

        let activeForRobot = 0;
        for (const ripple of robotThrusterRipples) {
            const age = t - ripple.start;
            if (ripple.owner === owner && age >= 0 && age <= ROBOT_THRUSTER_RIPPLE_LIFETIME) {
                activeForRobot++;
            }
        }
        if (activeForRobot >= ROBOT_THRUSTER_RIPPLE_MAX_ACTIVE_PER_ROBOT) {
            return false;
        }

        const rippleScale = strengthScale == null ? 1 : clamp(strengthScale, 0.35, 1.35);
        const strength = (bot.id === 'red' ? 0.078 : 0.056) * flightWaveInfluence * rippleScale;
        if (strength < 0.012) {
            return false;
        }

        robotThrusterRipples.push({
            owner,
            x: bot.state.x,
            z: bot.state.z,
            start: t,
            strength
        });
        while (robotThrusterRipples.length > MAX_ROBOT_THRUSTER_RIPPLES) {
            robotThrusterRipples.shift();
        }
        bot.state.lastThrusterRippleAt = t;
        return true;
    }

    function updateRobotThrusterRipples(t) {
        let write = 0;
        for (let read = 0; read < robotThrusterRipples.length; read++) {
            if (t - robotThrusterRipples[read].start <= ROBOT_THRUSTER_RIPPLE_LIFETIME) {
                if (write !== read) robotThrusterRipples[write] = robotThrusterRipples[read];
                write++;
            }
        }
        robotThrusterRipples.length = write;
    }

    function robotIsBurning(bot, t) {
        const now = typeof t === 'number' ? t : globalTime;
        return !!(bot && bot.state && (bot.state.burningUntil || -999) > now);
    }

    function robotIsStunned(bot, t) {
        const now = typeof t === 'number' ? t : globalTime;
        return !!(bot && bot.state && (bot.state.stunnedUntil || -999) > now);
    }

    function robotIsIncapacitated(bot, t) {
        return robotIsBurning(bot, t) || robotIsStunned(bot, t);
    }

    function updateRobotPositionPhase(bot, dt, t, index) {
        if (!bot) return;
        if (bot.id === 'blue') aliasPrimaryRobot(bot);
        if (!bot.loaded || !bot.group) return;
        const incapacitated = robotIsIncapacitated(bot, t);
        const wasFlightActive = bot.state.flightWasActive === true;
        let pendingThrusterRipple = Math.max(0, bot.state.pendingThrusterRipple || 0);
        updateRobotFlight(bot, t);
        if (incapacitated) {
            bot.state.isAiming = false;
            bot.state.isSuperweaponCharging = false;
            bot.state.isBeamCharging = false;
            bot.state.dashUntil = -999;
            bot.state.evasionUntil = -999;
            bot.state.flightLift = Math.max(0, (bot.state.flightLift || 0) * Math.max(0, 1 - dt * 3.8));
        }
        const isFlightActive = (bot.state.flightLift || 0) > 0.06 || bot.state.flightStartedAt >= 0;
        if (!bot.state.thrusterRipplePrimed) {
            pendingThrusterRipple = Math.max(pendingThrusterRipple, 0.55);
            bot.state.thrusterRipplePrimed = true;
        }
        if (!wasFlightActive && isFlightActive) {
            pendingThrusterRipple = Math.max(pendingThrusterRipple, 1);
        } else if (wasFlightActive && !isFlightActive) {
            pendingThrusterRipple = Math.max(pendingThrusterRipple, 0.78);
        }
        bot.state.flightWasActive = isFlightActive;
        if (wasFlightActive !== isFlightActive) {
            sound('splash', bot.group.position);
            splashUnder(bot, t, bot.id === 'red' ? 40 : 24, 2.2);
        }
        bot.state.pendingThrusterRipple = pendingThrusterRipple;

        const driftX = Math.sin(t * 0.54 + bot.state.z * 0.72 + bot.state.seed) * 0.16;
        const driftZ = Math.cos(t * 0.49 + bot.state.x * 0.61 + index * 0.9) * 0.14;
        bot.velocity.x += driftX * dt;
        bot.velocity.y += driftZ * dt;
        if (!incapacitated) {
            steerRobotTowardDuel(bot, dt, t);
        } else {
            bot.velocity.multiplyScalar(Math.max(0, 1 - dt * 3.2));
            if (robotIsBurning(bot, t)) {
                bot.velocity.x += Math.sin(t * 14.0 + bot.state.seed) * dt * 0.45;
                bot.velocity.y += Math.cos(t * 12.5 + bot.state.seed) * dt * 0.45;
            }
        }

        if (bot.state.evasionUntil > t) {
            const evasionFade = clamp((bot.state.evasionUntil - t) / ROBOT_SUPERWEAPON_EVASION_DURATION, 0, 1);
            bot.velocity.x += bot.state.evasionVector.x * ROBOT_SUPERWEAPON_EVASION_FORCE * dt * (0.55 + evasionFade * 0.45);
            bot.velocity.y += bot.state.evasionVector.y * ROBOT_SUPERWEAPON_EVASION_FORCE * dt * (0.55 + evasionFade * 0.45);
            pendingThrusterRipple = Math.max(pendingThrusterRipple, 1.18);
        } else if (bot.state.evasionThreat) {
            bot.state.evasionThreat = null;
            if (bot.state.evasionVector) bot.state.evasionVector.set(0, 0);
        }
        if (bot.state.dashUntil > t && bot.state.dashVector) {
            bot.velocity.x += bot.state.dashVector.x * ROBOT_DASH_FORCE * dt;
            bot.velocity.y += bot.state.dashVector.y * ROBOT_DASH_FORCE * dt;
            pendingThrusterRipple = Math.max(pendingThrusterRipple, 1.1);
        }
        bot.state.pendingThrusterRipple = pendingThrusterRipple;

        const speed = bot.velocity.length();
        // back off the text as fast as a charge, otherwise at cruising pace
        const maxSpeed = robotPassActive(bot, t) ? ROBOT_STAGE_PASS_SPEED : (bot.unstackUntil > t ? 3.2 : (bot.hurry ? 2.4 : 1.34));
        if (speed > maxSpeed) {
            // Smoothly decay velocity towards maxSpeed instead of hard clamping instantly
            // This allows high-impulse hits to propel the robot far away and slide naturally.
            const drag = 3.2;
            bot.velocity.multiplyScalar(Math.max(maxSpeed / speed, 1 - dt * drag));
        }
        if (speed < 0.42) {
            bot.velocity.x += Math.sin(t + bot.state.seed) * dt * 0.22;
            bot.velocity.y += Math.cos(t * 0.8 + bot.state.seed) * dt * 0.22;
        }

        if (bot.state.isAiming) {
            bot.velocity.multiplyScalar(Math.max(0, 1 - dt * 5.0));
        }

        bot.state.x += bot.velocity.x * dt;
        bot.state.z += bot.velocity.y * dt;
        bounceFloatingRobotWithinBounds(t, bot);
        bot.state.px = bot.state.x;
        bot.state.pz = bot.state.z;
    }

    function updateRobotVisualsPhase(bot, dt, t, index) {
        if (!bot || !bot.loaded || !bot.group) return;
        if (bot.id === 'blue') aliasPrimaryRobot(bot);
        const pendingThrusterRipple = bot.state.pendingThrusterRipple || 0;
        const flightWaveInfluence = robotWaveInfluenceForFlightHeight(bot.state.flightLift || 0);
        const burning = robotIsBurning(bot, t);
        const stunned = robotIsStunned(bot, t);

        const sampleOptions = bot && bot.id ? { ignoreRobotOwner: bot.id, ignoreRobotFeedbackWaves: true } : { ignoreRobotFeedbackWaves: true };
        const sampledWaterY = bot.id === 'blue' ? heightAt(robotState.x, robotState.z, t, sampleOptions) : heightAt(bot.state.x, bot.state.z, t, sampleOptions);
        const previousWaterY = Number.isFinite(bot.state.visualWaterY) ? bot.state.visualWaterY : sampledWaterY;
        bot.state.visualWaterY = previousWaterY + (sampledWaterY - previousWaterY) * clamp(dt * 3.4, 0, 1);
        const waterY = bot.state.visualWaterY;
        bot.state.waterY = waterY;
        bot.state.recoil = Math.max(0, (bot.state.recoil || 0) - dt * 1.8);
        bot.state.hitFlash = Math.max(0, (bot.state.hitFlash || 0) - dt * 1.5);

        if (burning) burnRobot(bot, dt);
        if (stunned && !burning && t - (bot.state.lastBurnTickAt || -999) >= ROBOT_INCAPACITATED_FIRE_INTERVAL) {
            bot.state.lastBurnTickAt = t;
            const center = robotAimPoint(bot);
            const angle = Math.random() * Math.PI * 2;
            const r = 0.25 + Math.random() * 0.38;
            createSmokeSprite(
                center.x + Math.cos(angle) * r,
                center.y + (Math.random() - 0.5) * 0.42,
                center.z + Math.sin(angle) * r,
                Math.random() < 0.45 ? 0xe0f2fe : (Math.random() < 0.6 ? 0x38bdf8 : 0xc084fc),
                0.065 + Math.random() * 0.06,
                0.22 + Math.random() * 0.18,
                {
                    vx: (Math.random() - 0.5) * 0.9,
                    vy: (Math.random() - 0.5) * 0.7,
                    vz: (Math.random() - 0.5) * 0.9,
                    spin: (Math.random() - 0.5) * 14,
                    opacity: 0.94,
                    expansion: 0.55,
                    fadePower: 1.5,
                    kind: 'robotStasisSpark'
                }
            );
        }

        const hover = bot.id === 'red' ? ROBOT_RED_HOVER : ROBOT_WHITE_HOVER;
        bot.state.y = surface.position.y + waterY * flightWaveInfluence + hover + (bot.state.flightLift || 0) * STAGE_FLIGHT_SCALE + bot.state.recoil * 0.14 + Math.sin(t * 1.9 + bot.state.seed) * 0.06;
        if (cameraRig) bot.state.y = softCeiling(bot.state.y, cameraRig.ceiling(bot.state.z + surface.position.z) - (bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE) * bot.group.scale.x);
        bot.targetPosition.set(bot.state.x, bot.state.y, bot.state.z + surface.position.z);
        if (bot.id === 'blue') {
            robotGroup.position.lerp(robotTargetPosition, clamp(dt * 4.6, 0, 1));
        } else {
            bot.group.position.lerp(bot.targetPosition, clamp(dt * 4.6, 0, 1));
        }

        const normal = sampleSurfaceNormal(bot.state.x, bot.state.z, t, bot, sampleOptions);
        normal.lerp(bot.up, 1 - flightWaveInfluence).normalize();
        // at rest both show three quarters of their face: towards the opponent and the camera
        const targetForward = _scratchVec3.set(0, 0, 0);
        const speedSq = bot.velocity.lengthSq();
        // only an advance turns it into its flight: backing off or strafing it keeps facing the other one
        const advancing = bot.opponent && bot.opponent.state && (bot.velocity.x * (bot.opponent.state.x - bot.state.x) +
            bot.velocity.y * (bot.opponent.state.z - bot.state.z)) > 0;
        if (speedSq > 0.55 && (advancing || !bot.opponent)) {
            targetForward.set(bot.velocity.x, 0, bot.velocity.y).normalize();
        } else if (camera && bot.opponent && bot.opponent.state) {
            const ox = bot.opponent.state.x - bot.state.x;
            const oz = bot.opponent.state.z - bot.state.z;
            const cx = camera.position.x - bot.state.x;
            const cz = camera.position.z - (bot.state.z + surface.position.z);
            const ol = Math.hypot(ox, oz) || 1;
            const cl = Math.hypot(cx, cz) || 1;
            targetForward.set(ox / ol * 0.5 + cx / cl * 0.5, 0, oz / ol * 0.5 + cz / cl * 0.5).normalize();
        } else {
            targetForward.copy(bot.forward);
        }

        if (bot.opponent && bot.opponent.state) {
            const duelVector = _duelVector.set(bot.opponent.state.x - bot.state.x, 0, bot.opponent.state.z - bot.state.z);
            const duelDistance = Math.max(0.001, duelVector.length());
            if (bot.state.isAiming) {
                duelVector.normalize();
                targetForward.copy(duelVector);
            } else if (duelDistance < ROBOT_DUEL_DISTANCE) {
                duelVector.normalize();
                const blend = clamp((ROBOT_DUEL_DISTANCE - duelDistance) / 2.8, 0, 0.78);
                targetForward.lerp(duelVector, blend).normalize();
            }
        }

        const lerpSpeed = bot.state.isAiming ? 15.0 : 6.0;
        bot.forward.lerp(targetForward, clamp(dt * lerpSpeed, 0, 1)).normalize();

        // the group only carries position, heading and wave tilt; bob, sway and roll belong to the animator.
        // The body never turns its back: the face stays in sight while the aim (bot.forward) runs free.
        const heading = turnTowards(bot, Math.atan2(bot.forward.x, bot.forward.z), ROBOT_BODY_TURN);
        if (bot.id === 'blue') {
            robotHeadingQuaternion.setFromAxisAngle(robotUp, heading);
            composedRobotQuaternion.setFromUnitVectors(robotUp, normal).multiply(robotHeadingQuaternion);
            targetQuaternion.slerp(composedRobotQuaternion, clamp(dt * 8, 0, 1));
            robotGroup.quaternion.slerp(targetQuaternion, clamp(dt * 9, 0, 1));
        } else {
            bot.headingQuaternion.setFromAxisAngle(bot.up, heading);
            bot.composedQuaternion.setFromUnitVectors(bot.up, normal).multiply(bot.headingQuaternion);
            bot.targetQuaternion.slerp(bot.composedQuaternion, clamp(dt * 8, 0, 1));
            bot.group.quaternion.slerp(bot.targetQuaternion, clamp(dt * 9, 0, 1));
        }

        if (!bot.thrusterLight) {
            // the light of the flame: red burns orange
            bot.thrusterLight = new THREE.PointLight(bot.id === 'red' ? 0xff6a1f : bot.accentHex, 1.8, 5);
            bot.thrusterLight.position.set(0, -0.2, 0);
            if (bot.id === 'red') {
                bot.thrusterLight.decay = 1;            // reaches up the legs and the belly
                bot.thrusterLight.position.set(0, 0.05, 0.45);
            }
            bot.group.add(bot.thrusterLight);
            if (bot.id === 'blue') robotThrusterLight = bot.thrusterLight;
        }
        bot.thrusterLight.intensity = 1.4 + (bot.state.flightLift || 0) * 0.9 + bot.state.hitFlash * 2.2 + Math.sin(t * 32 + bot.state.seed) * 0.35 + Math.sin(t * 4.8) * 0.15;

        if (pendingThrusterRipple > 0) {
            addRobotThrusterRipple(bot, t, pendingThrusterRipple);
        }
    }

    // yaw from the robot to the camera, turned towards `yaw` by at most `limit`
    function turnTowards(bot, yaw, limit) {
        const toCamera = camera ? Math.atan2(camera.position.x - bot.group.position.x, camera.position.z - bot.group.position.z) : 0;
        const off = Math.atan2(Math.sin(yaw - toCamera), Math.cos(yaw - toCamera));
        return toCamera + clamp(off, -limit, limit);
    }

    // where the head looks: at the opponent, but never so far round that the visor is lost
    function headLookPoint(bot) {
        const at = bot.group.position;
        const other = bot.opponent && bot.opponent.group ? bot.opponent.group.position : null;
        const yaw = turnTowards(bot, other ? Math.atan2(other.x - at.x, other.z - at.z) : 0, ROBOT_HEAD_TURN);
        const size = bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE;
        return bot.lookPoint.set(at.x + Math.sin(yaw) * 4, at.y + size * 0.76, at.z + Math.cos(yaw) * 4);
    }

    function updateRobotAnimator(bot, dt, t) {
        if (!bot || !bot.loaded || !bot.group || !bot.animator) return;
        const state = bot.state;
        const view = bot.view;
        view.time = t;
        view.dt = dt;
        view.velocity.set(bot.velocity.x, 0, bot.velocity.y);
        view.forward.copy(bot.forward);
        view.height = bot.group.position.y - (surface.position.y + state.waterY);

        view.phase = 'float';
        view.phaseT = 0;
        if (state.flightStartedAt >= 0 || (state.flightLift || 0) > 0.06) {
            const progress = clamp((t - state.flightStartedAt) / state.flightDuration, 0, 1);
            if (progress < 0.22) {
                view.phase = 'takeoff';
                view.phaseT = progress / 0.22;
            } else if (progress > 0.78) {
                view.phase = 'landing';
                view.phaseT = (progress - 0.78) / 0.22;
            } else {
                view.phase = 'flight';
            }
        }

        const opponent = bot.opponent;
        view.opponent = opponent && opponent.group ? bot.opponentAim.copy(robotAimPoint(opponent)) : null;
        view.aiming = !!state.isAiming;
        view.aimKind = !state.isAiming ? null : (state.isSuperweaponCharging ? 'heavy' : (state.isBeamCharging ? 'beam' : 'light'));
        let beam = false;
        for (let i = 0; i < activeBeams.length; i++) if (activeBeams[i].bot === bot) beam = true;
        view.beam = beam;
        view.shield = state.shieldUntil > t
            ? clamp((ROBOT_SHIELD_DURATION - (state.shieldUntil - t)) / 0.15, 0, 1) * clamp((state.shieldUntil - t) / 0.25, 0, 1)
            : 0;
        view.dash = state.dashUntil > t ? clamp((state.dashUntil - t) / ROBOT_DASH_DURATION, 0, 1) : 0;
        if (state.rollUntil > t) {
            bot.rollView.t = clamp(1 - (state.rollUntil - t) / ROBOT_BARREL_ROLL_DURATION, 0, 1);
            bot.rollView.direction = state.rollDirection || 1;
            view.roll = bot.rollView;
        } else {
            view.roll = null;
        }
        view.blink = robotIsBlinking(bot)
            ? Math.sin(clamp((realTime - state.blinkStartReal) / ROBOT_BLINK_TRAVEL_TIME, 0, 1) * Math.PI) * 0.85
            : 0;
        view.stunned = robotIsStunned(bot, t);
        view.burning = robotIsBurning(bot, t);
        view.damage = clamp(bot.damage ? bot.damage.wear || 0 : 0, 0, 1);
        view.look = command && command.lookAtChat && cameraRig ? cameraRig.chatPoint() : headLookPoint(bot);
        view.hold = !!(command && command.hold);
        view.truce = !!(command && command.truce);
        view.thinking = !!(command && command.thinking);
        view.tempo = command ? command.tempo : 1;
        bot.animator.update(view);
        if (bot.damage) bot.damage.update(dt);
        updateRobotJets(bot, dt, t);
    }

    // flames follow this frame's pose of the nozzles
    function updateRobotJets(bot, dt, t) {
        if (!bot.jets) return;
        const state = bot.state;
        const view = bot.jetView;
        view.time = t;
        view.camera = camera;
        view.velocity.set(bot.velocity.x, 0, bot.velocity.y);
        view.thrust = bot.view.blink > 0.5 ? -1 : clamp((bot.view.phase === 'takeoff' ? 1 : 0) +
            (state.flightLift || 0) * 0.35 + bot.view.dash + bot.velocity.length() * 0.22, 0, 1);
        // each exhaust meets its own piece of wave
        const nozzles = bot.rig.jets;
        for (let i = 0; i < nozzles.length; i++) {
            nozzles[i].getWorldPosition(_firePoint);
            view.levels[i] = surface.position.y + renderedWaterHeight(_firePoint.x, _firePoint.z - surface.position.z, t);
        }
        view.waterY = view.levels;
        bot.jets.update(dt, view);
    }

    // The fist of the arm that aims. The returned vector is reused per robot.
    function robotMuzzlePosition(bot) {
        const start = bot.muzzlePoint;
        if (bot.rig && bot.animator) bot.rig.muzzle(bot.animator.activeArm(), start, null);
        else start.copy(bot.group.position);
        return start;
    }

    function robotAimPoint(bot, out) {
        const point = out || new THREE.Vector3();
        if (!bot || !bot.group) return point.set(0, 0, 0);
        if (bot.model && bot.aimPointLocal) {
            // Update ancestors too: targeting runs before the renderer updates matrices.
            bot.model.updateWorldMatrix(true, false);
            return bot.model.localToWorld(point.copy(bot.aimPointLocal));
        }
        point.copy(bot.group.position);
        point.y += 0.58;
        return point;
    }

    // The mesh of a shot only carries its position; the tracer batch draws it.
    function disposeEnergyProjectile(projectile) {
        if (!projectile || !fx) return;
        fx.tracers.release(projectile.tracer);
        projectile.tracer = null;
    }

    function drawEnergyProjectile(projectile, t) {
        if (!fx || !projectile.tracer) return;
        const speed = projectile.velocity3D ? projectile.velocity3D.length() : (projectile.currentSpeed || projectile.speed);
        fx.tracers.set(projectile.tracer, projectile.mesh.position, projectile.direction, speed, t);
    }

    function spawnEnergyProjectile(source, target, t, isSuper) {
        if (!scene || !source || !target || !source.group || !target.group) return;
        ensureImpactAssets();
        while (energyProjectiles.length >= MAX_ENERGY_PROJECTILES) {
            disposeEnergyProjectile(energyProjectiles.shift());
        }

        const color = source.projectileHex;
        const mesh = new THREE.Object3D();
        const start = robotMuzzlePosition(source);

        const targetPosition = robotAimPoint(target);
        let direction = targetPosition.clone().sub(start);
        const dist = direction.length();
        if (direction.lengthSq() < 0.001) direction.set(source.id === 'blue' ? 1 : -1, 0, 0);
        direction.normalize();

        mesh.position.copy(start);

        let velocity3D = null;
        let currentSpeed = 0;
        let life = 1.1;

        if (isSuper) {
            life = 2.2;
            source.state.lastSuperweaponAt = t;
            source.state.lastShot = t;
            source.state.recoil = 0.95;
            cameraShake = Math.max(cameraShake, 0.18);

            if (source.id === 'blue') {
                const dx2D = targetPosition.x - start.x;
                const dz2D = targetPosition.z - start.z;
                const dist2D = Math.sqrt(dx2D * dx2D + dz2D * dz2D);
                const dir2DX = dist2D > 0.001 ? dx2D / dist2D : 1;
                const dir2DZ = dist2D > 0.001 ? dz2D / dist2D : 0;

                const flightTime = Math.max(0.9, dist2D / 4.5);
                const g = 4.2;
                const vx = dir2DX * (dist2D / flightTime);
                const vz = dir2DZ * (dist2D / flightTime);
                const vy = (targetPosition.y - start.y) / flightTime + 0.5 * g * flightTime;
                velocity3D = new THREE.Vector3(vx, vy, vz);
                life = flightTime + 0.5;
            } else {
                currentSpeed = 2.0;
                life = 3.2;
            }
        } else {
            source.state.lastShot = t;
            source.state.recoil = 0.32;
            cameraShake = Math.max(cameraShake, 0.045);
        }

        energyProjectiles.push({
            mesh,
            source,
            target,
            direction,
            speed: isSuper ? 0 : (ROBOT_PROJECTILE_SPEED + Math.random() * 1.8),
            life,
            maxLife: life,
            color,
            isSuper: !!isSuper,
            superType: isSuper ? (source.id === 'blue' ? 'grenade' : 'rocket') : null,
            velocity3D,
            currentSpeed
        });

        const shot = energyProjectiles[energyProjectiles.length - 1];
        const white = source.id === 'blue';
        shot.tracer = fx ? fx.tracers.acquire(isSuper ? (white ? 'grenade' : 'rocket') : (white ? 'laser' : 'plasma'), color) : null;
        drawEnergyProjectile(shot, t);
    }

    function robotSuperweaponDetectionRange(bot, projectile) {
        const hits = bot && bot.state ? Math.max(0, bot.state.hits || 0) : 0;
        const hitPenaltyScale = bot && bot.id === 'blue'
            ? ROBOT_WHITE_EVASION_HIT_PENALTY_SCALE
            : 1;
        const hitPenalty = hits * ROBOT_SUPERWEAPON_EVASION_HIT_PENALTY * hitPenaltyScale;
        const rocketBonus = projectile && bot && projectile.superType === 'rocket' && bot.id === 'blue'
            ? ROBOT_WHITE_ROCKET_EVASION_BONUS
            : 0;
        return Math.max(ROBOT_SUPERWEAPON_EVASION_MIN_RANGE, ROBOT_SUPERWEAPON_EVASION_RANGE + rocketBonus - hitPenalty);
    }

    function projectileClosingSpeedToRobot(projectile, bot) {
        if (!projectile || !projectile.mesh || !bot || !bot.group) return 0;
        const toRobot = robotAimPoint(bot).sub(projectile.mesh.position);
        if (toRobot.lengthSq() < 0.001) return Infinity;
        toRobot.normalize();
        if (projectile.velocity3D && projectile.velocity3D.lengthSq && projectile.velocity3D.lengthSq() > 0.001) {
            return projectile.velocity3D.dot(toRobot);
        }
        if (!projectile.direction || !projectile.direction.dot) return 0;
        const speed = projectile.currentSpeed || projectile.speed || ROBOT_PROJECTILE_SPEED;
        return projectile.direction.dot(toRobot) * speed;
    }

    function tryRobotSuperweaponEvasion(projectile, t) {
        const bot = projectile && projectile.target;
        if (!bot || !bot.state || !bot.group || !projectile || !projectile.mesh) return;
        if (robotIsIncapacitated(bot, t)) return;
        if (!projectile.isSuper || projectile.target !== bot) return;

        const state = bot.state;
        if (state.evasionThreat === projectile && state.evasionUntil > t) return;

        const targetPosition = robotAimPoint(bot);
        const toRobot = targetPosition.clone().sub(projectile.mesh.position);
        const distance = toRobot.length();
        const closingSpeed = projectileClosingSpeedToRobot(projectile, bot);
        const detectionRange = robotSuperweaponDetectionRange(bot, projectile);
        if (distance > detectionRange || closingSpeed <= ROBOT_SUPERWEAPON_EVASION_MIN_CLOSING_SPEED) {
            return;
        }

        const approach = projectile.direction && projectile.direction.lengthSq && projectile.direction.lengthSq() > 0.001
            ? projectile.direction
            : toRobot.normalize();
        let sideX = -approach.z;
        let sideZ = approach.x;
        if (Math.sqrt(sideX * sideX + sideZ * sideZ) < 0.001) {
            sideX = bot.id === 'red' ? -1 : 1;
            sideZ = 0;
        }
        const sideSign = Math.sin((state.seed || 0) + t * 1.7 + distance * 0.31) >= 0 ? 1 : -1;
        sideX *= sideSign;
        sideZ *= sideSign;

        // Battle Overdrive: sometimes the robot teleports away instead of dashing
        if (Math.random() < ROBOT_BLINK_CHANCE && startRobotBlink(bot, t, sideX, sideZ)) {
            return;
        }

        state.evasionUntil = t + ROBOT_SUPERWEAPON_EVASION_DURATION;
        state.evasionThreat = projectile;
        state.evasionVector.set(sideX, sideZ).normalize();
        state.flightStartedAt = t - ROBOT_SUPERWEAPON_EVASION_FLIGHT_PHASE;
        state.flightDuration = Math.max(ROBOT_FLIGHT_DURATION * 0.72, state.flightDuration || 0);
        state.flightPeak = Math.max(state.flightPeak || 0, ROBOT_SUPERWEAPON_EVASION_FLIGHT_HEIGHT);
        state.nextFlightAt = Math.max(state.nextFlightAt || 0, t + ROBOT_FLIGHT_MAX_INTERVAL);
        bot.state.pendingThrusterRipple = Math.max(bot.state.pendingThrusterRipple || 0, 1.18);
        state.recoil = Math.max(state.recoil || 0, 0.42);
    }


    function intersectRobotDamageBox(box, center, normal) {
        const dir = normal && normal.lengthSq && normal.lengthSq() > 0.001
            ? normal.clone().normalize()
            : new THREE.Vector3(0, 0, 1);
        const halfX = Math.max(0.001, (box.max.x - box.min.x) * 0.5);
        const halfY = Math.max(0.001, (box.max.y - box.min.y) * 0.5);
        const halfZ = Math.max(0.001, (box.max.z - box.min.z) * 0.5);
        let distance = Infinity;
        if (Math.abs(dir.x) > 0.001) distance = Math.min(distance, halfX / Math.abs(dir.x));
        if (Math.abs(dir.y) > 0.001) distance = Math.min(distance, halfY / Math.abs(dir.y));
        if (Math.abs(dir.z) > 0.001) distance = Math.min(distance, halfZ / Math.abs(dir.z));
        if (!Number.isFinite(distance)) distance = Math.max(halfX, halfY, halfZ);
        return center.clone().addScaledVector(dir, distance);
    }

    function resolveRobotDamageImpact(target, impactPosition, impactDirection) {
        const fallback = target && target.group ? target.group.position.clone() : new THREE.Vector3();
        const source = impactPosition ? impactPosition.clone() : fallback;
        let normal = impactDirection && impactDirection.lengthSq && impactDirection.lengthSq() > 0.001
            ? impactDirection.clone().multiplyScalar(-1)
            : source.clone().sub(fallback);
        if (normal.lengthSq() < 0.001) normal.set(target && target.id === 'red' ? 1 : -1, 0, 0);
        normal.normalize();

        const root = target && (target.model || target.group);
        if (!root) return { position: source, normal };

        // Ensure current frame's matrixWorld is up to date
        if (target.group) {
            target.group.updateMatrixWorld(true);
        }

        // A rigged model answers with the bone box and the armour vertex the shot really meets
        if (target.rig && target.rig.hitTest && impactDirection && impactDirection.lengthSq() > 0.001) {
            const direction = impactDirection.clone().normalize();
            const hit = target.rig.hitTest(source.clone().addScaledVector(direction, -1.2), direction);
            if (hit) return hit;
        }

        // Get local size of the robot. If not stored, compute a fallback.
        let localBoxSize = target.localBoxSize;
        if (!localBoxSize) {
            const targetSize = target.id === 'red' ? ROBOT_RED_TARGET_SIZE : 1.45;
            localBoxSize = new THREE.Vector3(targetSize * 0.75, targetSize, targetSize * 0.75);
        }

        // Convert world source and normal into target.group's local space
        const localSource = target.group.worldToLocal(source.clone());
        const localNormalEnd = target.group.worldToLocal(source.clone().add(normal));
        const localNormal = localNormalEnd.clone().sub(localSource).normalize();

        // Build the local bounding box in target.group's coordinate space
        const modelY = target.model ? target.model.position.y : 0;
        const localBox = new THREE.Box3(
            new THREE.Vector3(-localBoxSize.x * 0.5, modelY, -localBoxSize.z * 0.5),
            new THREE.Vector3(localBoxSize.x * 0.5, modelY + localBoxSize.y, localBoxSize.z * 0.5)
        );

        const localCenter = localBox.getCenter(new THREE.Vector3());
        localCenter.y = localBox.min.y + localBoxSize.y * 0.52;

        const localIntersection = intersectRobotDamageBox(localBox, localCenter, localNormal);
        localIntersection.y = clamp(localIntersection.y, localBox.min.y + localBoxSize.y * 0.24, localBox.max.y - localBoxSize.y * 0.1);

        // Convert the local intersection position back to world space
        const position = target.group.localToWorld(localIntersection.clone());

        return { position, normal };
    }

    function applyRobotDamage(target, impactPosition, impactDirection, isSuper) {
        if (!target || !target.group) return;
        const damage = resolveRobotDamageImpact(target, impactPosition, impactDirection);
        if (target.damage) target.damage.add(damage, isSuper);
        if (target.animator) target.animator.hit(impactDirection, isSuper ? 1.6 : 1, damage.bone);
        sound('hit', damage.position);
        emitSparks(isSuper ? 'heavyHit' : 'hit', damage.position, damage.normal, 0xff9a3a);
        const puffs = isSuper ? 5 : 3;
        for (let i = 0; i < puffs; i++) {
            const a = i * Math.PI * 2 / puffs;
            _firePoint.set(damage.position.x + Math.cos(a) * 0.1 + damage.normal.x * 0.08, damage.position.y + Math.random() * 0.1,
                damage.position.z + Math.sin(a) * 0.1 + damage.normal.z * 0.08);
            fireEmit('smoke', _firePoint, isSuper ? 0.4 : 0.28, 1.2, 0.5);
        }
        target.state.smokeUntil = Math.max(target.state.smokeUntil || -999, globalTime + 1.4);
        if (isSuper) {
            target.state.smokeUntil = Math.max(target.state.smokeUntil || -999, globalTime + ROBOT_SUPER_DAMAGE_SMOKE_DURATION);
            target.state.lastDamageSmokeAt = Math.min(target.state.lastDamageSmokeAt || -999, globalTime - ROBOT_SUPER_DAMAGE_SMOKE_INTERVAL);
            spawnRobotDamageDebris(target, damage);
        }
    }

    function spawnRobotDamageDebris(target, damage) {
        if (!target || !damage || !damage.position || !damage.normal || !scene) return;
        const count = ROBOT_SUPER_DAMAGE_DEBRIS_MIN + Math.floor(Math.random() * ROBOT_SUPER_DAMAGE_DEBRIS_EXTRA);
        const outward = damage.normal.clone().normalize();
        const sideA = new THREE.Vector3(0, 1, 0).cross(outward);
        if (sideA.lengthSq() < 0.001) sideA.set(1, 0, 0);
        sideA.normalize();
        const sideB = outward.clone().cross(sideA).normalize();

        for (let i = 0; i < count; i++) {
            const velocity = outward.clone().multiplyScalar(1.4 + Math.random() * 4.2)
                .addScaledVector(sideA, (Math.random() - 0.5) * 1.6)
                .addScaledVector(sideB, (Math.random() - 0.5) * 1.2);
            velocity.y += 0.35 + Math.random() * 1.8;
            const color = Math.random() < 0.45 ? 0xffb15a : (Math.random() < 0.5 ? 0xd7dee7 : 0x6b7280);
            createSmokeSprite(
                damage.position.x + outward.x * 0.08,
                damage.position.y + 0.04 + Math.random() * 0.12,
                damage.position.z + outward.z * 0.08,
                color,
                0.025 + Math.random() * 0.045,
                0.7 + Math.random() * 0.65,
                {
                    vx: velocity.x,
                    vy: velocity.y,
                    vz: velocity.z,
                    spin: (Math.random() - 0.5) * 16,
                    opacity: 0.92,
                    expansion: 0.08,
                    fadePower: 1.65,
                    blending: THREE.NormalBlending,
                    kind: 'robotDebrisShard'
                }
            );
        }
    }

    function updateRobotDamageSmoke(t) {
        if (!robotFleet.length) return;
        robotFleet.forEach(function (bot) {
            if (!bot || !bot.state || !bot.group || !bot.group.position) return;
            if (t > (bot.state.smokeUntil || -999)) return;
            if (t - (bot.state.lastDamageSmokeAt || -999) < ROBOT_SUPER_DAMAGE_SMOKE_INTERVAL) return;
            bot.state.lastDamageSmokeAt = t;
            const source = bot.group.position;
            _firePoint.set(source.x + (Math.random() - 0.5) * 0.48, source.y + 0.55 + Math.random() * 0.32,
                source.z + (Math.random() - 0.5) * 0.48);
            if (camera) _firePoint.addScaledVector(_arcStart.copy(_firePoint).sub(camera.position).normalize(), 0.45);
            fireEmit('smoke', _firePoint, 0.3, 1.6, 0.35);
        });
    }



    function applyRobotHitRecoil(projectile, impactPosition) {
        const target = projectile && projectile.target;
        if (!target || !target.velocity || !target.state) return;
        const recoil = projectile.direction ? projectile.direction.clone() : new THREE.Vector3();
        recoil.y = 0;
        if (recoil.lengthSq() < 0.001 && target.group && impactPosition) {
            recoil.copy(target.group.position).sub(impactPosition);
            recoil.y = 0;
        }
        if (recoil.lengthSq() < 0.001) recoil.set(target.id === 'red' ? 1 : -1, 0, 0);
        recoil.normalize();

        const isSuper = projectile.isSuper;
        const pushScale = isSuper ? 1.2 : 0.14;

        if (isSuper) {
            target.velocity.x += recoil.x * ROBOT_HIT_RECOIL * 8.5;
            target.velocity.y += recoil.z * ROBOT_HIT_RECOIL * 8.5;
        } else {
            target.velocity.x += recoil.x * ROBOT_HIT_RECOIL;
            target.velocity.y += recoil.z * ROBOT_HIT_RECOIL;
        }
        target.state.x += recoil.x * pushScale;
        target.state.z += recoil.z * pushScale;

        target.state.recoil = Math.max(target.state.recoil || 0, isSuper ? 1.2 : 0.5);
        target.state.hitFlash = Math.max(target.state.hitFlash || 0, isSuper ? 1.8 : 1.0);
        target.state.hits = (target.state.hits || 0) + 1;
        applyRobotDamage(target, impactPosition, recoil, isSuper);
        bounceFloatingRobotWithinBounds(globalTime, target);
    }

    function spawnEnergyExplosion(projectile, hitTarget) {
        if (!scene || !projectile || !projectile.mesh) return;
        ensureImpactAssets();
        const pos = projectile.mesh.position.clone();
        const color = projectile.color || 0x7dd3fc;
        const worldNormal = new THREE.Vector3(0, 1, 0);
        if (surface) {
            const localPos = pos.clone();
            surface.worldToLocal(localPos);
            const eps = 0.22;
            const t = globalTime;
            const left = heightAt(clamp(localPos.x - eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const right = heightAt(clamp(localPos.x + eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const back = heightAt(localPos.x, clamp(localPos.z - eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            const front = heightAt(localPos.x, clamp(localPos.z + eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            worldNormal.set(left - right, eps * 2, back - front).normalize().transformDirection(surface.matrixWorld);
        }

        const burstCenter = pos.clone().addScaledVector(worldNormal, 0.08);
        for (let i = 0; i < 2; i++) {
            createSmokeSprite(burstCenter.x, burstCenter.y, burstCenter.z, i === 0 ? 0xffffff : color,
                0.1 + Math.random() * 0.08, 0.18 + Math.random() * 0.12, {
                    vy: 0.2,
                    opacity: 0.7,
                    expansion: 1.2,
                    fadePower: 1.8,
                    kind: 'energyImpactCore'
                });
        }
        emitSparks('energyImpactSpark', burstCenter, worldNormal, color);

        const lightAt = hitTarget ? burstCenter.clone().addScaledVector(worldNormal, 0.4) : burstCenter;
        flashImpactLight(lightAt, color, hitTarget ? 1.0 : 4.5, hitTarget ? 2.2 : 7, 0.22);

        for (let ring = 0; ring < 2; ring++) {
            const offsetPos = burstCenter.clone().addScaledVector(worldNormal, 0.02 + ring * 0.012);
            const baseOpacity = 0.44 - ring * 0.12;
            const shock = acquireShockwave(offsetPos, color, baseOpacity, worldNormal);

            shockwaves.push({
                mesh: shock,
                life: 0.3 + ring * 0.08,
                maxLife: 0.3 + ring * 0.08,
                maxScale: (hitTarget ? 2.15 : 1.6) + ring * 0.65,
                baseOpacity: baseOpacity,
                kind: 'energyImpactRing'
            });
        }
    }

    function spawnSuperExplosion(projectile, hitTarget) {
        if (!scene || !projectile || !projectile.mesh) return;
        ensureImpactAssets();
        const pos = projectile.mesh.position.clone();
        const color = projectile.color || 0x7dd3fc;
        const worldNormal = new THREE.Vector3(0, 1, 0);
        if (surface) {
            const localPos = pos.clone();
            surface.worldToLocal(localPos);
            const eps = 0.22;
            const t = globalTime;
            const left = heightAt(clamp(localPos.x - eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const right = heightAt(clamp(localPos.x + eps, -GRID.width * 0.5, GRID.width * 0.5), localPos.z, t);
            const back = heightAt(localPos.x, clamp(localPos.z - eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            const front = heightAt(localPos.x, clamp(localPos.z + eps, -GRID.depth * 0.5, GRID.depth * 0.5), t);
            worldNormal.set(left - right, eps * 2, back - front).normalize().transformDirection(surface.matrixWorld);
        }

        const burstCenter = pos.clone().addScaledVector(worldNormal, 0.12);
        explode(burstCenter, hitTarget ? 1.2 : 0.9, 0.7);

        emitSparks('superExplosionSpark', burstCenter, worldNormal, projectile.superType === 'rocket' ? 0xffaa00 : color);

        const flashIntensity = hitTarget ? 24.0 : 15.0;
        const flashDistance = hitTarget ? 22.0 : 16.0;
        flashImpactLight(burstCenter, color, flashIntensity, flashDistance, 0.55);

        const ringCount = hitTarget ? 4 : 3;
        for (let ring = 0; ring < ringCount; ring++) {
            const offsetPos = burstCenter.clone().addScaledVector(worldNormal, 0.03 + ring * 0.022);
            const baseOpacity = 0.65 - ring * 0.12;
            const shock = acquireShockwave(offsetPos, color, baseOpacity, worldNormal);

            shockwaves.push({
                mesh: shock,
                life: 0.45 + ring * 0.12,
                maxLife: 0.45 + ring * 0.12,
                maxScale: (hitTarget ? 5.2 : 3.8) + ring * 1.5,
                baseOpacity: baseOpacity,
                kind: 'superExplosionRing'
            });
        }
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: world time scale (nova clash slow motion)
    // ---------------------------------------------------------------------
    function updateWorldTimeScale(dt) {
        let target = 1;
        if (realTime < worldTimeSlowUntil) target = ROBOT_CLASH_SLOWMO_SCALE;
        // Cinematic timing uses wall time so the slowdown cannot prolong itself.
        if (realTime < blinkSlowUntilReal) target = Math.min(target, ROBOT_BLINK_TIMESTOP_SCALE);
        const rate = target < worldTimeScale ? 9.0 : 2.8;
        worldTimeScale += (target - worldTimeScale) * clamp(dt * rate, 0, 1);
        if (Math.abs(target - worldTimeScale) < 0.015) worldTimeScale = target;
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: barrel roll evasive maneuver
    // ---------------------------------------------------------------------
    function startRobotBarrelRoll(bot, t, direction) {
        if (!bot || !bot.state || !bot.group) return;
        const state = bot.state;
        if (state.rollUntil > t || robotIsBlinking(bot) || robotIsIncapacitated(bot, t)) return;
        state.rollUntil = t + ROBOT_BARREL_ROLL_DURATION;
        state.rollDirection = direction >= 0 ? 1 : -1;
        if (bot.opponent && bot.opponent.state) {
            const dx = bot.opponent.state.x - state.x;
            const dz = bot.opponent.state.z - state.z;
            const len = Math.hypot(dx, dz);
            if (len > 0.001) {
                const sideX = (-dz / len) * state.rollDirection;
                const sideZ = (dx / len) * state.rollDirection;
                bot.velocity.x += sideX * 2.6;
                bot.velocity.y += sideZ * 2.6;
            }
        }
        state.pendingThrusterRipple = Math.max(state.pendingThrusterRipple || 0, 0.8);
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: Prism Lance beam weapon
    // ---------------------------------------------------------------------
    function releaseBeam(beam) {
        if (fx && beam) fx.tracers.release(beam.tracer);
    }

    function fireRobotBeam(bot, target, t) {
        if (!scene || !bot || !target || !bot.group || !target.group) return;
        if (activeBeams.length >= 2) return;
        ensureImpactAssets();
        const color = bot.projectileHex;
        const muzzle = robotMuzzlePosition(bot);
        const aimPoint = robotAimPoint(target);
        const direction = aimPoint.clone().sub(muzzle);
        if (direction.lengthSq() < 0.001) direction.set(bot.id === 'blue' ? 1 : -1, 0, 0);
        direction.normalize();

        activeBeams.push({
            bot: bot,
            target: target,
            tracer: fx ? fx.tracers.acquire('beam', color) : null,
            lastArcAt: -999,
            color: color,
            start: t,
            duration: ROBOT_BEAM_DURATION,
            aimPoint: aimPoint,
            hitApplied: false,
            lastImpulseAt: -999
        });

        bot.state.lastBeamAt = t;
        bot.state.lastShot = t;
        bot.state.recoil = Math.max(bot.state.recoil || 0, 0.6);
        cameraShake = Math.max(cameraShake, 0.14);
        if (bot.animator) bot.animator.fire(null, 'beam');
        sound('beam', muzzle);

        emitSparks('beamMuzzle', muzzle, direction, color);
        flashImpactLight(muzzle, color, 9.0, 12, 0.4);

        // The target may attempt a barrel roll to dodge the lance
        if (target.state && Math.random() < 0.55) {
            startRobotBarrelRoll(target, t, Math.random() < 0.5 ? 1 : -1);
        }
    }

    function applyRobotBeamHit(target, hitPoint, dir, t) {
        const recoil = dir.clone();
        recoil.y = 0;
        if (recoil.lengthSq() < 0.001) recoil.set(target.id === 'red' ? 1 : -1, 0, 0);
        recoil.normalize();
        target.velocity.x += recoil.x * ROBOT_HIT_RECOIL * 2.2;
        target.velocity.y += recoil.z * ROBOT_HIT_RECOIL * 2.2;
        target.state.recoil = Math.max(target.state.recoil || 0, 0.9);
        target.state.hitFlash = Math.max(target.state.hitFlash || 0, 1.4);
        target.state.hits = (target.state.hits || 0) + 1;
        applyRobotDamage(target, hitPoint, recoil, false);
        cameraShake = Math.max(cameraShake, 0.16);
        emitSparks('beamHitSpark', hitPoint, recoil.clone().negate(), target.opponent ? target.opponent.projectileHex : 0x7dd3fc);
        const shock = acquireShockwave(hitPoint.clone(), target.opponent ? target.opponent.projectileHex : 0x7dd3fc, 0.5, UP_AXIS);
        shockwaves.push({ mesh: shock, life: 0.35, maxLife: 0.35, maxScale: 2.4, baseOpacity: 0.5, kind: 'beamHitRing' });
        flashImpactLight(hitPoint.clone().addScaledVector(recoil, -0.4), target.opponent ? target.opponent.projectileHex : 0x7dd3fc, 2.2, 3, 0.3);
        bounceFloatingRobotWithinBounds(t, target);
    }

    function spawnBeamImpactEffects(pos, color, strong) {
        emitSparks('beamImpactSpark', pos, UP_AXIS, color);
        if (strong) emitSparks('beamEndFlare', pos, UP_AXIS, 0xfff1d0);
        if (Math.random() < 0.5) {
            const shock = acquireShockwave(pos.clone(), color, 0.4, UP_AXIS);
            shockwaves.push({ mesh: shock, life: 0.3, maxLife: 0.3, maxScale: 1.5 + Math.random(), baseOpacity: 0.4, kind: 'beamImpactRing' });
        }
        if (Math.random() < 0.35) {
            flashImpactLight(pos, color, 5.0, 8, 0.22);
        }
    }

    // March along the beam until it dips below the heightfield so the lance
    // always strikes the surface instead of ending mid-air.
    function beamSurfaceStrikeLength(muzzle, dir, maxLength) {
        if (!surface || dir.y > -0.015) return maxLength;
        for (let s = ROBOT_BEAM_GROUND_STEP; s <= maxLength; s += ROBOT_BEAM_GROUND_STEP) {
            const px = muzzle.x + dir.x * s;
            const py = muzzle.y + dir.y * s;
            const pz = muzzle.z + dir.z * s;
            const local = new THREE.Vector3(px, py, pz);
            surface.worldToLocal(local);
            const groundY = surface.position.y + heightAt(
                clamp(local.x, -GRID.width * 0.5, GRID.width * 0.5),
                clamp(local.z, -GRID.depth * 0.5, GRID.depth * 0.5),
                globalTime
            );
            if (py <= groundY + 0.04) return s;
        }
        return maxLength;
    }

    function updateRobotBeams(dt, t) {
        for (let i = activeBeams.length - 1; i >= 0; i--) {
            const beam = activeBeams[i];
            const age = t - beam.start;
            if (age >= beam.duration || !beam.bot || !beam.bot.group) {
                releaseBeam(beam);
                activeBeams.splice(i, 1);
                continue;
            }
            const muzzle = robotMuzzlePosition(beam.bot);
            const currentAim = beam.target && beam.target.group ? robotAimPoint(beam.target) : beam.aimPoint;
            // The lance tracks its target, but slowly enough that dodging works
            const track = clamp(age / beam.duration, 0, 1) * ROBOT_BEAM_TRACK_BLEND;
            const end = beam.aimPoint.clone().lerp(currentAim, track);
            const dir = end.clone().sub(muzzle);
            let length = dir.length();
            if (length < 0.001) {
                dir.set(beam.bot.id === 'blue' ? 1 : -1, 0, 0);
                length = 0.001;
            }
            dir.normalize();

            const grow = clamp(age / 0.08, 0, 1);
            let strikeLength;
            if (beam.hitApplied && beam.hitPoint) {
                // A scoring lance ends exactly at its victim
                strikeLength = muzzle.distanceTo(beam.hitPoint);
            } else {
                strikeLength = Math.max(beamSurfaceStrikeLength(muzzle, dir, ROBOT_BEAM_MAX_LENGTH), Math.min(length, ROBOT_BEAM_MAX_LENGTH));
            }
            const beamLength = Math.max(strikeLength * grow, 0.001);
            const endPoint = muzzle.clone().addScaledVector(dir, beamLength);

            if (!beam.hitApplied && beam.target && beam.target.group && beam.target.state && !robotIsBlinking(beam.target)) {
                const targetPoint = robotAimPoint(beam.target);
                const toTarget = targetPoint.clone().sub(muzzle);
                const along = toTarget.dot(dir);
                if (along > 0 && along < beamLength + ROBOT_BEAM_HIT_RADIUS) {
                    const closest = muzzle.clone().addScaledVector(dir, clamp(along, 0, beamLength));
                    if (closest.distanceTo(targetPoint) < ROBOT_BEAM_HIT_RADIUS) {
                        beam.hitApplied = true;
                        beam.hitPoint = targetPoint.clone();
                        applyRobotBeamHit(beam.target, targetPoint, dir, t);
                    }
                }
            }

            if (fx) fx.tracers.set(beam.tracer, endPoint, dir, beamLength, t);
            // arcs crawl along the lance
            if (fx && t - beam.lastArcAt > 0.14) {
                beam.lastArcAt = t;
                fx.bolts.spawn(muzzle, endPoint, beam.color, { life: 0.1, width: 0.028, branches: 0 });
            }

            if (t - beam.lastImpulseAt > ROBOT_BEAM_IMPULSE_INTERVAL) {
                beam.lastImpulseAt = t;
                if (surface) {
                    for (let s = 0.25; s <= 1.0; s += 0.25) {
                        const p = muzzle.clone().addScaledVector(dir, beamLength * s);
                        const local = p.clone();
                        surface.worldToLocal(local);
                        addImpulse(
                            clamp(local.x, -robotBounds.x, robotBounds.x),
                            clamp(local.z, -robotBounds.z, robotBounds.z),
                            ROBOT_BEAM_IMPULSE_STRENGTH * (1.15 - s * 0.5)
                        );
                    }
                }
                spawnBeamImpactEffects(endPoint, beam.color, beam.hitApplied);
            }
        }
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: deflector shield with ricochet
    // ---------------------------------------------------------------------
    function robotShieldRadius(bot) {
        const targetSize = bot && bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : 1.45;
        return targetSize * 0.5 * ROBOT_SHIELD_RADIUS_SCALE;
    }

    function ensureRobotShield(bot) {
        if (!bot || !bot.group || bot.shieldFx) return;
        const targetSize = bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : ROBOT_WHITE_TARGET_SIZE;
        bot.shieldFx = window.AuraThreeDeeStage.createShield({
            color: bot.accentHex,
            core: bot.id === 'red' ? 0xffd2c8 : 0xd8fdff,
            radius: robotShieldRadius(bot),
            random: Math.random
        });
        bot.shieldFx.object.position.set(0, targetSize * 0.5, 0);
        bot.group.add(bot.shieldFx.object);
    }

    function spawnShieldActivateEffects(bot) {
        emitSparks('shieldActivate', robotAimPoint(bot), UP_AXIS, bot.accentHex);
    }

    function spawnShieldDeflectEffects(pos, color, normal) {
        emitSparks('shieldDeflectSpark', pos, normal, color);
    }

    const _shieldAim = new THREE.Vector3();
    const _shieldFrom = new THREE.Vector3();
    const _shieldTurn = new THREE.Quaternion();

    // the plate faces the attacker and unfolds from the raised forearm
    function faceShield(bot) {
        const view = bot.shieldView;
        if (bot.opponent && bot.opponent.group) {
            robotAimPoint(bot.opponent, _shieldAim).sub(robotAimPoint(bot, _shieldFrom));
            _shieldAim.applyQuaternion(_shieldTurn.copy(bot.group.quaternion).invert());
            bot.shieldFx.aim(_shieldAim);
        }
        const forearm = bot.rig && bot.rig.bones.forearm_l;
        if (forearm) {
            forearm.updateWorldMatrix(true, false);
            view.anchor.setFromMatrixPosition(forearm.matrixWorld);
        }
    }

    function updateRobotShields(dt, t) {
        robotFleet.forEach(function (bot) {
            if (!bot.group || !bot.state) return;
            const state = bot.state;

            if (state.shieldUntil < t && t >= (state.shieldReadyAt || 0) && (state.hits || 0) >= ROBOT_SHIELD_MIN_HITS) {
                const opp = bot.opponent;
                if (opp && opp.group && opp.state && opp.state.isAiming && !robotIsBlinking(opp)) {
                    const dx = opp.state.x - state.x;
                    const dz = opp.state.z - state.z;
                    if (dx * dx + dz * dz < ROBOT_SHIELD_TRIGGER_RANGE * ROBOT_SHIELD_TRIGGER_RANGE) {
                        state.shieldUntil = t + ROBOT_SHIELD_DURATION;
                        state.shieldReadyAt = t + ROBOT_SHIELD_COOLDOWN;
                        ensureRobotShield(bot);
                        spawnShieldActivateEffects(bot);
                        sound('shield', bot.group.position);
                    }
                }
            }

            if (!bot.shieldFx) return;
            const view = bot.shieldView;
            view.time = t;
            view.intensity = state.shieldUntil > t
                ? clamp((ROBOT_SHIELD_DURATION - (state.shieldUntil - t)) / 0.15, 0, 1) * clamp((state.shieldUntil - t) / 0.25, 0, 1)
                : 0;
            if (view.intensity > 0) faceShield(bot);
            bot.shieldFx.update(dt, view);
        });
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: teleport blink flash-step with ghost trail
    // ---------------------------------------------------------------------
    function robotIsBlinking(bot) {
        return !!(bot && bot.state && bot.state.blinkUntilReal > realTime);
    }

    function spawnBlinkGhost(bot) {
        if (!scene || !bot || !bot.group || !bot.ghostPool) return;
        while (blinkGhosts.length >= MAX_BLINK_GHOSTS) {
            const oldest = blinkGhosts.shift();
            if (oldest && oldest.root) scene.remove(oldest.root);
        }
        const ghost = bot.ghostPool.spawn(bot.accentHex, ROBOT_BLINK_GHOST_LIFE, realTime);
        if (!ghost) return;
        const known = blinkGhosts.indexOf(ghost);
        if (known >= 0) blinkGhosts.splice(known, 1);
        ghost.bornAt = realTime;
        ghost.life = ROBOT_BLINK_GHOST_LIFE;
        ghost.owner = bot;
        if (!ghost.at) ghost.at = new THREE.Vector3();
        ghost.at.copy(bot.group.position);
        // invisible while the robot still stands in it
        ghost.materials.forEach(function (mat) {
            mat.opacity = 0;
        });
        if (!ghost.root.parent) scene.add(ghost.root);
        blinkGhosts.push(ghost);
    }

    function updateBlinkGhosts() {
        for (let i = blinkGhosts.length - 1; i >= 0; i--) {
            const ghost = blinkGhosts[i];
            const fade = clamp(1 - (realTime - ghost.bornAt) / ghost.life, 0, 1);
            // a ghost is a faint shape behind the robot, never a second coat of paint on it
            const clear = ghost.owner && ghost.owner.group
                ? clamp((ghost.at.distanceTo(ghost.owner.group.position) - 0.45) / 0.9, 0, 1) : 1;
            ghost.materials.forEach(function (mat) {
                mat.opacity = ROBOT_BLINK_GHOST_OPACITY * fade * clear;
            });
            if (fade <= 0) {
                if (scene) scene.remove(ghost.root);
                blinkGhosts.splice(i, 1);
            }
        }
    }

    function spawnBlinkDepartEffects(bot, from) {
        emitSparks('blinkImplode', _sprayPoint.set(from.x, from.y + 0.6, from.z), UP_AXIS, bot.accentHex);
    }

    function spawnBlinkArrivalEffects(bot) {
        const at = bot.group.position;
        emitSparks('blinkRematerialize', _sprayPoint.set(at.x, at.y + 0.6, at.z), UP_AXIS, bot.accentHex);
        const shock = acquireShockwave(at.clone(), bot.accentHex, 0.5, UP_AXIS);
        shockwaves.push({ mesh: shock, life: 0.35, maxLife: 0.35, maxScale: 2.2, baseOpacity: 0.5, kind: 'blinkRing' });
    }

    function startRobotBlink(bot, t, sideX, sideZ) {
        if (!bot || !bot.state || !bot.group) return false;
        const state = bot.state;
        if (duelHeld() || robotIsBlinking(bot) || robotIsIncapacitated(bot, t) || t < (state.blinkReadyAt || 0)) return false;
        state.blinkReadyAt = t + 16 + Math.random() * 10;
        // Break any charge or aim so the blink stays purely defensive
        state.isAiming = false;
        state.isSuperweaponCharging = false;
        state.isBeamCharging = false;

        spawnBlinkDepartEffects(bot, bot.group.position.clone());
        sound('blink', bot.group.position);
        state.blinkStartReal = realTime;
        state.blinkUntilReal = realTime + ROBOT_BLINK_TRAVEL_TIME;
        state.blinkFromX = state.x;
        state.blinkFromZ = state.z;
        // step to the side with more room when the wished side ends at the picture edge
        const probe = robotStageFence(state.z + sideZ * ROBOT_BLINK_DISTANCE);
        const wantedX = state.x + sideX * ROBOT_BLINK_DISTANCE;
        const wantedZ = state.z + sideZ * ROBOT_BLINK_DISTANCE;
        const flip = Math.abs(clamp(wantedX, -probe.x, probe.x) - state.x) + Math.abs(clamp(wantedZ, probe.minZ, probe.maxZ) - state.z) < ROBOT_BLINK_DISTANCE * 0.4 ? -1 : 1;
        const toZ = state.z + sideZ * flip * ROBOT_BLINK_DISTANCE;
        const fence = robotStageFence(toZ);
        state.blinkToX = clamp(state.x + sideX * flip * ROBOT_BLINK_DISTANCE, -fence.x, fence.x);
        state.blinkToZ = clamp(toZ, fence.minZ, fence.maxZ);
        state.blinkFromGroupY = bot.group.position.y;
        state.blinkTrailLastAt = -999;
        state.pendingThrusterRipple = Math.max(state.pendingThrusterRipple || 0, 0.9);
        // The world holds its breath while the robot makes its step
        blinkSlowUntilReal = Math.max(blinkSlowUntilReal, realTime + ROBOT_BLINK_TRAVEL_TIME + 0.12);
        return true;
    }

    function updateRobotBlink(dt, t) {
        robotFleet.forEach(function (bot) {
            if (!bot.group || !bot.state) return;
            const state = bot.state;
            if (state.blinkUntilReal > realTime) {
                // The robot visibly glides to its new spot while time stands still
                const progress = clamp((realTime - state.blinkStartReal) / ROBOT_BLINK_TRAVEL_TIME, 0, 1);
                const eased = progress * progress * (3 - 2 * progress);
                state.x = state.blinkFromX + (state.blinkToX - state.blinkFromX) * eased;
                state.z = state.blinkFromZ + (state.blinkToZ - state.blinkFromZ) * eased;
                const hover = Math.sin(progress * Math.PI) * 0.5;
                bot.group.position.set(
                    state.x,
                    state.blinkFromGroupY + hover,
                    state.z + (surface ? surface.position.z : 0)
                );
                if (realTime - (state.blinkTrailLastAt || -999) > ROBOT_BLINK_TRAIL_INTERVAL && progress > 0.04 && progress < 0.98) {
                    state.blinkTrailLastAt = realTime;
                    spawnBlinkGhost(bot);
                }
                return;
            }
            if (state.blinkStartReal >= 0 && state.blinkUntilReal > 0 && state.blinkUntilReal <= realTime) {
                state.x = state.blinkToX;
                state.z = state.blinkToZ;
                state.blinkStartReal = -999;
                state.blinkUntilReal = -999;
                spawnBlinkArrivalEffects(bot);
            }
        });
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: nova clash event
    // ---------------------------------------------------------------------
    function updateNovaClash(dt, t) {
        if (robotFleet.length < 2 || !scene) return;
        const a = robotFleet[0];
        const b = robotFleet[1];
        if (!a.group || !b.group) return;
        if (t < novaClashReadyAt) return;
        if (!a.state.isSuperweaponCharging || !b.state.isSuperweaponCharging) return;
        if ((a.state.hits || 0) < ROBOT_CLASH_MIN_HITS || (b.state.hits || 0) < ROBOT_CLASH_MIN_HITS) return;
        if (Math.abs(a.state.aimStart - b.state.aimStart) > ROBOT_CLASH_WINDOW) return;

        novaClashReadyAt = t + ROBOT_CLASH_COOLDOWN;
        const clashPoint = robotAimPoint(a).add(robotAimPoint(b)).multiplyScalar(0.5);
        clashPoint.y += 0.35;

        a.state.isAiming = false;
        a.state.isSuperweaponCharging = false;
        b.state.isAiming = false;
        b.state.isSuperweaponCharging = false;

        spawnEnergyProjectile(a, b, t, true);
        const projA = energyProjectiles[energyProjectiles.length - 1];
        spawnEnergyProjectile(b, a, t, true);
        const projB = energyProjectiles[energyProjectiles.length - 1];
        if (projA && projA.source === a && projB && projB.source === b) {
            projA.clashTarget = clashPoint;
            projA.clashSpeed = 6.2;
            projB.clashTarget = clashPoint;
            projB.clashSpeed = 6.2;
        } else {
            if (projA) projA.clashTarget = null;
            if (projB) projB.clashTarget = null;
            return;
        }

        if (a.animator) a.animator.fire(null, 'grenade');
        if (b.animator) b.animator.fire(null, 'rocket');
        sound('plasma', a.group.position);
        sound('rocket', b.group.position);

        // Anticipation flare at the clash point
        const shock = acquireShockwave(clashPoint.clone(), 0xffffff, 0.55, UP_AXIS);
        shockwaves.push({ mesh: shock, life: 0.5, maxLife: 0.5, maxScale: 3.4, baseOpacity: 0.55, kind: 'clashWarningRing' });
        cameraShake = Math.max(cameraShake, 0.2);
    }

    function spawnNovaClashExplosion(pos, colorA, colorB, t) {
        ensureImpactAssets();
        explode(pos, 2.0, 0.55, FIRE && FIRE.nova);
        emitSparks('clashSpark', pos, UP_AXIS, colorA);
        emitSparks('clashSpark', pos, UP_AXIS, colorB);
        sound('nova', pos);
        flashImpactLight(pos, 0xffffff, 40, 30, 0.8);
        for (let ring = 0; ring < 5; ring++) {
            const c = ring % 2 === 0 ? colorA : colorB;
            const shock = acquireShockwave(pos.clone().addScaledVector(UP_AXIS, 0.03 + ring * 0.03), c, 0.7 - ring * 0.1, UP_AXIS);
            shockwaves.push({
                mesh: shock,
                life: 0.6 + ring * 0.16,
                maxLife: 0.6 + ring * 0.16,
                maxScale: 6.5 + ring * 2.6,
                baseOpacity: 0.7 - ring * 0.1,
                kind: 'clashRing'
            });
        }
        if (surface) {
            const local = pos.clone();
            surface.worldToLocal(local);
            addImpulse(
                clamp(local.x, -robotBounds.x, robotBounds.x),
                clamp(local.z, -robotBounds.z, robotBounds.z),
                1.6
            );
        }
        cameraShake = Math.max(cameraShake, 0.5);
        worldTimeSlowUntil = realTime + ROBOT_CLASH_SLOWMO_DURATION;
    }

    function detonateNovaClash(projA, projB, t) {
        if (energyProjectiles.indexOf(projA) < 0 && (!projB || energyProjectiles.indexOf(projB) < 0)) return;
        const pos = projB
            ? projA.mesh.position.clone().add(projB.mesh.position).multiplyScalar(0.5)
            : (projA.clashTarget ? projA.clashTarget.clone() : projA.mesh.position.clone());
        spawnNovaClashExplosion(pos, projA.color, projB ? projB.color : 0xffffff, t);

        // The shockwave hurls both robots away from the blast (show only, no damage)
        robotFleet.forEach(function (bot) {
            if (!bot.group || !bot.state) return;
            const away = bot.group.position.clone().sub(pos);
            away.y = 0;
            if (away.lengthSq() < 0.001) away.set(bot.id === 'red' ? 1 : -1, 0, 0);
            away.normalize();
            bot.velocity.x += away.x * ROBOT_HIT_RECOIL * 9.0;
            bot.velocity.y += away.z * ROBOT_HIT_RECOIL * 9.0;
            bot.state.recoil = Math.max(bot.state.recoil || 0, 1.2);
            bot.state.hitFlash = Math.max(bot.state.hitFlash || 0, 1.5);
            bot.state.flightStartedAt = t - ROBOT_SUPERWEAPON_EVASION_FLIGHT_PHASE;
            bot.state.flightDuration = Math.max(ROBOT_FLIGHT_DURATION * 0.8, bot.state.flightDuration || 0);
            bot.state.flightPeak = Math.max(bot.state.flightPeak || 0, ROBOT_SUPERWEAPON_EVASION_FLIGHT_HEIGHT);
            bot.state.pendingThrusterRipple = Math.max(bot.state.pendingThrusterRipple || 0, 1.2);
            bounceFloatingRobotWithinBounds(t, bot);
        });

        [projB, projA].forEach(function (p) {
            if (!p) return;
            const idx = energyProjectiles.indexOf(p);
            if (idx >= 0) {
                disposeEnergyProjectile(p);
                energyProjectiles.splice(idx, 1);
            }
        });
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: plasma burst volley
    // ---------------------------------------------------------------------
    function spawnRobotVolley(source, target, t, isSuper) {
        if (isSuper) {
            const heavy = source.id === 'blue' ? 'grenade' : 'rocket';
            spawnEnergyProjectile(source, target, t, true);
            if (source.animator) source.animator.fire(null, heavy);
            if (source.group) sound(source.id === 'blue' ? 'plasma' : 'rocket', source.group.position);
            return;
        }
        if (source.animator) source.animator.fire(null, 'light');
        if (source.group) sound(source.id === 'blue' ? 'laser' : 'plasma', source.group.position);
        if (energyProjectiles.length + 2 <= MAX_ENERGY_PROJECTILES && Math.random() < ROBOT_HELIX_CHANCE) {
            for (let side = -1; side <= 1; side += 2) {
                const before = energyProjectiles.length;
                spawnEnergyProjectile(source, target, t, false);
                if (energyProjectiles.length === before) continue;
                const bolt = energyProjectiles[energyProjectiles.length - 1];
                bolt.helixPhase = side < 0 ? 0 : Math.PI;
                bolt.helixOffset = new THREE.Vector3();
                bolt.speed *= 1.18;
                bolt.life = bolt.maxLife = 1.5;
            }
            return;
        }
        spawnEnergyProjectile(source, target, t, false);
        if (target.state && Math.random() < 0.12) {
            startRobotBarrelRoll(target, t, Math.random() < 0.5 ? 1 : -1);
        }
        if (Math.random() >= ROBOT_BURST_CHANCE) return;
        if (energyProjectiles.length + 2 > MAX_ENERGY_PROJECTILES) return;
        for (let side = -1; side <= 1; side += 2) {
            const before = energyProjectiles.length;
            spawnEnergyProjectile(source, target, t, false);
            if (energyProjectiles.length > before) {
                const extra = energyProjectiles[energyProjectiles.length - 1];
                extra.direction.applyAxisAngle(UP_AXIS, side * ROBOT_BURST_SPREAD);
                extra.speed *= 0.88;
                extra.burstWeak = true;
            }
        }
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: ramming dash collision
    // ---------------------------------------------------------------------
    function resolveRammingCollision(botA, botB, t) {
        const attacker = botA.state.dashUntil > t ? botA : (botB.state.dashUntil > t ? botB : null);
        if (!attacker) return;
        const defender = attacker.opponent;
        if (!defender || !defender.group || !attacker.group) return;
        attacker.state.dashUntil = -999;
        attacker.state.dashReadyAt = t + ROBOT_DASH_COOLDOWN;
        const contact = robotAimPoint(attacker).add(robotAimPoint(defender)).multiplyScalar(0.5);
        const dir = robotAimPoint(defender).sub(robotAimPoint(attacker));
        if (dir.lengthSq() < 0.001) dir.set(attacker.id === 'red' ? 1 : -1, 0, 0);
        dir.normalize();
        const fakeProjectile = {
            mesh: { position: contact.clone() },
            direction: dir,
            color: attacker.accentHex,
            isSuper: false,
            target: defender,
            source: attacker
        };
        applyRobotHitRecoil(fakeProjectile, contact);
        spawnEnergyExplosion(fakeProjectile, true);
        cameraShake = Math.max(cameraShake, 0.22);
        attacker.velocity.x -= dir.x * ROBOT_HIT_RECOIL * 3.2;
        attacker.velocity.y -= dir.z * ROBOT_HIT_RECOIL * 3.2;
        attacker.state.recoil = Math.max(attacker.state.recoil || 0, 0.8);
        attacker.state.hitFlash = Math.max(attacker.state.hitFlash || 0, 0.8);
        if (surface) {
            const local = contact.clone();
            surface.worldToLocal(local);
            addImpulse(
                clamp(local.x, -robotBounds.x, robotBounds.x),
                clamp(local.z, -robotBounds.z, robotBounds.z),
                0.7
            );
        }
        bounceFloatingRobotWithinBounds(t, attacker);
    }

    function explodeEnergyProjectile(projectile, hitTarget) {
        const pos = projectile.mesh.position.clone();
        const isSuper = projectile.isSuper;
        if (surface) {
            const local = pos.clone();
            surface.worldToLocal(local);
            const waveStrength = isSuper ? 1.45 : (hitTarget ? 0.34 : 0.18);
            addImpulse(clamp(local.x, -robotBounds.x, robotBounds.x), clamp(local.z, -robotBounds.z, robotBounds.z), waveStrength);
        }
        if (hitTarget) applyRobotHitRecoil(projectile, pos);
        if (isSuper) {
            spawnSuperExplosion(projectile, hitTarget);
        } else {
            spawnEnergyExplosion(projectile, hitTarget);
        }
        const shakeVal = isSuper ? (hitTarget ? 0.38 : 0.22) : (hitTarget ? 0.095 : 0.05);
        cameraShake = Math.max(cameraShake, shakeVal);
        disposeEnergyProjectile(projectile);
    }

    function updateRedRocketGuidance(projectile, dt) {
        if (!projectile || !projectile.mesh) return;
        const targetPosition = robotAimPoint(projectile.target);
        projectile.currentSpeed = Math.min(ROBOT_RED_ROCKET_MAX_SPEED, projectile.currentSpeed + dt * ROBOT_RED_ROCKET_ACCELERATION);
        const toTarget = targetPosition.clone().sub(projectile.mesh.position);
        if (toTarget.lengthSq() > 0.001) {
            const targetDirection = toTarget.normalize();
            const correction = clamp(dt * ROBOT_RED_ROCKET_TURN_RATE, 0, ROBOT_RED_ROCKET_MAX_TURN_STEP);
            projectile.direction.lerp(targetDirection, correction).normalize();
        }
        projectile.mesh.position.addScaledVector(projectile.direction, projectile.currentSpeed * dt);
    }

    function updateEnergyProjectiles(dt, t) {
        const clashDetonations = [];
        for (let i = energyProjectiles.length - 1; i >= 0; i--) {
            const projectile = energyProjectiles[i];
            projectile.life -= dt;
            if (projectile.helixOffset) projectile.mesh.position.sub(projectile.helixOffset);

            const isSuper = projectile.isSuper;
            const superType = projectile.superType;

            if (projectile.clashTarget) {
                // Nova clash projectiles are pulled towards the clash point
                const toClash = projectile.clashTarget.clone().sub(projectile.mesh.position);
                if (toClash.lengthSq() > 0.001) {
                    projectile.direction.lerp(toClash.normalize(), clamp(dt * ROBOT_CLASH_GUIDANCE_RATE, 0, 0.5)).normalize();
                }
                projectile.mesh.position.addScaledVector(projectile.direction, (projectile.clashSpeed || 6.2) * dt);
            } else if (isSuper) {
                if (superType === 'grenade') {
                    const g = 4.5;
                    projectile.velocity3D.y -= g * dt;
                    projectile.mesh.position.addScaledVector(projectile.velocity3D, dt);
                    if (projectile.velocity3D.lengthSq() > 0.001) {
                        projectile.direction.copy(projectile.velocity3D).normalize();
                    }
                } else if (superType === 'rocket') {
                    updateRedRocketGuidance(projectile, dt);
                    const right = new THREE.Vector3(0, 1, 0).cross(projectile.direction).normalize();
                    const up = projectile.direction.clone().cross(right).normalize();
                    const spiralFreq = 16.0;
                    const spiralAmp = 0.08 * (1.0 + (projectile.maxLife - projectile.life) * 0.5);
                    const spiralOffset = right.clone().multiplyScalar(Math.sin(t * spiralFreq) * spiralAmp)
                                      .add(up.clone().multiplyScalar(Math.cos(t * spiralFreq) * spiralAmp));
                    projectile.mesh.position.addScaledVector(spiralOffset, dt * 12.0);
                }
            } else {
                if (projectile.target && projectile.target.group) {
                    const targetPosition = robotAimPoint(projectile.target);
                    const toTarget = targetPosition.sub(projectile.mesh.position);
                    if (toTarget.lengthSq() > 0.001) {
                        const homingLerp = projectile.burstWeak ? clamp(dt * 1.4, 0, 0.2) : clamp(dt * 2.2, 0, 0.32);
                        projectile.direction.lerp(toTarget.normalize(), homingLerp).normalize();
                    }
                }
                projectile.mesh.position.addScaledVector(projectile.direction, projectile.speed * dt);
            }

            if (isSuper && !projectile.clashTarget) {
                tryRobotSuperweaponEvasion(projectile, t);
            }

            if (projectile.helixOffset) {
                const age = projectile.maxLife - projectile.life;
                const radius = Math.sin(Math.min(1, age / 0.18) * Math.PI * 0.5) * 0.24;
                const angle = age * 22 + projectile.helixPhase;
                const side = UP_AXIS.clone().cross(projectile.direction);
                if (side.lengthSq() < 0.001) side.set(1, 0, 0);
                side.normalize();
                const up = projectile.direction.clone().cross(side).normalize();
                projectile.helixOffset.copy(side).multiplyScalar(Math.cos(angle) * radius)
                    .addScaledVector(up, Math.sin(angle) * radius);
                projectile.mesh.position.add(projectile.helixOffset);
            }

            drawEnergyProjectile(projectile, t);
            // the rocket drags a little soft smoke
            if (active && superType === 'rocket') {
                const puffs = fireDue(projectile, 'smokeDue', 12, dt);
                for (let k = 0; k < puffs; k++) {
                    _firePoint.copy(projectile.mesh.position).addScaledVector(projectile.direction, -0.3);
                    fireEmit('smoke', _firePoint, 0.14, 0.6, 0.15);
                }
            }

            let hit = projectile.life <= 0;
            let hitTarget = false;

            // Nova clash: converging super projectiles detonate together
            if (!hit && projectile.clashTarget) {
                let clashOther = null;
                for (let j = 0; j < energyProjectiles.length; j++) {
                    const candidate = energyProjectiles[j];
                    if (candidate !== projectile && candidate.clashTarget) {
                        clashOther = candidate;
                        break;
                    }
                }
                const distToClash = projectile.mesh.position.distanceTo(projectile.clashTarget);
                if ((clashOther && projectile.mesh.position.distanceTo(clashOther.mesh.position) < ROBOT_CLASH_COLLIDE_RANGE) || distToClash < 0.55) {
                    let alreadyQueued = false;
                    for (let q = 0; q < clashDetonations.length; q++) {
                        const queued = clashDetonations[q];
                        if (queued[0] === projectile || queued[1] === projectile || queued[0] === clashOther || queued[1] === clashOther) {
                            alreadyQueued = true;
                            break;
                        }
                    }
                    if (!alreadyQueued) clashDetonations.push([projectile, clashOther]);
                    continue;
                }
            }

            // Deflector shield: normal shots ricochet back to their shooter
            if (!hit && !isSuper && projectile.target && projectile.target.state && projectile.target.state.shieldUntil > t) {
                const shieldBot = projectile.target;
                const shieldCenter = robotAimPoint(shieldBot);
                const plate = shieldBot.shieldFx ? shieldBot.shieldFx.reach * shieldBot.group.scale.x : robotShieldRadius(shieldBot);
                if (projectile.mesh.position.distanceTo(shieldCenter) < plate + 0.08) {
                    // a fast shot has flown past the glass by then: the burst sits on it
                    projectile.mesh.position.sub(shieldCenter).setLength(plate).add(shieldCenter);
                    if (projectile.ricocheted) {
                        // A ricocheted shot is absorbed by a second shield
                        explodeEnergyProjectile(projectile, false);
                        energyProjectiles.splice(i, 1);
                        continue;
                    }
                    const shooter = projectile.source;
                    if (shooter && shooter.group) {
                        if (shieldBot.shieldFx) shieldBot.shieldFx.hit(projectile.mesh.position, 1);
                        spawnShieldDeflectEffects(projectile.mesh.position, shieldBot.accentHex,
                            projectile.direction.clone().negate());
                        redirectEnergyProjectile(projectile, shieldBot);
                        sound('shield', projectile.mesh.position);
                        cameraShake = Math.max(cameraShake, 0.06);
                    }
                }
            }

            if (isSuper && superType === 'grenade' && !projectile.clashTarget) {
                const surfaceY = surface ? surface.position.y : 0;
                const waterH = surfaceY + heightAt(projectile.mesh.position.x, projectile.mesh.position.z - (surface ? surface.position.z : 0), t);
                if (projectile.mesh.position.y <= waterH) {
                    hit = true;
                    if (projectile.target && projectile.target.group) {
                        const distToTarget = projectile.mesh.position.distanceTo(robotAimPoint(projectile.target));
                        if (distToTarget < 1.35) {
                            hitTarget = true;
                        }
                    }
                }
            }

            if (!hit && projectile.target && projectile.target.group && !projectile.clashTarget) {
                const targetBlinking = robotIsBlinking(projectile.target);
                hitTarget = !targetBlinking && projectile.mesh.position.distanceTo(robotAimPoint(projectile.target)) < 0.72;
                hit = hitTarget;
            }
            if (hit) {
                explodeEnergyProjectile(projectile, hitTarget);
                energyProjectiles.splice(i, 1);
            }
        }

        for (let c = 0; c < clashDetonations.length; c++) {
            detonateNovaClash(clashDetonations[c][0], clashDetonations[c][1], t);
        }
    }

    function clearEnergyProjectiles() {
        while (energyProjectiles.length) {
            disposeEnergyProjectile(energyProjectiles.pop());
        }
    }

    // ---------------------------------------------------------------------
    // Battle Overdrive: White Robot Fuel Slick & Red Robot Cryo-EMP Mines
    // ---------------------------------------------------------------------
    function cancelRobotActiveBeams(bot) {
        for (let i = activeBeams.length - 1; i >= 0; i--) {
            if (activeBeams[i].bot !== bot) continue;
            releaseBeam(activeBeams[i]);
            activeBeams.splice(i, 1);
        }
    }

    function fuelSlickCells() {
        return FUEL_SLICK_PATCH_SIZE * stage.field.cols / GRID.cols;
    }

    // Vertex window of the water mesh. The index buffer uses exactly the PlaneGeometry split
    // (a, b, d) + (b, c, d) so every slick triangle lies in the plane of a water triangle.
    function createFuelSlickGeometry() {
        const cells = fuelSlickCells();
        const side = cells + 1;
        const positions = new Float32Array(side * side * 3);
        const indices = [];
        for (let jz = 0; jz < cells; jz++) {
            for (let jx = 0; jx < cells; jx++) {
                const a = jx + side * jz;
                const b = jx + side * (jz + 1);
                const c = (jx + 1) + side * (jz + 1);
                const d = (jx + 1) + side * jz;
                indices.push(a, b, d, b, c, d);
            }
        }

        const geometry = new THREE.BufferGeometry();
        const positionAttr = new THREE.BufferAttribute(positions, 3);
        positionAttr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', positionAttr);
        geometry.setIndex(indices);
        return geometry;
    }

    function acquireFuelSlickEntry() {
        let entry = fuelSlickPool.pop();
        if (!entry) {
            const geometry = createFuelSlickGeometry();
            const material = new THREE.ShaderMaterial({
                uniforms: {
                    time: { value: 0 },
                    fade: { value: 0 },
                    burn: { value: 0 },
                    seed: { value: 0 },
                    center: { value: new THREE.Vector2() },
                    spread: { value: 1 },
                    lightDir: { value: new THREE.Vector3(-5, 8, 2).normalize() }
                },
                vertexShader: FUEL_SLICK_VERTEX_SHADER,
                fragmentShader: FUEL_SLICK_FRAGMENT_SHADER,
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                blending: THREE.NormalBlending,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2
            });
            window.AuraThreeDeeStage.applyWaterDisplacement(material, stage.field);
            const mesh = new THREE.Mesh(geometry, material);
            mesh.renderOrder = 2;
            mesh.frustumCulled = false;
            mesh.visible = false;
            entry = {
                mesh,
                geometry,
                material,
                positions: geometry.getAttribute('position').array,
                disposables: [material, geometry],
                worldPos: new THREE.Vector3(),
                spread: 0.42,
                burnMix: 0,
                waterH: 0
            };
        }
        if (entry.mesh.parent !== slickLayer) slickLayer.add(entry.mesh);
        entry.material.uniforms.seed.value = Math.random() * 100;
        entry.material.uniforms.burn.value = 0;
        entry.material.uniforms.fade.value = 0;
        entry.mesh.visible = true;
        return entry;
    }

    function releaseFuelSlickEntry(entry) {
        if (!entry) return;
        if (entry.mesh) entry.mesh.visible = false;
        fuelSlickPool.push(entry);
    }

    // Move the slick's patch to the water mesh vertices around the slick (heightfield-local space, child of
    // `surface`); the water height is added on the GPU. The outline is cut in the fragment shader from
    // `center` and `spread`.
    function layFuelSlickOnWater(slick, t) {
        slick.waterH = renderedWaterHeight(slick.x, slick.z, t);
        surface.localToWorld(slick.worldPos.set(slick.x, slick.waterH + 0.03, slick.z));
        const uniforms = slick.material.uniforms;
        uniforms.center.value.set(slick.x, slick.z);
        uniforms.spread.value = slick.spread;

        const field = stage.field;
        const cells = fuelSlickCells();
        const side = cells + 1;
        const stepX = GRID.width / field.cols;
        const stepZ = GRID.depth / field.rows;
        const ix0 = clamp(Math.round((slick.x + GRID.width * 0.5) / stepX) - cells / 2, 0, field.cols - cells);
        const iz0 = clamp(Math.round((slick.z + GRID.depth * 0.5) / stepZ) - cells / 2, 0, field.rows - cells);
        const positions = slick.positions;
        for (let jz = 0; jz < side; jz++) {
            for (let jx = 0; jx < side; jx++) {
                const k = jz * side + jx;
                positions[k * 3] = (ix0 + jx) * stepX - GRID.width * 0.5;
                positions[k * 3 + 1] = 0.022;
                positions[k * 3 + 2] = (iz0 + jz) * stepZ - GRID.depth * 0.5;
            }
        }
        slick.geometry.attributes.position.needsUpdate = true;
    }

    function randomHazardLifetime(min, max) {
        return min + Math.random() * (max - min);
    }

    function spawnRobotFuelSlick(bot, t) {
        if (!scene || !surface || !bot || !bot.group || !bot.state) return false;
        // No free slot: keep every existing slick for its full lifetime. lastFuelDropAt is only set on success,
        // so the duel loop simply retries until one expires.
        if (fuelSlicks.length >= MAX_FUEL_SLICKS) return false;
        const entry = acquireFuelSlickEntry();
        const drop = visibleWaterPoint(bot.state.x - bot.forward.x * 0.55, bot.state.z - bot.forward.z * 0.55);
        const backX = drop.x;
        const backZ = drop.z;
        entry.x = backX;
        entry.z = backZ;
        entry.owner = bot;
        entry.bornAt = t;
        entry.life = randomHazardLifetime(ROBOT_FUEL_SLICK_LIFETIME_MIN, ROBOT_FUEL_SLICK_LIFETIME_MAX);
        entry.maxLife = entry.life;
        entry.ignited = false;
        entry.burnUntil = -999;
        entry.lastFlameAt = -999;
        entry.seed = Math.random() * Math.PI * 2;
        entry.spread = 0.42;
        entry.burnMix = 0;
        entry.waterH = renderedWaterHeight(backX, backZ, t);
        entry.material.uniforms.time.value = t;
        // Write the first set of vertices now so the very first frame is not a degenerate stack at the origin.
        layFuelSlickOnWater(entry, t);
        fuelSlicks.push(entry);
        bot.state.lastFuelDropAt = t;
        addImpulse(backX, backZ, 0.24);

        const wp = entry.worldPos;
        sound('splash', wp);
        for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + entry.seed;
            createSmokeSprite(
                wp.x + Math.cos(a) * 0.2,
                wp.y + 0.12,
                wp.z + Math.sin(a) * 0.2,
                0x0b1020,
                0.07 + Math.random() * 0.06,
                0.35 + Math.random() * 0.2,
                {
                    vx: Math.cos(a) * 0.9,
                    vy: 0.5 + Math.random() * 0.5,
                    vz: Math.sin(a) * 0.9,
                    spin: (Math.random() - 0.5) * 4,
                    opacity: 0.7,
                    expansion: 0.6,
                    fadePower: 1.3,
                    blending: THREE.NormalBlending,
                    renderOrder: 3,
                    kind: 'fuelVaporDrop'
                }
            );
        }
        return true;
    }

    function igniteRobotWithFuel(victim, slick, t) {
        if (!victim || !victim.state || !victim.group) return;
        const alreadyBurning = robotIsBurning(victim, t);
        victim.state.burningUntil = Math.max(victim.state.burningUntil || -999, t + ROBOT_FUEL_BURN_DURATION);
        victim.state.isAiming = false;
        victim.state.isSuperweaponCharging = false;
        victim.state.isBeamCharging = false;
        victim.state.dashUntil = -999;
        victim.state.evasionUntil = -999;
        cancelRobotActiveBeams(victim);

        if (!alreadyBurning) {
            const pos = slick && slick.worldPos ? slick.worldPos.clone() : victim.group.position.clone();
            const recoil = victim.group.position.clone().sub(pos);
            recoil.y = 0;
            if (recoil.lengthSq() < 0.001) recoil.set(victim.id === 'red' ? 1 : -1, 0, 0);
            recoil.normalize();
            victim.velocity.x += recoil.x * ROBOT_HIT_RECOIL * 2.4;
            victim.velocity.y += recoil.z * ROBOT_HIT_RECOIL * 2.4;
            victim.state.recoil = Math.max(victim.state.recoil || 0, 0.95);
            victim.state.hitFlash = Math.max(victim.state.hitFlash || 0, 1.55);
            victim.state.hits = (victim.state.hits || 0) + 1;
            applyRobotDamage(victim, victim.group.position.clone(), recoil, true);
            cameraShake = Math.max(cameraShake, 0.26);
        }
    }

    function igniteFuelSlick(slick, victim, t) {
        if (!slick || !scene) return;
        if (!slick.ignited) {
            slick.ignited = true;
            slick.burnUntil = t + ROBOT_FUEL_BURN_DURATION;
            slick.life = Math.min(slick.life, ROBOT_FUEL_BURN_DURATION);
            addImpulse(slick.x, slick.z, 0.92);
            const pos = slick.worldPos.clone();
            sound('fire', pos);
            flashImpactLight(pos, 0xff6a00, 16, 15, 0.55);
            for (let ring = 0; ring < 2; ring++) {
                const shock = acquireShockwave(pos.clone().addScaledVector(UP_AXIS, 0.03 + ring * 0.02), ring === 0 ? 0xff6a00 : 0xffd166, 0.65 - ring * 0.15, UP_AXIS);
                shockwaves.push({
                    mesh: shock,
                    life: 0.45 + ring * 0.12,
                    maxLife: 0.45 + ring * 0.12,
                    maxScale: 3.6 + ring * 1.4,
                    baseOpacity: 0.65 - ring * 0.15,
                    kind: 'fuelIgniteRing'
                });
            }
            _firePoint.copy(pos).y += 0.06;
            explode(_firePoint, 1.3, 0.5);
            for (let i = 0; i < 10; i++) {
                const a = Math.random() * Math.PI * 2;
                const r = Math.random() * 0.75;
                fireEmit('flame', fireFoot(pos.x + Math.cos(a) * r, pos.z + Math.sin(a) * r, t), 0.35 + Math.random() * 0.35, 0.75);
            }
        }
        if (victim) {
            igniteRobotWithFuel(victim, slick, t);
        }
    }

    function updateFuelSlicks(dt, t) {
        if (!surface || !fuelSlicks.length) return;
        const redRobot = robotFleet.length > 1 ? robotFleet[1] : null;
        for (let i = fuelSlicks.length - 1; i >= 0; i--) {
            const slick = fuelSlicks[i];
            slick.life -= dt;
            if (slick.life <= 0 || (slick.ignited && t >= slick.burnUntil)) {
                releaseFuelSlickEntry(slick);
                fuelSlicks.splice(i, 1);
                continue;
            }
            const age = t - slick.bornAt;
            const targetSpread = clamp(0.75 + age * 0.14, 0.75, 1.38) * (slick.ignited ? 1.08 : 1);
            slick.spread += (targetSpread - slick.spread) * (1 - Math.exp(-dt * 2.2));
            const uniforms = slick.material.uniforms;
            const fadeIn = clamp(age / 0.45, 0, 1);
            const fadeOut = slick.ignited ? clamp((slick.burnUntil - t) / 0.6, 0, 1) : clamp(slick.life / 1.5, 0, 1);
            uniforms.fade.value = fadeIn * fadeOut;
            slick.burnMix += ((slick.ignited ? 1 : 0) - slick.burnMix) * (1 - Math.exp(-dt * 6));
            uniforms.burn.value = slick.burnMix;
            uniforms.time.value = t;
            layFuelSlickOnWater(slick, t);

            if (!slick.ignited) {
                if (!duelHeld() && redRobot && redRobot.loaded && redRobot.group && !robotIsBlinking(redRobot)) {
                    const dx = redRobot.state.x - slick.x;
                    const dz = redRobot.state.z - slick.z;
                    if (dx * dx + dz * dz <= ROBOT_FUEL_IGNITE_RADIUS * ROBOT_FUEL_IGNITE_RADIUS && (redRobot.state.flightLift || 0) < 2.35) {
                        igniteFuelSlick(slick, redRobot, t);
                    }
                }
            } else {
                let burning = 0;
                for (let j = 0; j < fuelSlicks.length; j++) if (fuelSlicks[j].ignited) burning++;
                burnSlick(slick, dt, t, burning);
                if (redRobot && redRobot.loaded && redRobot.group && !robotIsBlinking(redRobot)) {
                    const dx = redRobot.state.x - slick.x;
                    const dz = redRobot.state.z - slick.z;
                    if (dx * dx + dz * dz <= ROBOT_FUEL_IGNITE_RADIUS * ROBOT_FUEL_IGNITE_RADIUS && (redRobot.state.flightLift || 0) < 2.35) {
                        igniteRobotWithFuel(redRobot, slick, t);
                    }
                }
                // Chain-ignite nearby fuel slicks
                for (let j = 0; j < fuelSlicks.length; j++) {
                    const other = fuelSlicks[j];
                    if (other === slick || other.ignited || duelHeld()) continue;
                    const cdx = other.x - slick.x;
                    const cdz = other.z - slick.z;
                    if (cdx * cdx + cdz * cdz <= 5.2) {
                        igniteFuelSlick(other, null, t);
                    }
                }
            }
        }
    }

    // Naval-mine style floater. The group origin is the water-surface point (it tilts to the wave normal);
    // the body sits just above it so roughly half of the hull shows and the translucent water dims the rest.
    function buildSurfaceMineEntry() {
        ensureImpactAssets();
        if (!smokeTexture) smokeTexture = createSmokeTexture();

        const hullMat = new THREE.MeshStandardMaterial({ color: 0x242c3a, metalness: 0.82, roughness: 0.38, emissive: 0x38bdf8, emissiveIntensity: 0.12 });
        const hornMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.75, roughness: 0.48 });
        const bandMat = new THREE.MeshStandardMaterial({ color: 0xa3adbd, metalness: 0.92, roughness: 0.28 });
        const beaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 });
        const glowMat = new THREE.SpriteMaterial({
            map: smokeTexture,
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const waterlineMat = new THREE.MeshBasicMaterial({
            color: 0xdbeafe,
            transparent: true,
            opacity: 0.2,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const ringMat = new THREE.MeshBasicMaterial({
            vertexColors: true,
            color: 0xc084fc,
            transparent: true,
            opacity: 0.68,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
        });

        const group = new THREE.Group();
        const waterline = new THREE.Mesh(window.mineWaterlineGeom, waterlineMat);
        waterline.rotation.x = -Math.PI / 2;
        waterline.position.y = 0.012;
        const ring = new THREE.Mesh(window.mineRingGeom, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        // Additive hazard overlays must be drawn after the (transparent) water, not sorted before it.
        waterline.renderOrder = 2;
        ring.renderOrder = 2;
        group.add(waterline);
        group.add(ring);

        const body = new THREE.Group();
        body.position.y = 0.035;
        const hull = new THREE.Mesh(window.mineHullGeom, hullMat);
        body.add(hull);
        body.add(new THREE.Mesh(window.mineBandGeom, bandMat));

        const hornElevation = (38 * Math.PI) / 180;
        for (let k = 0; k < 6; k++) {
            const a = k * (Math.PI / 3) + 0.26;
            const dirX = Math.cos(a) * Math.cos(hornElevation);
            const dirY = Math.sin(hornElevation);
            const dirZ = Math.sin(a) * Math.cos(hornElevation);
            const horn = new THREE.Mesh(window.mineHornGeom, hornMat);
            horn.position.set(dirX * 0.19, dirY * 0.19, dirZ * 0.19);
            horn.quaternion.setFromUnitVectors(UP_AXIS, new THREE.Vector3(dirX, dirY, dirZ));
            body.add(horn);
        }
        const topHorn = new THREE.Mesh(window.mineHornGeom, hornMat);
        topHorn.position.set(0, 0.19, 0);
        body.add(topHorn);

        const beacon = new THREE.Mesh(window.mineBeaconGeom, beaconMat);
        beacon.position.set(0, 0.19 + 0.15 + 0.03, 0);
        beacon.renderOrder = 2;
        body.add(beacon);
        const glow = new THREE.Sprite(glowMat);
        glow.position.copy(beacon.position);
        glow.scale.setScalar(0.34);
        glow.renderOrder = 2;
        body.add(glow);
        group.add(body);
        group.visible = false;

        return {
            group,
            body,
            hull,
            beacon,
            glow,
            ring,
            waterline,
            hullMat,
            hornMat,
            bandMat,
            beaconMat,
            glowMat,
            waterlineMat,
            ringMat,
            disposables: [hullMat, hornMat, bandMat, beaconMat, glowMat, waterlineMat, ringMat],
            worldPos: new THREE.Vector3(),
            normal: new THREE.Vector3()
        };
    }

    function acquireSurfaceMineEntry(mineType) {
        const entry = surfaceMinePool.pop() || buildSurfaceMineEntry();
        const isStasis = mineType === 'stasis';
        const typeColor = isStasis ? 0x38bdf8 : 0xffae3b;
        entry.hullMat.emissive.setHex(typeColor);
        entry.beaconMat.color.setHex(typeColor);
        entry.glowMat.color.setHex(typeColor);
        entry.ringMat.color.setHex(isStasis ? 0xc084fc : 0xff3b6d);
        entry.group.visible = true;
        entry.group.quaternion.identity();
        entry.body.rotation.set(0, 0, 0);
        if (entry.group.parent !== surface) surface.add(entry.group);
        return entry;
    }

    function releaseSurfaceMineEntry(entry) {
        if (!entry) return;
        if (entry.group) entry.group.visible = false;
        surfaceMinePool.push(entry);
    }

    function spawnSurfaceMine(bot, t, mineType) {
        if (!scene || !surface || !bot || !bot.group || !bot.state) return false;
        // No free slot: keep every existing mine for its full lifetime. lastMineAt is only set on success,
        // so the duel loop simply retries until one is gone.
        if (surfaceMines.length >= MAX_SURFACE_MINES) return false;
        const resolvedType = mineType || (bot.id === 'red' ? 'stasis' : 'blast');
        const entry = acquireSurfaceMineEntry(resolvedType);
        const offsetAngle = Math.atan2(bot.forward.z, bot.forward.x) + Math.PI + (Math.random() - 0.5) * 0.9;
        const drop = visibleWaterPoint(bot.state.x + Math.cos(offsetAngle) * 0.65, bot.state.z + Math.sin(offsetAngle) * 0.65);
        const dropX = drop.x;
        const dropZ = drop.z;
        entry.x = dropX;
        entry.z = dropZ;
        entry.owner = bot;
        entry.mineType = resolvedType;
        entry.bornAt = t;
        entry.armedAt = t + ROBOT_MINE_ARM_DELAY;
        entry.life = randomHazardLifetime(ROBOT_MINE_LIFETIME_MIN, ROBOT_MINE_LIFETIME_MAX);
        entry.maxLife = entry.life;
        entry.seed = Math.random() * Math.PI * 2;
        // The mine is dropped from just above the water; the splash (ripple, spray) happens when it lands.
        entry.dropHeight = 0.55;
        entry.yOff = entry.dropHeight;
        entry.fallTime = Math.sqrt(2 * 0.55 / 9.8);
        entry.splashed = false;
        entry.rippleAt = t + 1.2;
        entry.waterH = renderedWaterHeight(dropX, dropZ, t);
        entry.group.position.set(dropX, entry.waterH + entry.dropHeight, dropZ);
        surface.localToWorld(entry.worldPos.set(dropX, entry.waterH + entry.dropHeight, dropZ));
        surfaceMines.push(entry);
        bot.state.lastMineAt = t;
        return true;
    }

    function stunRobotWithStasisMine(victim, mine, t) {
        if (!victim || !victim.state || !victim.group) return;
        victim.state.stunnedUntil = Math.max(victim.state.stunnedUntil || -999, t + ROBOT_MINE_STASIS_DURATION);
        victim.state.isAiming = false;
        victim.state.isSuperweaponCharging = false;
        victim.state.isBeamCharging = false;
        victim.state.dashUntil = -999;
        victim.state.evasionUntil = -999;
        cancelRobotActiveBeams(victim);

        const pos = mine && mine.worldPos ? mine.worldPos.clone() : victim.group.position.clone();
        const recoil = victim.group.position.clone().sub(pos);
        recoil.y = 0;
        if (recoil.lengthSq() < 0.001) recoil.set(victim.id === 'red' ? 1 : -1, 0, 0);
        recoil.normalize();
        victim.velocity.x += recoil.x * ROBOT_HIT_RECOIL * 1.8;
        victim.velocity.y += recoil.z * ROBOT_HIT_RECOIL * 1.8;
        victim.state.recoil = Math.max(victim.state.recoil || 0, 0.9);
        victim.state.hitFlash = Math.max(victim.state.hitFlash || 0, 1.45);
        victim.state.hits = (victim.state.hits || 0) + 1;
        applyRobotDamage(victim, victim.group.position.clone(), recoil, true);
    }

    function detonateSurfaceMine(mine, victim, t) {
        if (!mine || !scene) return;
        const pos = mine.worldPos.clone();
        const isStasis = mine.mineType === 'stasis';
        const color = isStasis ? 0x38bdf8 : 0xff7a18;
        addImpulse(mine.x, mine.z, isStasis ? 1.05 : 1.28);
        sound('mine', pos);
        flashImpactLight(pos, color, isStasis ? 18 : 20, 16, 0.52);
        cameraShake = Math.max(cameraShake, victim ? 0.28 : 0.16);
        if (!isStasis) {
            _firePoint.copy(pos).y += 0.06;
            explode(_firePoint, 1.5, 1);
        }

        for (let ring = 0; ring < 3; ring++) {
            const ringColor = isStasis ? (ring % 2 === 0 ? 0x38bdf8 : 0xc084fc) : (ring % 2 === 0 ? 0xffae3b : 0xff3b6d);
            const shock = acquireShockwave(pos.clone().addScaledVector(UP_AXIS, 0.03 + ring * 0.02), ringColor, 0.72 - ring * 0.16, UP_AXIS);
            shockwaves.push({
                mesh: shock,
                life: 0.48 + ring * 0.12,
                maxLife: 0.48 + ring * 0.12,
                maxScale: (isStasis ? 4.4 : 4.8) + ring * 1.5,
                baseOpacity: 0.72 - ring * 0.16,
                kind: isStasis ? 'stasisMineRing' : 'blastMineRing'
            });
        }

        _sprayPoint.set(pos.x, pos.y + 0.06, pos.z);
        emitSparks(isStasis ? 'stasisMineSpark' : 'blastMineSpark', _sprayPoint, UP_AXIS, isStasis ? 0x38bdf8 : 0xff7a18);
        // water column thrown up by the blast
        emitSpray(_sprayPoint, 60, 3.6);

        if (victim && victim.loaded && victim.group) {
            if (isStasis) {
                stunRobotWithStasisMine(victim, mine, t);
            } else {
                const recoil = victim.group.position.clone().sub(pos);
                recoil.y = 0;
                if (recoil.lengthSq() < 0.001) recoil.set(victim.id === 'red' ? 1 : -1, 0, 0);
                recoil.normalize();
                victim.velocity.x += recoil.x * ROBOT_HIT_RECOIL * 3.8;
                victim.velocity.y += recoil.z * ROBOT_HIT_RECOIL * 3.8;
                victim.state.recoil = Math.max(victim.state.recoil || 0, 1.05);
                victim.state.hitFlash = Math.max(victim.state.hitFlash || 0, 1.5);
                victim.state.hits = (victim.state.hits || 0) + 1;
                applyRobotDamage(victim, victim.group.position.clone(), recoil, true);
                bounceFloatingRobotWithinBounds(t, victim);
            }
        }
    }

    function updateSurfaceMines(dt, t) {
        if (!surface || !surfaceMines.length) return;
        for (let i = surfaceMines.length - 1; i >= 0; i--) {
            const mine = surfaceMines[i];
            mine.life -= dt;
            const age = t - mine.bornAt;
            const waterH = renderedWaterHeight(mine.x, mine.z, t);
            mine.waterH = waterH;
            const falling = age < mine.fallTime;

            // Vertical offset of the mine's water-surface point: free fall, then a damped dip and a slow bob.
            let yOff;
            if (falling) {
                yOff = mine.dropHeight - 4.9 * age * age;
                mine.body.rotation.y += dt * 2.5;
            } else {
                const settle = age - mine.fallTime;
                yOff = -0.07 * Math.exp(-settle * 3.2) * Math.cos(settle * 12.0) + Math.sin(t * 2.1 + mine.seed) * 0.012;
            }
            mine.yOff = yOff;
            mine.group.position.set(mine.x, waterH + yOff, mine.z);
            surface.localToWorld(mine.worldPos.set(mine.x, waterH + yOff, mine.z));
            // The foam line and sonar pulse stay glued to the water while the hull falls, dips and bobs.
            mine.waterline.position.y = 0.012 - yOff;
            mine.ring.position.y = 0.02 - yOff;

            if (!falling) {
                if (!mine.splashed) {
                    mine.splashed = true;
                    sound('splash', mine.worldPos);
                    addImpulse(mine.x, mine.z, 0.3);
                    cameraShake = Math.max(cameraShake, 0.02);
                    const wp = mine.worldPos;
                    emitSpray(wp, 26, 2.2);
                }

                // Settle onto the wave: tilt to the water normal, rock gently, keep making small ripples.
                hazardSurfaceNormal(mine.x, mine.z, t, mine.normal);
                _hazardQuat.setFromUnitVectors(UP_AXIS, mine.normal);
                mine.group.quaternion.slerp(_hazardQuat, 1 - Math.exp(-dt * 7));
                mine.body.rotation.x = Math.sin(t * 1.6 + mine.seed) * 0.06;
                mine.body.rotation.z = Math.cos(t * 1.3 + mine.seed) * 0.05;
                mine.body.rotation.y += dt * 0.35;
                if (t >= mine.rippleAt) {
                    addImpulse(mine.x, mine.z, 0.055);
                    mine.rippleAt = t + 2.6 + Math.random() * 1.6;
                }
            }

            const armed = t >= mine.armedAt;
            const blink = armed
                ? Math.pow(Math.max(0, Math.sin(t * 6.5 + mine.seed)), 8)
                : 0.35 + 0.15 * Math.sin(t * 2.0 + mine.seed);
            mine.beaconMat.opacity = 0.45 + 0.55 * blink;
            mine.glowMat.opacity = 0.18 + 0.6 * blink;
            mine.glow.scale.setScalar(0.26 + 0.22 * blink);
            mine.hullMat.emissiveIntensity = 0.06 + 0.32 * blink;
            const sonarPhase = (((t * 0.85 + mine.seed) % 1) + 1) % 1;
            mine.ring.scale.setScalar(0.55 + sonarPhase * 3.1);
            mine.ringMat.opacity = armed ? (1 - sonarPhase) * (1 - sonarPhase) * 0.55 : 0.12;
            mine.waterlineMat.opacity = 0.14 + 0.08 * Math.sin(t * 3 + mine.seed);

            let triggeredVictim = null;
            if (armed && mine.splashed && !duelHeld()) {
                const targetBot = mine.owner && mine.owner.opponent ? mine.owner.opponent : null;
                if (targetBot && targetBot.loaded && targetBot.group && !robotIsBlinking(targetBot)) {
                    const dx = targetBot.state.x - mine.x;
                    const dz = targetBot.state.z - mine.z;
                    if (dx * dx + dz * dz <= ROBOT_MINE_TRIGGER_RADIUS * ROBOT_MINE_TRIGGER_RADIUS && (targetBot.state.flightLift || 0) < 2.2) {
                        triggeredVictim = targetBot;
                    }
                }
            }

            if (triggeredVictim || mine.life <= 0) {
                detonateSurfaceMine(mine, triggeredVictim, t);
                releaseSurfaceMineEntry(mine);
                surfaceMines.splice(i, 1);
            }
        }
    }

    // updateSurface runs after the hazard updates, so they were laid on last frame's water. Re-seat them on
    // the freshly written height cache before drawing; otherwise they trail the water by one frame, which
    // lets slicks sink into (or float off) sharp ripple fronts.
    function syncHazardsToWater(t) {
        if (!surface) return;
        for (let i = 0; i < fuelSlicks.length; i++) {
            layFuelSlickOnWater(fuelSlicks[i], t);
        }
        for (let i = 0; i < surfaceMines.length; i++) {
            const mine = surfaceMines[i];
            mine.waterH = renderedWaterHeight(mine.x, mine.z, t);
            mine.group.position.y = mine.waterH + mine.yOff;
            surface.localToWorld(mine.worldPos.set(mine.x, mine.group.position.y, mine.z));
        }
    }

    function updateRobotDuel(dt, t) {
        if (robotFleet.length < 2) return;
        const blueRobot = robotFleet[0];
        const redRobot = robotFleet[1];
        if (!blueRobot.loaded || !redRobot.loaded || !blueRobot.group || !redRobot.group) return;

        const blueIncapacitated = robotIsIncapacitated(blueRobot, t);
        const redIncapacitated = robotIsIncapacitated(redRobot, t);
        if (blueIncapacitated) {
            blueRobot.state.isAiming = false;
            blueRobot.state.isSuperweaponCharging = false;
            blueRobot.state.isBeamCharging = false;
            cancelRobotActiveBeams(blueRobot);
        }
        if (redIncapacitated) {
            redRobot.state.isAiming = false;
            redRobot.state.isSuperweaponCharging = false;
            redRobot.state.isBeamCharging = false;
            cancelRobotActiveBeams(redRobot);
        }

        // While the chat director holds the fight nothing new begins; charges and running shots finish.
        const held = duelHeld();
        if (held) {
            robotFleet.forEach(function (bot) {
                const state = bot.state;
                if (state.isAiming && !state.isSuperweaponCharging && !state.isBeamCharging) state.isAiming = false;
            });
        }
        updateDuelPass(t);

        // Tactical hazard deployment: White Robot releases fuel slicks; Red Robot deploys Cryo/EMP Stasis Mines
        if (!held && !blueIncapacitated && !robotIsBlinking(blueRobot) && t - (blueRobot.state.lastFuelDropAt || -999) > ROBOT_FUEL_DROP_COOLDOWN) {
            spawnRobotFuelSlick(blueRobot, t);
        }
        if (!held && !redIncapacitated && !robotIsBlinking(redRobot) && t - (redRobot.state.lastMineAt || -999) > ROBOT_MINE_COOLDOWN) {
            spawnSurfaceMine(redRobot, t, Math.random() < 0.72 ? 'stasis' : 'blast');
        } else if (!held && !blueIncapacitated && !robotIsBlinking(blueRobot) && t - (blueRobot.state.lastMineAt || -999) > ROBOT_MINE_COOLDOWN * 1.35) {
            spawnSurfaceMine(blueRobot, t, 'blast');
        }

        const dx = redRobot.state.x - blueRobot.state.x;
        const dz = redRobot.state.z - blueRobot.state.z;
        const distance = Math.sqrt(dx * dx + dz * dz);

        const ROBOT_SUPER_DISTANCE = 8.85;

        const blueAimTime = blueRobot.state.isSuperweaponCharging ? 0.85 : (blueRobot.state.isBeamCharging ? ROBOT_BEAM_CHARGE_TIME : 0.42);
        if (!blueIncapacitated && blueRobot.state.isAiming && t - blueRobot.state.aimStart > blueAimTime) {
            const toOpponent = new THREE.Vector3(dx, 0, dz).normalize();
            if (blueRobot.forward.dot(toOpponent) > 0.96) {
                if (blueRobot.state.isBeamCharging) {
                    fireRobotBeam(blueRobot, redRobot, t);
                } else {
                    spawnRobotVolley(blueRobot, redRobot, t, blueRobot.state.isSuperweaponCharging);
                }
                blueRobot.state.isAiming = false;
                blueRobot.state.isSuperweaponCharging = false;
                blueRobot.state.isBeamCharging = false;
            }
        }
        const redAimTime = redRobot.state.isSuperweaponCharging ? 0.85 : (redRobot.state.isBeamCharging ? ROBOT_BEAM_CHARGE_TIME : 0.42);
        if (!redIncapacitated && redRobot.state.isAiming && t - redRobot.state.aimStart > redAimTime) {
            const toOpponent = new THREE.Vector3(-dx, 0, -dz).normalize();
            if (redRobot.forward.dot(toOpponent) > 0.96) {
                if (redRobot.state.isBeamCharging) {
                    fireRobotBeam(redRobot, blueRobot, t);
                } else {
                    spawnRobotVolley(redRobot, blueRobot, t, redRobot.state.isSuperweaponCharging);
                }
                redRobot.state.isAiming = false;
                redRobot.state.isSuperweaponCharging = false;
                redRobot.state.isBeamCharging = false;
            }
        }

        if (distance > ROBOT_SUPER_DISTANCE) {
            blueRobot.state.isAiming = false;
            blueRobot.state.isSuperweaponCharging = false;
            blueRobot.state.isBeamCharging = false;
            redRobot.state.isAiming = false;
            redRobot.state.isSuperweaponCharging = false;
            redRobot.state.isBeamCharging = false;
            return;
        }

        if (held) return;

        const isFar = distance > ROBOT_STAGE_FIRE_RANGE;

        // Reset non-superweapon aiming if we drifted too far
        if (isFar) {
            if (blueRobot.state.isAiming && !blueRobot.state.isSuperweaponCharging && !blueRobot.state.isBeamCharging) {
                blueRobot.state.isAiming = false;
            }
            if (redRobot.state.isAiming && !redRobot.state.isSuperweaponCharging && !redRobot.state.isBeamCharging) {
                redRobot.state.isAiming = false;
            }
        }

        const proximity = 1 - clamp(distance / ROBOT_STAGE_FIRE_RANGE, 0, 1);
        const blueCooldown = ROBOT_DUEL_COOLDOWN + Math.sin(t * 0.8) * 0.1;
        const redCooldown = ROBOT_DUEL_COOLDOWN * 1.12 + Math.cos(t * 0.7) * 0.08;

        if (!blueIncapacitated && !robotPassActive(blueRobot, t) && t - blueRobot.state.lastShot > blueCooldown && !blueRobot.state.isAiming) {
            const superWeaponReady = (t - blueRobot.state.lastSuperweaponAt > 15.0);
            const beamReady = (t - blueRobot.state.lastBeamAt > ROBOT_BEAM_COOLDOWN);
            if (superWeaponReady) {
                blueRobot.state.isAiming = true;
                blueRobot.state.aimStart = t;
                blueRobot.state.isSuperweaponCharging = true;
            } else if (!isFar) {
                blueRobot.state.isAiming = true;
                blueRobot.state.aimStart = t;
                if (beamReady && Math.random() < 0.38) {
                    blueRobot.state.isBeamCharging = true;
                }
            } else if (beamReady && Math.random() < 0.5) {
                // The Prism Lance also reaches across medium range
                blueRobot.state.isAiming = true;
                blueRobot.state.aimStart = t;
                blueRobot.state.isBeamCharging = true;
            }
        }
        if (!redIncapacitated && !robotPassActive(redRobot, t) && t - redRobot.state.lastShot > redCooldown && !redRobot.state.isAiming) {
            const superWeaponReady = (t - redRobot.state.lastSuperweaponAt > 15.0);
            const beamReady = (t - redRobot.state.lastBeamAt > ROBOT_BEAM_COOLDOWN);
            if (superWeaponReady) {
                redRobot.state.isAiming = true;
                redRobot.state.aimStart = t;
                redRobot.state.isSuperweaponCharging = true;
            } else if (!isFar) {
                redRobot.state.isAiming = true;
                redRobot.state.aimStart = t;
                if (beamReady && Math.random() < 0.38) {
                    redRobot.state.isBeamCharging = true;
                }
            } else if (beamReady && Math.random() < 0.5) {
                redRobot.state.isAiming = true;
                redRobot.state.aimStart = t;
                redRobot.state.isBeamCharging = true;
            }
        }

        // Ramming dash: close-range robots sometimes charge straight at each other
        if (distance < ROBOT_DASH_RANGE && distance > 0.001) {
            robotFleet.forEach(function (bot) {
                const state = bot.state;
                if (robotIsIncapacitated(bot, t) || state.dashUntil > t || t < (state.dashReadyAt || 0)) return;
                if (state.isAiming || robotIsBlinking(bot) || state.shieldUntil > t) return;
                state.dashUntil = t + ROBOT_DASH_DURATION;
                state.dashReadyAt = t + ROBOT_DASH_COOLDOWN;
                sound('dash', bot.group.position);
                state.dashVector.set(
                    (bot.opponent.state.x - state.x) / distance,
                    (bot.opponent.state.z - state.z) / distance
                );
                state.pendingThrusterRipple = Math.max(state.pendingThrusterRipple || 0, 1.1);
            });
        }
        if ((blueRobot.state.dashUntil > t || redRobot.state.dashUntil > t) && distance < ROBOT_DASH_COLLIDE_RANGE) {
            resolveRammingCollision(blueRobot, redRobot, t);
        }

        // Showcase blink: threatened robots flash-step sideways on their own rhythm
        robotFleet.forEach(function (bot) {
            const state = bot.state;
            if (robotIsIncapacitated(bot, t) || robotIsBlinking(bot) || t < (state.blinkReadyAt || 0)) return;
            if (state.isAiming || state.shieldUntil > t || state.dashUntil > t) return;
            if (!bot.opponent.state.isAiming) return;
            const dx = bot.opponent.state.x - state.x;
            const dz = bot.opponent.state.z - state.z;
            const len = Math.hypot(dx, dz);
            if (len < 0.001 || len > ROBOT_SUPER_DISTANCE) return;
            const sign = Math.random() < 0.5 ? 1 : -1;
            startRobotBlink(bot, t, (-dz / len) * sign, (dx / len) * sign);
        });

        if (!updateRobotDuel.lastPulse || t - updateRobotDuel.lastPulse > 0.35) {
            const midX = (blueRobot.state.x + redRobot.state.x) * 0.5;
            const midZ = (blueRobot.state.z + redRobot.state.z) * 0.5;
            addImpulse(midX, midZ, 0.035 + proximity * 0.07);
            updateRobotDuel.lastPulse = t;
        }
    }

    function updateFloatingRobot(dt, t) {
        ensureRobotPhysicsState();
        loadFloatingRobot();
        // Phase 1: Update all robot positions first so heightAt sees a consistent snapshot
        robotFleet.forEach(function (bot, index) {
            updateRobotPositionPhase(bot, dt, t, index);
        });
        keepRobotsApart(t);
        const size = 1 - 0.22 * narrowness();
        for (let i = 0; i < robotFleet.length; i++) if (robotFleet[i].group) robotFleet[i].group.scale.setScalar(size);
        // Phase 2: Compute heights, visuals and rotations with synchronized positions
        robotFleet.forEach(function (bot, index) {
            updateRobotVisualsPhase(bot, dt, t, index);
        });
        // Phase 3: pose the robots before anything shoots, so that shots leave this frame's fists
        robotFleet.forEach(function (bot) {
            updateRobotAnimator(bot, dt, t);
        });
        updateRobotThrusterRipples(t);
        updateRobotDamageSmoke(t);
        updateFuelSlicks(dt, t);
        updateSurfaceMines(dt, t);
        updateRobotCounterpulse(t);
        updateNovaClash(dt, t);
        updateRobotDuel(dt, t);
        updateEnergyProjectiles(dt, t);
        updateRobotBeams(dt, t);
        updateRobotShields(dt, t);
        updateRobotBlink(dt, t);
        updateBlinkGhosts();
        aliasPrimaryRobot(robotFleet[0]);
    }

    function updateRobotCounterpulse(t) {
        robotFleet.forEach(function (bot) {
            const state = bot.state;
            if (!bot.loaded || !bot.group || robotIsBlinking(bot)) return;
            if (state.hits - state.empHits < 5 || t < state.empReadyAt) return;
            state.empHits = state.hits;
            state.empReadyAt = t + ROBOT_EMP_COOLDOWN;
            const center = robotAimPoint(bot);
            const color = bot.id === 'blue' ? 0xa78bfa : 0xffd166;
            // A battered robot turns incoming fire around for one comeback beat.
            for (let i = energyProjectiles.length - 1; i >= 0; i--) {
                const shot = energyProjectiles[i];
                if (shot.source === bot || shot.clashTarget || shot.mesh.position.distanceTo(center) > ROBOT_EMP_RANGE) continue;
                if (shot.isSuper || shot.ricocheted) {
                    spawnShieldDeflectEffects(shot.mesh.position, color);
                    disposeEnergyProjectile(shot);
                    energyProjectiles.splice(i, 1);
                } else if (shot.source && shot.source.group) {
                    redirectEnergyProjectile(shot, bot);
                    spawnShieldDeflectEffects(shot.mesh.position, color);
                }
            }
            const opponent = bot.opponent;
            if (opponent && opponent.group && robotAimPoint(opponent).distanceTo(center) <= ROBOT_EMP_RANGE) {
                opponent.state.isAiming = false;
                opponent.state.isBeamCharging = false;
                opponent.state.isSuperweaponCharging = false;
                opponent.state.lastShot = t + 0.7;
                startRobotBarrelRoll(opponent, t, bot.id === 'blue' ? 1 : -1);
                for (let i = activeBeams.length - 1; i >= 0; i--) {
                    if (activeBeams[i].bot !== opponent) continue;
                    releaseBeam(activeBeams[i]);
                    activeBeams.splice(i, 1);
                }
            }
            // one pulse over the water, a burst of light around the robot
            const shock = acquireShockwave(center, color, 0.8, UP_AXIS);
            shockwaves.push({ mesh: shock, life: 0.7, maxLife: 0.7, maxScale: 8, baseOpacity: 0.8, kind: 'empCounterpulse' });
            emitSparks('clashSpark', center, UP_AXIS, color);
            spawnShieldActivateEffects(bot);
            sound('emp', center);
            flashImpactLight(center, color, 14, 14, 0.45);
            state.hitFlash = Math.max(state.hitFlash, 0.8);
            cameraShake = Math.max(cameraShake, 0.16);
        });
    }

    function redirectEnergyProjectile(projectile, defender) {
        const shooter = projectile.source;
        projectile.target = shooter;
        projectile.source = defender;
        projectile.ricocheted = true;
        const back = robotAimPoint(shooter).sub(projectile.mesh.position);
        if (back.lengthSq() > 0.001) projectile.direction.copy(back.normalize());
        projectile.speed = ROBOT_SHIELD_RICOCHET_SPEED;
        projectile.color = defender.projectileHex;
        // the returned shot takes the colour of the shield's owner
        if (fx) {
            const kind = defender.id === 'blue' ? 'laser' : 'plasma';
            fx.tracers.release(projectile.tracer);
            projectile.tracer = fx.tracers.acquire(kind, projectile.color);
            drawEnergyProjectile(projectile, globalTime);
        }
        projectile.life = Math.max(projectile.life, 1.0);
        projectile.maxLife = Math.max(projectile.maxLife, projectile.life);
    }

    // The water itself is drawn by the stage (water-field, water-material); this is only its grid space.
    function createHeightfield() {
        surface = new THREE.Group();
        surface.position.set(0, -2.55, -5.3);
        scene.add(surface);
        slickLayer = new THREE.Group();
        surface.add(slickLayer);
        tintData = new Float32Array(stage.water.tintCols * stage.water.tintRows * 4);
        stageFrame.reflectionHidden[0] = slickLayer;
        stageFrame.planeY = surface.position.y;
    }

    function emitSceneSound(type, detail) {
        const bus = window.AuraChatActivity;
        if (bus && typeof bus.emit === 'function') bus.emit(type, detail);
    }

    function sound(name, position) {
        if (sceneEvents) sceneEvents.play(name, position);
    }

    function initScene() {
        if (scene) return true;
        const api = window.AuraThreeDeeStage;
        if (!api) return false;
        sceneGeneration++;

        colorLow = new THREE.Color(0x101626);
        colorMid = new THREE.Color(0x24324c);
        colorHigh = new THREE.Color(0x9bd7ff);
        colorAccent = new THREE.Color(0x7dd3fc);
        colorAccentNext = new THREE.Color(0x7dd3fc);

        const debug = window.__auraThreeDeeDebug || {};
        try {
            stage = api.createStage({
                canvas,
                width: window.innerWidth,
                height: window.innerHeight,
                dpr: window.devicePixelRatio || 1,
                tier: debug.tier,
                allowSoftware: !!debug.allowSoftware,
                grid: GRID
            });
        } catch (err) {
            console.warn('[ThreeDeeShader] WebGL unavailable:', err);
            stage = null;
            stageFailed = true;
            return false;
        }
        renderer = stage.renderer;
        warm = null;
        startedAt = realTime;
        scene = stage.scene;
        camera = stage.camera;
        cameraRig = api.createCameraRig(camera);
        director = api.createDirector({ random: Math.random });
        sceneEvents = api.createSceneEvents(emitSceneSound, cameraRig.toScreen);
        stageMood.camera = camera;
        const activity = window.AuraChatActivity;
        if (activity && typeof activity.snapshot === 'function' && activity.snapshot().busy) director.activity('busy');

        const ambient = new THREE.HemisphereLight(0xcfe2ff, 0x1a1428, 1.15);
        scene.add(ambient);

        // a near white key: red armour turns grey-brown under a blue one
        const key = new THREE.DirectionalLight(0xfff1ea, 2.1);
        key.position.set(-3, 6, 7);
        scene.add(key);

        key.target.position.set(0, -2.55, -3.2);
        scene.add(key.target);

        // the aurora behind: teal on the left, violet on the right, as rims round both
        const rim = new THREE.DirectionalLight(0x3df2e0, 1.9);
        rim.position.set(-6, 3, -6);
        scene.add(rim);
        const rimViolet = new THREE.DirectionalLight(0xa47bff, 2.2);
        rimViolet.position.set(6, 3.5, -5);
        scene.add(rimViolet);

        for (let i = 0; i < MAX_IMPACT_LIGHTS; i++) {
            const light = new THREE.PointLight(0xffffff, 0, 10);
            scene.add(light);
            impactLights.push({ light, life: 0, maxLife: 1, baseIntensity: 0 });
        }

        createHeightfield();
        ensureRobotPhysicsState();
        createEffects(api);
        loadFloatingRobot();

        if (!smokeTexture) smokeTexture = createSmokeTexture();

        raycaster = new THREE.Raycaster();
        mousePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -surface.position.y);
        mouseGlow = new THREE.Sprite(new THREE.SpriteMaterial({
            map: smokeTexture,
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        }));
        mouseGlow.visible = false;
        scene.add(mouseGlow);

        // mist banks behind the action; the flat camera sees them edge on, so they stay faint
        if (fogPlanes.length === 0) {
            for (let i = 0; i < 15; i++) {
                const material = new THREE.MeshBasicMaterial({
                    map: smokeTexture,
                    transparent: true,
                    opacity: 0.045,
                    depthWrite: false,
                    color: 0x9bd7ff,
                    blending: THREE.AdditiveBlending
                });
                const plane = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), material);
                plane.position.set((Math.random() - 0.5) * 30, -2.0, -14 - Math.random() * 16);
                plane.rotation.x = -Math.PI / 2;
                scene.add(plane);
                fogPlanes.push({
                    mesh: plane,
                    vx: (Math.random() * 0.5 + 0.5),
                    vz: 0,
                    baseY: -2.35 + Math.random() * 0.4
                });
            }
        }

        // sky, crystals, water and the passes get their shaders while the robots are still on their way
        stage.compile().catch(function () { /* the warm-up asks again */ });
        return true;
    }

    function duelIsSafe(t) {
        if (energyProjectiles.length || activeBeams.length) return false;
        // stun and fire may outlast the director's patience; the animator ends them softly
        for (let i = 0; i < robotFleet.length; i++) {
            const bot = robotFleet[i];
            const state = bot.state;
            if (state.isAiming || state.isSuperweaponCharging || state.isBeamCharging) return false;
            if (state.dashUntil > t || state.rollUntil > t || robotIsBlinking(bot)) return false;
        }
        return true;
    }

    // Moves every weapon timer by delta seconds: a held fight does not come back with everything ready, a
    // busy chat brings the weapons back sooner. Effect ends, water modes and hazard lives are not touched.
    function shiftDuelTimers(delta) {
        for (let i = 0; i < robotFleet.length; i++) {
            const state = robotFleet[i].state;
            state.lastShot += delta;
            state.lastSuperweaponAt += delta;
            state.lastBeamAt += delta;
            state.lastMineAt += delta;
            state.lastFuelDropAt += delta;
            state.shieldReadyAt += delta;
            state.blinkReadyAt += delta;
            state.dashReadyAt += delta;
            state.empReadyAt += delta;
        }
        novaClashReadyAt += delta;
        duelPass.nextAt += delta;
    }

    function duelHeld() {
        return !!(command && command.hold);
    }

    function applyDirectorCommand(dt, t) {
        if (command.hold) {
            shiftDuelTimers(dt);
        } else if (command.tempo > 1) {
            shiftDuelTimers(-(command.tempo - 1) * dt);
        }
        for (let i = 0; i < robotFleet.length; i++) {
            const bot = robotFleet[i];
            // during a truce both rest: no new hops
            if (command.truce && Number.isFinite(bot.state.nextFlightAt)) bot.state.nextFlightAt += dt;
            if (command.newRound) {
                bot.state.hits = 0;
                bot.state.empHits = 0;
                if (bot.damage) bot.damage.repair(0.12);
            } else if (repairUntil > 0 && t > repairUntil && bot.damage) {
                bot.damage.repair(0);
            }
            if (command.gestures && bot.animator) {
                const name = bot.id === 'blue' ? command.gestures.blue : command.gestures.red;
                if (bot.animator.gesture(name) > 0 && bot.group) {
                    sound(name === 'cheer' ? 'cheer' : name === 'laugh' ? 'laugh' : name === 'facepalm' ? 'sad' : 'servo', bot.group.position);
                }
            }
        }
        if (command.truce) mendDuringTruce(t);
        if (command.newRound) repairUntil = t + 10;
        else if (repairUntil > 0 && t > repairUntil) repairUntil = -999;

        if (command.waveRing) {
            const centreZ = -0.3;
            addImpulse(0, centreZ, 1.25);
            ensureImpactAssets();
            const centre = new THREE.Vector3(0, surface.position.y + 0.12, centreZ + surface.position.z);
            const ring = acquireShockwave(centre, 0x7dd3fc, 0.55, UP_AXIS);
            shockwaves.push({ mesh: ring, life: 1.4, maxLife: 1.4, maxScale: 17, baseOpacity: 0.55, kind: 'chatWaveRing' });
        }
    }

    let _fitPoint = null;

    // AURA GO stays between the two robots: sized by where its edge lands in the picture, only when the framing changes
    function fitTextRelief() {
        if (!surface) return;
        const aspect = cameraRig.view.aspect;
        if (Math.abs(aspect - textFraming.aspect) < 0.001 && Math.abs(cameraRig.raise - textFraming.raise) < 0.4 &&
            Math.abs(cameraRig.back - textFraming.back) < 0.4) return;
        textFraming.aspect = aspect;
        textFraming.raise = cameraRig.raise;
        textFraming.back = cameraRig.back;
        if (!_fitPoint) _fitPoint = new THREE.Vector3();
        _fitPoint.set(4.5, -2.55, TEXT_CENTRE_Z - 5.3).project(camera);
        // an upright page has the robots closer together, measured in picture widths
        const room = aspect < 1.2 ? 0.4 : 0.48;
        const fit = clamp(room / Math.max(0.001, Math.abs(_fitPoint.x)), 0.3, 1);
        textWorldWidth = 9.0 * fit;
        textWorldDepth = 24.0 * fit;
    }

    const _mendPoint = new THREE.Vector3();
    let nextMendAt = 0;
    let mendTurn = 0;

    // small welding sparks on one robot after the other, between their gestures
    function mendDuringTruce(t) {
        if (t < nextMendAt || !robotFleet.length) return;
        nextMendAt = t + 3.5 + Math.random() * 3;
        const bot = robotFleet[mendTurn++ % robotFleet.length];
        if (!bot.loaded || !bot.group) return;
        if (bot.damage) bot.damage.repair(0.06);
        robotAimPoint(bot, _mendPoint);
        _mendPoint.x += (Math.random() - 0.5) * 0.5;
        _mendPoint.y += (Math.random() - 0.5) * 0.4;
        _mendPoint.z += 0.45;
        emitSparks('repairSpark', _mendPoint, UP_AXIS, 0xbfe9ff);
        sound('servo', bot.group.position);
    }

    function flickerGrid(amount, t) {
        if (stage) stage.water.setFlicker(amount > 0 ? amount * (0.6 + 0.4 * Math.sin(t * 47)) : 0);
    }

    function updateStageCamera(dt) {
        if (!cameraRig) return;
        for (let i = 0; i < cameraTargets.length; i++) {
            const bot = robotFleet[i];
            const target = cameraTargets[i];
            target.active = !!(bot && bot.loaded && bot.group);
            if (!target.active) continue;
            target.x = bot.group.position.x;
            target.y = bot.group.position.y;
            target.z = bot.group.position.z;
            target.height = bot.id === 'red' ? ROBOT_RED_TARGET_SIZE : 1.45;
            target.radius = target.height * 0.36 * bot.group.scale.x;
        }
        cameraRig.update(dt, cameraTargets, cameraShake);
        fitTextRelief();
        cameraShake *= 0.82;
        if (cameraShake < 0.003) cameraShake = 0;
        stageMood.aspect = cameraRig.view.aspect;
        stageMood.tanH = cameraRig.view.tanH;
        stageMood.tanV = cameraRig.view.tanV;
    }

    function resize() {
        if (!stage || !cameraRig) return;
        const width = window.innerWidth;
        const height = window.innerHeight;
        stage.setSize(width, height, window.devicePixelRatio || 1);
        cameraRig.setAspect(width / height);
    }

    // Module-scoped scratch objects to avoid per-frame GC allocation
    const _colorScratch = typeof THREE !== 'undefined' ? new THREE.Color() : null;
    const _scratchVec3 = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
    const _duelVector = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;

    // Mode 3 and 4 colours are computed here and handed to the water as a small table.
    function updateSurface(t) {
        if (!tintData) return;
        const colourMode = currentMode === 3 || previousMode === 3;
        const vortexMode = currentMode === 4 || previousMode === 4;
        const weight = Math.min(1, modeWeight(3, t) + modeWeight(4, t));
        if (weight <= 0.001) {
            if (tinted) stage.water.setTint(null);
            tinted = false;
            return;
        }
        const cols = stage.water.tintCols;
        const rows = stage.water.tintRows;
        const colorScratch = _colorScratch || new THREE.Color();
        for (let row = 0; row < rows; row++) {
            const z = (row / (rows - 1) - 0.5) * GRID.depth;
            for (let col = 0; col < cols; col++) {
                const x = (col / (cols - 1) - 0.5) * GRID.width;
                // only the fire pattern of mode 3 looks at the height
                const height = colourMode ? heightAt(x, z, t) : 0;
                colorForHeight(height, colorScratch);
                if (colourMode) colorOverrideForPosition(x, z, height, t, colorScratch);
                if (vortexMode) colorVortexForPosition(x, z, height, t, colorScratch);
                const i = (row * cols + col) * 4;
                tintData[i] = colorScratch.r;
                tintData[i + 1] = colorScratch.g;
                tintData[i + 2] = colorScratch.b;
                tintData[i + 3] = weight;
            }
        }
        stage.water.setTint(tintData);
        tinted = true;
    }

    function fillWaterFrame(t) {
        waterFrame.time = t;
        waterFrame.impulses = impulses;
        waterFrame.ripples = robotThrusterRipples;
        waterFrame.bots = robotFleet;
        waterFrame.swell = STAGE_SWELL;
        waterFrame.ringScale = STAGE_RING_SCALE;
        waterFrame.stormScale = STAGE_STORM_SCALE;
        waterFrame.mouseRound = true;
        waterFrame.waveInfluence = robotWaveInfluenceForFlightHeight;
        waterFrame.heightAt = heightAtNow;
        const weights = waterFrame.weights;
        weights.text = modeWeight(0, t);
        weights.mouse = modeWeight(1, t);
        weights.colour = modeWeight(3, t);
        weights.vortex = modeWeight(4, t);
        const mouse = waterFrame.mouse;
        mouse.x = mouseGridX;
        mouse.z = mouseGridZ;
        mouse.active = mouseActive;
        mouse.down = mouseDown;
        if (textMask) {
            waterFrame.textMask.data = textMask;
            waterFrame.textMask.width = textMaskSize.width;
            waterFrame.textMask.height = textMaskSize.height;
            waterFrame.glowMask.data = textGlow;
            waterFrame.glowMask.width = textMaskSize.width;
            waterFrame.glowMask.height = textMaskSize.height;
            waterFrame.textSample = sampleTextMask;
            waterFrame.letters = textLetters;
            waterFrame.textElapsed = modeElapsed(0, t);
            waterFrame.textRelief = TEXT_RELIEF_HEIGHT;
            waterFrame.textArea.width = textWorldWidth;
            waterFrame.textArea.depth = textWorldDepth;
            waterFrame.textArea.centreZ = TEXT_CENTRE_Z;
        }
        return waterFrame;
    }

    function heightAtNow(x, z) {
        return heightAt(x, z, globalTime);
    }

    function render(time) {
        if (!active) return;
        animationId = requestAnimationFrame(render);

        // Use actual elapsed wall-clock time for smooth animation
        // regardless of monitor refresh rate
        const elapsed = lastFrame > 0 ? (time - lastFrame) : DEFAULT_FRAME_INTERVAL;
        lastFrame = time;

        // Clamp to prevent physics explosion after tab-switch or stall
        const rawDt = Math.min(elapsed * 0.001, 0.1);
        realTime += rawDt;
        updateWorldTimeScale(rawDt);
        const dt = rawDt * worldTimeScale;
        globalTime += dt;
        const t = globalTime;
        // the director counts real seconds; after a hidden tab the whole gap, so that old reactions expire
        directorSafe.safe = duelIsSafe(t);
        command = director.update(directorGap > 0 ? directorGap : Math.min(elapsed * 0.001, 5), directorSafe);
        directorGap = 0;
        applyDirectorCommand(rawDt, t);
        updateMode(dt, t);
        if (currentMode === 2) {
            spawnImpulse(t, false);
        }
        pruneImpulses(t);
        updateFloatingRobot(dt, t);
        updateParticles(dt, t);
        updateSurface(t);
        syncHazardsToWater(t);
        updateEffects(dt, t);
        flickerGrid(command.gridFlicker, realTime);
        updateStageCamera(rawDt);

        stageFrame.t = t;
        stageFrame.dt = dt;
        stageFrame.frameMs = elapsed;
        stageFrame.hold = worldTimeScale < 0.99;
        stageFrame.water = fillWaterFrame(t);
        // Nothing is drawn while the robots load and the shaders build in the background: a draw would wait for the
        // shaders on this thread. The still picture shows meanwhile; a robot that will not load does not keep it.
        if (!warm) {
            stage.prepare();
            const robotsReady = robotFleet.length && robotFleet.every(function (bot) { return bot.loaded && bot.group; });
            if (!robotsReady && realTime - startedAt < STAGE_ROBOT_WAIT) return;
            warm = prepareWarmUp(t);
        }
        if (!warm.done) {
            if (stage.prepare() || (!warm.ready && realTime - warm.since < 8)) return;
            finishWarmUp();
            return;     // revealed with the next picture, not with this expensive one
        }
        stage.render(stageFrame);
        showStage();
    }

    // One of everything the fight can bring up, so that no shader is built at its first use: compiled in the
    // background, then drawn once while the canvas is still hidden.
    function prepareWarmUp(t) {
        const job = { ready: false, done: false, since: realTime, draw: null };
        if (!fx || !surface) {
            job.done = true;
            return job;
        }
        ensureImpactAssets();
        if (!smokeTexture) smokeTexture = createSmokeTexture();
        const at = new THREE.Vector3(0, surface.position.y + 0.8, -6);
        const near = new THREE.Vector3(0.6, at.y, at.z);
        const flecks = [acquireSprite(at.x, at.y, at.z, 0xffffff, 0.01, THREE.AdditiveBlending),
            acquireSprite(near.x, near.y, near.z, 0xffffff, 0.01, THREE.NormalBlending)];
        const ring = acquireShockwave(at, 0xffffff, 0.01, UP_AXIS);
        const meteor = new THREE.Mesh(window.sphereGeom, window.sphereMat);
        meteor.position.copy(at);
        scene.add(meteor);
        const slick = acquireFuelSlickEntry();
        slick.x = 0;
        slick.z = -0.7;
        layFuelSlickOnWater(slick, t);
        slick.material.uniforms.fade.value = 0.01;
        const mines = ['blast', 'stasis'].map(function (type, i) {
            const mine = acquireSurfaceMineEntry(type);
            mine.group.position.set(i - 0.5, 0.05, -0.7);
            return mine;
        });
        const shields = function () {
            robotFleet.forEach(function (bot) {
                ensureRobotShield(bot);
                if (bot.shieldFx) bot.shieldFx.object.visible = true;
                spawnBlinkGhost(bot);
            });
        };
        shields();
        job.draw = function () {
            // the short-lived things are made only now, or they would have died while the shaders were built
            shields();
            const tracer = fx.tracers.acquire('beam', 0xffffff);
            fx.tracers.set(tracer, at, UP_AXIS, 1, globalTime);
            fx.bolts.spawn(at, near, 0xffffff, _chargeArc);
            emitSparks('hit', at, UP_AXIS, 0xffffff);
            emitSpray(at, 4, 1);
            fireEmit('flame', at, 0.3, 0.5);
            fireEmit('smoke', at, 0.3, 0.5, 0.2);
            explode(at, 0.4, 0.3);
            updateEffects(0.016, globalTime);
            stage.render(stageFrame);
            flecks.forEach(releaseSprite);
            releaseShockwave(ring);
            scene.remove(meteor);
            releaseFuelSlickEntry(slick);
            mines.forEach(releaseSurfaceMineEntry);
            robotFleet.forEach(function (bot) {
                if (bot.shieldFx) bot.shieldFx.object.visible = false;
            });
            while (blinkGhosts.length) scene.remove(blinkGhosts.pop().root);
            fx.tracers.release(tracer);
            fx.bolts.clear();
            fx.sparks.clear();
            fx.fire.clear();
        };
        const settle = function () { job.ready = true; };
        stage.compile().then(settle, settle);
        return job;
    }

    function finishWarmUp() {
        warm.draw();
        warm.draw = null;
        warm.done = true;
    }

    function startLoop() {
        if (!active || animationId || document.hidden) return;
        lastFrame = 0;
        animationId = requestAnimationFrame(render);
    }

    function stopLoop() {
        if (animationId) {
            cancelAnimationFrame(animationId);
            animationId = null;
        }
    }

    // A hidden tab only pauses: all duel timers advance in render(), so the battle freezes intact.
    function pause() {
        if (!active) return;
        if (!pausedAt) pausedAt = performance.now();
        stopLoop();
    }

    function resume() {
        if (!active) return;
        if (pausedAt) directorGap = Math.max(0, (performance.now() - pausedAt) * 0.001);
        pausedAt = 0;
        startLoop();
    }

    function start() {
        if (active || stageFailed || contextLost || !shouldRun()) return;
        if (!window.AuraThreeDeeStage) return;

        if (!canvas) createCanvas();
        if (!initScene()) return;
        active = true;
        lastFrame = 0;
        globalTime = 0;
        pausedAt = 0;
        canvas.style.display = 'block';
        currentMode = 0;
        resetModeTransition(globalTime);
        enterMode(currentMode, modeStartTime);

        if (currentMode === 2 && impulses.length === 0) {
            addImpulse(0, 0, 0.9);
        }
        startLoop();
    }

    function stop() {
        active = false;
        stopLoop();
        contextLost = false;
        disposeThreeDeeScene();
    }

    function sync() {
        if (shouldRun()) {
            start();
        } else {
            // a real change away (theme, width, reduced motion) lifts the failure latches
            stageFailed = false;
            restoreTried = false;
            if (active || scene || canvas) stop();
        }
    }

    function onResize() {
        if (active) resize();
        // crossing the narrow limit while dragging must not rebuild the scene on every step
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(sync, 250);
    }

    function onChatActivity(event) {
        const type = event && event.detail && event.detail.type;
        if (director && type) director.activity(type);
    }

    function onChatTyping(event) {
        if (director && event.target && event.target.id === 'user-input') director.typing();
    }

    function init() {
        if (!window.THREE) return;
        sync();

        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        window.addEventListener('aurago:themechange', sync);
        window.addEventListener('aurago:theme-effects-loaded', function () {
            robotFleet.forEach(function (bot) {
                bot.loadWarned = false;
                bot.nextLoadRetryAt = 0;
            });
            sync();
            if (active && scene) {
                loadFloatingRobot();
            }
        });
        window.addEventListener('resize', onResize);
        window.addEventListener('aurago:chat-activity', onChatActivity);
        document.addEventListener('input', onChatTyping, true);
        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            if (mq.addEventListener) {
                mq.addEventListener('change', sync);
            } else if (mq.addListener) {
                mq.addListener(sync);
            }
        }
        document.addEventListener('visibilitychange', function () {
            if (document.hidden) {
                pause();
            } else {
                sync();
                resume();
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.AuraGoThreeDee = {
        start,
        stop,
        sync,
        impulse: function (x, z, strength) {
            addImpulse(
                typeof x === 'number' ? x : 0,
                typeof z === 'number' ? z : 0,
                typeof strength === 'number' ? strength : 0.85
            );
        },
        setMode: function (mode) {
            if (typeof mode !== 'number') return;
            setMode(mode);
        },
        debugState: function () {
            const duelDistance = robotFleet.length >= 2
                ? Math.sqrt(
                    (robotFleet[0].state.x - robotFleet[1].state.x) * (robotFleet[0].state.x - robotFleet[1].state.x) +
                    (robotFleet[0].state.z - robotFleet[1].state.z) * (robotFleet[0].state.z - robotFleet[1].state.z)
                )
                : null;
            return {
                active,
                stage: stage ? stage.stats() : null,
                director: director ? director.snapshot() : null,
                sceneTime: globalTime,
                robotCount: robotFleet.length,
                loadedRobots: robotFleet.filter(function (bot) { return bot.loaded; }).length,
                energyProjectiles: energyProjectiles.length,
                thrusterRipples: robotThrusterRipples.length,
                duelDistance,
                robotHits: robotFleet.map(function (bot) { return bot.state.hits || 0; }),
                robotFlightLift: robotFleet.map(function (bot) { return bot.state.flightLift || 0; }),
                worldTimeScale: worldTimeScale,
                activeBeams: activeBeams.length,
                robotShields: robotFleet.map(function (bot) { return (bot.state.shieldUntil || -999) > globalTime; }),
                robotBlinks: robotFleet.map(function (bot) { return robotIsBlinking(bot); }),
                blinkGhosts: blinkGhosts.length,
                novaClashReadyIn: Math.max(0, novaClashReadyAt - globalTime),
                surfaceMines: surfaceMines.length,
                fuelSlicks: fuelSlicks.length,
                robotBurning: robotFleet.map(function (bot) { return robotIsBurning(bot, globalTime); }),
                robotStunned: robotFleet.map(function (bot) { return robotIsStunned(bot, globalTime); }),
                robotIncapacitated: robotFleet.map(function (bot) { return robotIsIncapacitated(bot, globalTime); })
            };
        }
    };
})();

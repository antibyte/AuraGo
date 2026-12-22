/* Aura Drift - 3D effects: soft lit particles, skid ribbon, rings, beams and the event to effect mapping.
 *
 * Space: three space is [x, up, y_sim]. Sim events carry (x, y); they become (x, height, y) here.
 * Everything runs from two instanced billboard pools (alpha and additive) fed by one ring buffer of
 * `q.particles` particles. Particles are plain typed arrays: no allocation per particle or frame.
 * Math.random is allowed here (presentation only). Hits on animals and props never produce gore. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    if (typeof AD.createFxResources !== 'function') return;
    const NO_FLAMES = { begin() {}, level() {}, car() {}, torch() {}, end() {}, show() {}, setTier() {}, setReducedMotion() {}, reset() {}, stats: () => null, dispose() {} };
    const clamp = AD.clamp, rnd = Math.random, TAU = Math.PI * 2;
    const rr = (a, b) => a + (b - a) * rnd();
    /* Stochastic rounding: turns a rate times dt into a whole number of particles. */
    const N = x => { const f = Math.floor(x); return f + (rnd() < x - f ? 1 : 0); };
    const K_BOUNCE = 1, K_FLUTTER = 2, K_DIE = 3;

    AD.createFx = function (T, scene, q) {
        let gl = q || AD.QUALITY.medium.gl;
        const root = new T.Group();
        root.name = 'fx';
        scene.add(root);
        const colour = new T.Color();
        const col = (hex, k) => { colour.set(hex); k = k || 1; return [colour.r * k, colour.g * k, colour.b * k]; };
        const res = AD.createFxResources(T);
        const { atlas, noise, frames: F, surfaces, skidTints: SKID, motes: MOTES, carGeo: GEO, featherSets: FEATHER_SETS,
            makeStore, makePool, buildPalettes, stepParticles, createSkidRibbon, exhaustAnchor, skidOps: SKOPS,
            PARTICLE_VS, PARTICLE_FS, BEAM_VS, BEAM_FS, AURA_G_VS, AURA_G_FS } = res;
        const GEO_DEFAULT = GEO.vektor;
        const U = {
            uMap: { value: atlas }, uNoise: { value: noise }, uTime: { value: 0 }, uPlayer: { value: new T.Vector4(0, 0, 0, 0) },
            uSunDir: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color(1, 1, 1) },
            uAmb: { value: new T.Color(0.4, 0.4, 0.4) }, uFog: { value: new T.Color(0.7, 0.7, 0.7) }, uFogR: { value: new T.Vector2(100, 900) }
        };
        /* Frames of the old atlas that the procedural shader replaced. */
        const FLAME_FR = F.FIRE;
        let warmShown = false, warm = 3;   /* frames in which every program is drawn once, so the scene compile pass sees all of them */

        /* ---- palettes ------------------------------------------------------ */
        const pal = buildPalettes(col);
        const {
            white: WHITE, hot: HOT, fire: FIRE, ember: EMBER, black: BLACK,
            fb0: FB0, fb1: FB1, fbHot: FB_HOT, fbDark: FB_DARK,
            smoke0: SMOKE0, smoke1: SMOKE1, soot0: SOOT0, soot1: SOOT1, rock: ROCK,
            turbo: TURBO, turboSoft: TURBO_SOFT,
            railAim: RAIL_AIM, rope: ROPE, ufo0: UFO0, ufo1: UFO1, overCore: OVER_CORE,
            party: PARTY, gold: GOLD, ice0: ICE0, ice1: ICE1, purple: PURPLE, pink: PINK,
            teal: TEAL, elec: ELEC, straw0: STRAW0, straw1: STRAW1, wood: WOOD,
            stink0: STINK0, stink1: STINK1, siphon: SIPHON, sticky: STICKY, webSilk: WEB_SILK
        } = pal;
        const SURF = {};
        /* Drift sparks in saturated HDR, so the tier reads at a glance. */
        const SPARKS = [[0.05, 1.3, 3.2], [3.2, 0.85, 0.03], [2.8, 0.1, 2.6]], ZAP = [0.35, 0.9, 2.6];
        for (const key in surfaces) SURF[key] = Object.assign({}, surfaces[key], { c0: col(surfaces[key].c0), c1: col(surfaces[key].c1) });

        /* ---- particle store ---------------------------------------------- */
        let S = null, pools = null, dens = 1, curFloor = 0;
        function buildPools() {
            if (pools) for (const p of pools) { p.mesh.removeFromParent(); p.geo.dispose(); p.mat.dispose(); }
            const cap = Math.max(60, gl.particles | 0);
            S = makeStore(cap);
            pools = [makePool(T, root, U, cap, false), makePool(T, root, U, cap, true)];
            warm = 3;
            dens = clamp(cap / 1500, 0.4, 1.5);
        }
        const cnt = n => Math.max(1, Math.round(n * (0.75 + 0.25 * dens)));

        function spawn(fr, add, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag, grav, str, lit, spin, kind) {
            const i = S.cur; S.cur = (i + 1) % S.cap;
            S.x[i] = x; S.y[i] = y; S.z[i] = z; S.vx[i] = vx; S.vy[i] = vy; S.vz[i] = vz;
            S.floor[i] = curFloor; S.seed[i] = rnd();
            S.age[i] = 0; S.life[i] = life; S.s0[i] = s0; S.s1[i] = s1; S.a[i] = a; S.drag[i] = drag; S.grav[i] = grav;
            S.str[i] = str; S.lit[i] = lit; S.rot[i] = rnd() * TAU; S.spin[i] = spin; S.fr[i] = fr; S.fl[i] = add | (kind << 1);
            S.c0[i * 3] = c0[0]; S.c0[i * 3 + 1] = c0[1]; S.c0[i * 3 + 2] = c0[2];
            S.c1[i * 3] = c1[0]; S.c1[i * 3 + 1] = c1[1]; S.c1[i * 3 + 2] = c1[2];
        }
        /* Lit smoke puff (alpha pool). grav < 0 is buoyancy. */
        const puffS = (fr, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag, grav) =>
            spawn(fr, 0, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag === undefined ? 1.4 : drag, grav || 0, 0, 1, rr(-1, 1), 0);
        const puff = (x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag, grav) => puffS(F.SMOKE, x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag, grav);
        /* Soft additive glow or flame blob. */
        const glow = (x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a, drag, fr) => {
            const k = fr === F.STAR || fr === F.BOLT || fr === F.HEX ? 1.6 : 1;
            spawn(fr === undefined ? F.GLOW : fr === F.FLAME ? FLAME_FR : fr, 1, x, y, z, vx, vy, vz, life, s0 * k, s1 * k, c0, c1, a, drag || 0, 0, 0, 0, rr(-2, 2), 0);
        };
        /* Velocity-stretched additive spark that bounces on the road. */
        const spark = (x, y, z, vx, vy, vz, life, size, c0, c1) =>
            spawn(F.STRK, 1, x, y, z, vx, vy, vz, life, size * 1.7, size * 1.1, c0, c1, 1, 0.35, 18, 1, 0, 0, K_BOUNCE);
        /* A solid bit of something (alpha pool): shard, feather, leaf, confetti, drop, star. */
        const bit = (fr, x, y, z, vx, vy, vz, life, size, c0, c1, grav, kind, drag, add, stretch) =>
            spawn(fr, add || 0, x, y, z, vx, vy, vz, life, size * 1.8, size * (add ? 0.8 : 1.8), c0, c1, 1, drag || 0.25, grav, stretch || 0, 0, rr(-9, 9), kind);

        /* ---- point lights from the render3d pool -------------------------- */
        const LT = [];
        for (let i = 0; i < 12; i++) LT.push({ on: false, x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, i: 0, cur: 0, ttl: 0, age: 0, dist: 30, once: false });
        const taken = new Uint8Array(LT.length);
        function addLight(x, y, z, c, intensity, ttl, dist, once) {
            let s = null;
            for (const l of LT) if (!l.on) { s = l; break; }
            if (!s) { s = LT[0]; for (const l of LT) if (l.cur < s.cur) s = l; if (s.cur > intensity && !once) return; }
            s.on = true; s.x = x; s.y = y; s.z = z; s.r = c[0]; s.g = c[1]; s.b = c[2]; s.i = intensity; s.cur = intensity;
            s.ttl = ttl; s.age = 0; s.dist = dist || 30; s.once = !!once;
        }
        function applyLights(dt) {
            const pool = scene.userData.lightPool;
            if (!pool || !pool.length) { for (const l of LT) l.on = false; return; }
            for (const l of LT) {
                if (!l.on || l.once) continue;
                l.age += dt;
                if (l.age >= l.ttl) { l.on = false; continue; }
                const k = 1 - l.age / l.ttl; l.cur = l.i * k * k;
            }
            taken.fill(0);
            for (let p = 0; p < pool.length; p++) {
                let best = -1, bi = 0.5;
                for (let k = 0; k < LT.length; k++) if (LT[k].on && !taken[k] && LT[k].cur > bi) { bi = LT[k].cur; best = k; }
                const light = pool[p];
                if (best < 0) { light.intensity = 0; continue; }
                taken[best] = 1;
                const l = LT[best];
                light.position.set(l.x, l.y, l.z);
                light.color.setRGB(Math.min(1, l.r), Math.min(1, l.g), Math.min(1, l.b));
                light.intensity = l.cur; light.distance = l.dist;
            }
            for (const l of LT) if (l.once) l.on = false;
        }

        /* ---- rings, ripples, lightning, shells, crystals and debris (AD.createImpacts) ---- */
        const ringGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        const IMP = AD.createImpacts(T, root, U), ring = IMP.ring;
        let rippleTotal = 0;
        const ripple = (x, h, z, r1, life, c, a, slope) => { rippleTotal++; IMP.ripple(x, h || 0, z, r1, life, c, a, slope); };
        /* A camera-facing ring from the atlas, for blasts in the air. */
        const ringBb = (x, y, z, s0, s1, life, c, a) => spawn(F.RING, 1, x, y, z, 0, 0, 0, life, s0, s1, c, c, a === undefined ? 0.9 : a, 0, 0, 0, 0, 0, 0);

        /* ---- drift aura: a ground sigil on the player's car -------- */
        const auraMatG = new T.ShaderMaterial({
            uniforms: { uColor: { value: new T.Color() }, uColor2: { value: new T.Color() }, uAlpha: { value: 0 }, uSpin: { value: 0 } },
            vertexShader: AURA_G_VS, fragmentShader: AURA_G_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
            polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5
        });
        const auraGround = new T.Mesh(ringGeo, auraMatG);
        auraGround.visible = false; auraGround.renderOrder = 4; auraGround.frustumCulled = false; auraGround.name = 'fx-aura-ground';
        root.add(auraGround);

        const WFX = AD.createWeaponFx ? AD.createWeaponFx(T, root, U, IMP) : { burst() {}, popcorn() {}, update() {}, show() {}, setTier() {}, clear() {}, dispose() {} };

        /* ---- beams ----------------------------------------------------------- */
        const beams = [];
        for (let i = 0; i < 8; i++) {
            const mat = new T.ShaderMaterial({
                uniforms: {
                    uA: { value: new T.Vector3() }, uB: { value: new T.Vector3() }, uW0: { value: 1 }, uW1: { value: 1 }, uFlat: { value: 0 }, uColor: { value: new T.Color() },
                    uAlpha: { value: 1 }, uKind: { value: 0 }, uTime: { value: 0 }, uLen: { value: 1 }
                },
                vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
            });
            const mesh = new T.Mesh(new T.PlaneGeometry(2, 2, 1, 1), mat);
            mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 7;
            root.add(mesh);
            beams.push({ mesh: mesh, mat: mat });
        }
        let beamN = 0;
        function beam(kind, ax, ay, az, bx, by, bz, w0, w1, c, a, flat) {
            if (beamN >= beams.length) return;
            const b = beams[beamN++], u = b.mat.uniforms;
            u.uA.value.set(ax, ay, az); u.uB.value.set(bx, by, bz);
            u.uW0.value = w0; u.uW1.value = w1; u.uColor.value.setRGB(c[0], c[1], c[2]); u.uAlpha.value = a; u.uKind.value = kind; u.uFlat.value = flat || 0;
            u.uLen.value = Math.hypot(bx - ax, by - ay, bz - az);
            b.mesh.visible = true;
        }

        /* ---- skid ribbon ------------------------------------------------------ */
        let skid = null;
        function buildSkid() {
            if (skid) { skid.mesh.removeFromParent(); skid.geo.dispose(); skid.mat.dispose(); }
            skid = createSkidRibbon(T, root, gl.skid, { uNoise: U.uNoise, uTime: U.uTime, uFog: U.uFog, uFogR: U.uFogR });
            for (const c of cst) { if (c) { c.wl.has = false; c.wr.has = false; } }
        }

        /* ---- state -------------------------------------------------------------- */
        let lastRace = null, time = 0, eyeX = 0, eyeY = 0, eyeZ = 0, roadWet = 0, eyeSet = false, night = false, reduced = false, moteAcc = 0;
        /* Drift aura: target set by the simulation every frame, eased in `update` so the halo never pops. */
        let auraTarget = 0, auraSeen = -1e9, auraA = 0, auraSpin = 0, auraR = 3.1, auraRT = 3.1;
        let auraX = 0, auraY = 0, auraZ = 0, auraPitch = 0, auraYaw = 0;
        const auraC = [0.4, 0.8, 1], auraCT = [0.4, 0.8, 1];
        const cst = [], timers = [], ufos = [];
        const rzOf = (race, x, z) => (race && race.track && race.track.maxZ && AD.roadHeight ? AD.roadHeight(race.track, x, z) : 0);
        const carY = v => (v ? (v.roadZ || 0) + (v.z || 0) : 0);
        const carState = i => cst[i] || (cst[i] = { wl: { has: false }, wr: { has: false } });
        const TC0 = [0, 0, 0], TC1 = [0, 0, 0];
        function use(race) {
            if (race === lastRace) return;
            lastRace = race; flames.reset(); IMP.clear(); WFX.clear(); cst.length = 0; timers.length = 0; ufos.length = 0;
            const look = AD.LOOK[race.track.biomeId] || AD.LOOK.alpine;
            const d = AD.sunDirection(look, 16); U.uSunDir.value.set(d[0], d[1], d[2]);
            night = !!look.night;
            roadWet = look.wet || 0;
            U.uSunCol.value.set(look.sun).multiplyScalar(night ? 0.7 : 1.3);
            colour.set(look.hemiSky).lerp(new T.Color(look.hemiGround), 0.4);
            U.uAmb.value.copy(colour).multiplyScalar(0.7 * look.hemi).addScalar(night ? 0.1 : 0.16);
        }
        const carOf = (race, i) => (race.cars[i] ? race.cars[i].v : null);
        const geoOf = v => GEO[v.car.id] || GEO_DEFAULT;
        /* Exhaust pipe k (0 left, 1 right) of car i: world position and unit direction the gas leaves along. The measured anchors
           come from AD.fxExhausts(slot) (set by the renderer, backed by actors.carExhausts); without them the car's size table decides. */
        const EXH = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 }, exhaust = (i, v, g, k, cy) => exhaustAnchor(EXH, i, v, g, k, cy);
        const profOf = v => SURF[v.surface] || SURF.asphalt;
        const near = (x, z, r) => !eyeSet || ((x - eyeX) * (x - eyeX) + (z - eyeZ) * (z - eyeZ) < r * r);
        function later(delay, fn) { timers.push({ t: delay, fn: fn }); }

        /* ---- exhaust flames (aura-drift-flames.js) -------------------------------- */
        const flames = !AD.createFlames ? NO_FLAMES : AD.createFlames(T, root, U, {
            spark: (x, y, z, vx, vy, vz, life, size, c0, c1) => spark(x, y, z, vx, vy, vz, life, size, c0, c1),
            light: (x, y, z, c, intensity, ttl, dist) => addLight(x, y, z, c, intensity, ttl || 1, dist, !ttl),
            exhaust: (i, v, g, k, cy) => { exhaust(i, v, g, k, cy); return EXH; },
            lamps: i => (typeof AD.fxLamps === 'function' ? AD.fxLamps(i) : null)
        });
        flames.setTier(gl.particles);
        WFX.setTier(gl.particles <= 900);
        /* What flying debris leaves behind: a lick of fire, then dark smoke. */
        IMP.onDrop((x, y, z, floor, hot) => {
            curFloor = floor;
            if (hot > 0.35) glow(x, y, z, 0, 0.5, 0, 0.14, 0.55 * hot + 0.2, 0.15, HOT, FIRE, 0.9, 0, F.FLAME);
            puff(x, y, z, rr(-0.3, 0.3), rr(0.3, 1), rr(-0.3, 0.3), rr(0.5, 0.9), 0.25, 1.1 + hot, SOOT0, SOOT1, 0.55, 1.2, -0.3);
        });

        /* ---- one-shot effects ---------------------------------------------------- */
        function explode(x, z, h, s, gnd) {
            const fl = gnd || 0;
            curFloor = fl;
            /* Flash, then the ground shock ring and its dust wave. */
            const soft = reduced ? 0.35 : 1;
            glow(x, h, z, 0, 0, 0, 0.08, 0.7 * s, 1.7 * s, WHITE, HOT, 0.3 * soft);
            glow(x, h + 0.4, z, 0, 0, 0, 0.16, 1.0 * s, 2.2 * s, FIRE, EMBER, 0.22 * soft);
            ring(x, fl, z, 0.8 * s, 9.5 * s, 0.42, HOT, 0.42 * soft);
            ring(x, fl, z, 0.4 * s, 5.5 * s, 0.3, FIRE, 0.35 * soft);
            for (let k = cnt(7 * s); k > 0; k--) { const an = rnd() * TAU, sp = rr(5, 14) * s; IMP.fling(x, h + 0.4, z, Math.cos(an) * sp, rr(6, 13), Math.sin(an) * sp, fl, rr(0.6, 1.2)); }
            ringBb(x, h + 0.8, z, 2 * s, 9 * s, 0.24, FIRE, 0.2);
            dustRing(x, z, 20 * s, 15 * s, EXP_DUST, 3.4 * s, fl);
            /* Fireball: blended eroding flame, so the rim goes dark red and sooty instead of burning out to white. */
            for (let k = cnt(22 * s); k > 0; k--) {
                const zz = rr(-0.1, 1), an = rnd() * TAU, sp = rr(2.5, 9) * s, ra = Math.sqrt(1 - zz * zz);
                spawn(F.FIRE, 0, x + rr(-1, 1), h + 0.6, z + rr(-1, 1), Math.cos(an) * ra * sp, zz * sp * 0.9 + 2, Math.sin(an) * ra * sp,
                    rr(0.8, 1.5), rr(2.0, 3.0) * s, rr(4.5, 6.5) * s, k % 3 === 0 ? FB_HOT : k % 3 === 1 ? FB_DARK : FB0, FB1, 0.85, 2.4, -1.0, 0, 0, rr(-1.2, 1.2), 0);
            }
            for (let k = cnt(8 * s); k > 0; k--) spawn(F.FIRE, 1, x + rr(-1.2, 1.2), h + rr(0.4, 1.8), z + rr(-1.2, 1.2), rr(-2, 2), rr(1.5, 4), rr(-2, 2), rr(0.25, 0.5), 2.2 * s, 4 * s, FB0, FB1, 0.55, 0.8, 0, 0, 0, rr(-2, 2), 0);
            /* Smoke column: dark billows that climb, cool to grey and spread. */
            for (let k = cnt(16 * s); k > 0; k--) {
                const an = rnd() * TAU, sp = rr(0.3, 1.8) * s, up = rr(2.5, 6) * s;
                puff(x + rr(-1, 1) * s, h + rr(0.4, 3.2), z + rr(-1, 1) * s, Math.cos(an) * sp, up, Math.sin(an) * sp, rr(2.4, 4.2), rr(1.8, 2.8) * s, rr(4.5, 7) * s, SOOT1, SOOT0, 0.95, 0.9, -0.6);
            }
            for (let k = cnt(16 * s); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 14) * s; bit(F.SHARD, x, h + 0.5, z, Math.cos(an) * sp, rr(6, 16) * s, Math.sin(an) * sp, rr(0.9, 1.6), rr(0.25, 0.55), FIRE, BLACK, 24, K_BOUNCE, 0.2, 0, 0.35); }
            for (let k = cnt(28 * s); k > 0; k--) { const an = rnd() * TAU, sp = rr(10, 28) * s; spark(x, h + 0.5, z, Math.cos(an) * sp, rr(3, 14) * s, Math.sin(an) * sp, rr(0.5, 1.1), rr(0.3, 0.5), HOT, EMBER); }
            for (let k = cnt(9); k > 0; k--) glow(x + rr(-2, 2) * s, h + 1, z + rr(-2, 2) * s, rr(-2, 2), rr(1, 4), rr(-2, 2), rr(1.4, 2.6), 0.22, 0.05, FIRE, EMBER, 0.9, 0.5, F.DOT);
            addLight(x, h + 1.8, z, FIRE, 95 * s * s * soft, 0.4, 18 + 7 * s);
        }
        const EXP_DUST = { c0: col('#8a7860'), c1: col('#4a4238'), a: 0.34, fr: F.DUST };
        function wallSparks(race, x, z, speed, heavy, car) {
            const sm = AD.sampleTrack(race.track, x, z), side = sm.offset >= 0 ? 1 : -1, rz = sm.z || 0;
            curFloor = rz;
            const inx = -side * sm.nx, inz = -side * sm.ny, v = carOf(race, car);
            const dir = v && (Math.cos(v.psi) * sm.tx + Math.sin(v.psi) * sm.ty) < 0 ? -1 : 1;
            const px = x - inx * 0.8, pz = z - inz * 0.8;
            for (let k = cnt(heavy ? 38 : 16); k > 0; k--) {
                const sp = speed * rr(0.25, 0.8) * dir, side2 = rr(3, 11);
                spark(px, rz + rr(0.15, 0.8), pz, sm.tx * sp + inx * side2, rr(1.5, 8), sm.ty * sp + inz * side2, rr(0.35, 0.9), rr(0.28, 0.5), HOT, FIRE);
            }
            glow(px, rz + 0.5, pz, 0, 0, 0, 0.12, 1.5, 3, HOT, FIRE, 0.9);
            for (let k = cnt(heavy ? 5 : 2); k > 0; k--) puff(px, rz + 0.5, pz, inx * rr(1, 3), rr(0.5, 1.5), inz * rr(1, 3), 1.0, 0.7, 2.4, SMOKE1, SMOKE1, 0.35);
            if (car === 0) addLight(px, rz + 1, pz, FIRE, heavy ? 60 : 25, 0.2, 14);
        }
        /* The pop of an earned boost; the jet itself (flames) carries the colour of the tier. */
        function turboBurst(v, level, power) {
            const g = geoOf(v), cp = Math.cos(v.psi), sp = Math.sin(v.psi), rx = -sp, rz = cp, cy = carY(v);
            curFloor = v.roadZ || 0;
            const c = TURBO[clamp(level - 1, 0, 2)], cs = TURBO_SOFT[clamp(level - 1, 0, 2)];
            for (const side of [-1, 1]) {
                const ex = v.x - cp * g[1] + rx * g[2] * 0.5 * side, ez = v.y - sp * g[1] + rz * g[2] * 0.5 * side, h = cy + 0.5;
                for (let k = cnt(9 * power); k > 0; k--) spark(ex, h, ez, -cp * rr(8, 24) + rx * rr(-5, 5) + cp * v.vx * 0.7, rr(0, 4.5), -sp * rr(8, 24) + rz * rr(-5, 5) + sp * v.vx * 0.7, rr(0.3, 0.65), 0.3, c, cs);
            }
            ring(v.x - cp * (g[1] + 1), v.roadZ || 0, v.y - sp * (g[1] + 1), 0.6, 3.4 * power, 0.28, c, reduced ? 0.2 : 0.55);
            addLight(v.x - cp * (g[1] + 2.8), cy + 0.6, v.y - sp * (g[1] + 2.8), c, 22 * power, 0.3, 14);
        }
        function dustRing(x, z, n, speed, prof, size, y0) {
            const base = y0 || 0;
            curFloor = base;
            for (let k = cnt(n); k > 0; k--) { const an = (k / n) * TAU + rr(-0.2, 0.2), sp = speed * rr(0.6, 1.2); puffS(prof.fr || F.DUST, x + Math.cos(an) * 0.8, base + 0.5, z + Math.sin(an) * 0.8, Math.cos(an) * sp, rr(0.4, 1.4), Math.sin(an) * sp, rr(0.9, 1.6), size * 0.45, size, prof.c0, prof.c1, prof.a * 0.9, 2.2, -0.3); }
        }
        function landing(evt, race) {
            const v = carOf(race, evt.car), prof = v ? profOf(v) : SURF.asphalt, q2 = evt.quality;
            const big = q2 === 'crash' ? 1.5 : q2 === 'perfect' ? 0.9 : q2 === 'good' ? 1 : 0.8;
            const y0 = v ? (v.roadZ || 0) : rzOf(race, evt.x, evt.y);
            curFloor = y0;
            dustRing(evt.x, evt.y, 14 * big, 7 * big, prof, 2.8 * big, y0);
            ring(evt.x, y0, evt.y, 0.6, 6.5 * big, 0.45, q2 === 'perfect' ? GOLD : WHITE, 0.55);
            if (q2 === 'crash') {
                for (let k = cnt(26); k > 0; k--) { const an = rnd() * TAU, sp = rr(6, 18); spark(evt.x, y0 + 0.4, evt.y, Math.cos(an) * sp, rr(3, 9), Math.sin(an) * sp, rr(0.4, 0.9), 0.4, HOT, FIRE); }
                for (let k = cnt(5); k > 0; k--) puff(evt.x + rr(-1, 1), y0 + 0.8, evt.y + rr(-1, 1), rr(-2, 2), rr(1, 3), rr(-2, 2), 2, 1.5, 5, SOOT0, SOOT1, 0.6, 0.8, -0.4);
            } else if (q2 === 'perfect') {
                for (let k = cnt(12); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 8); bit(F.STAR, evt.x, y0 + 0.8, evt.y, Math.cos(an) * sp, rr(3, 9), Math.sin(an) * sp, rr(0.7, 1.2), rr(0.4, 0.8), GOLD, GOLD, 8, 0, 1.2, 1); }
                ringBb(evt.x, y0 + 1, evt.y, 1, 9, 0.5, GOLD, 0.8);
            }
        }
        function confetti(x, z, race, big) {
            const sm = AD.sampleTrack(race.track, x, z), hw = sm.halfWidth + 2.5, y0 = sm.z || 0;
            curFloor = y0;
            const shot = (px, pz, vx, vz, n) => {
                for (let k = cnt(n); k > 0; k--) {
                    const c = PARTY[(Math.random() * PARTY.length) | 0], sp = rr(0.4, 1);
                    bit(F.CONFETTI, px, y0 + rr(0.5, 2), pz, (vx + rr(-5, 5)) * sp, rr(12, 26) * sp, (vz + rr(-5, 5)) * sp, rr(2.4, 4), rr(0.28, 0.46), c, c, 8, K_FLUTTER, 1.5);
                }
            };
            for (const side of [-1, 1]) shot(sm.x + sm.nx * hw * side, sm.y + sm.ny * hw * side, -sm.nx * side * 5 + sm.tx * 2, -sm.ny * side * 5 + sm.ty * 2, big ? 55 : 12);
            for (let k = cnt(big ? 60 : 12); k > 0; k--) {
                const c = PARTY[(Math.random() * PARTY.length) | 0];
                bit(F.CONFETTI, x + rr(-9, 9), y0 + rr(10, 16), z + rr(-9, 9), rr(-3, 3), rr(-2, 1), rr(-3, 3), rr(2.6, 4.2), rr(0.28, 0.46), c, c, 3, K_FLUTTER, 1.6);
            }
            if (big) for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 11); bit(F.STAR, x, y0 + 1.5, z, Math.cos(an) * sp, rr(5, 12), Math.sin(an) * sp, rr(0.8, 1.4), rr(0.5, 0.9), GOLD, GOLD, 8, 0, 1.2, 1); }
        }
        function creatureBurst(x, z, kind, ducks, y0) {
            const base = y0 || 0, set = ducks ? ['#ffe14a', '#fff2a8'] : (FEATHER_SETS[kind] || FEATHER_SETS.cow);
            const a = col(set[0]), b = col(set[1]);
            curFloor = base;
            for (let k = cnt(ducks ? 14 : 22); k > 0; k--) {
                const an = rnd() * TAU, sp = rr(2, 9);
                if (kind === 'sheep' && !ducks && k % 2) puff(x, base + 1.3, z, Math.cos(an) * sp * 0.5, rr(2, 5), Math.sin(an) * sp * 0.5, rr(1, 1.7), 0.5, 1.5, a, b, 0.8, 1.6, 1);
                else bit(F.FEATHER, x, base + rr(0.8, 1.8), z, Math.cos(an) * sp, rr(3, 9), Math.sin(an) * sp, rr(1.4, 2.4), rr(0.28, 0.5), k % 2 ? a : b, b, 4.5, K_FLUTTER, 1.1);
            }
            for (let k = cnt(7); k > 0; k--) { const an = rnd() * TAU, sp = rr(2, 6); bit(F.STAR, x, base + 1.8, z, Math.cos(an) * sp, rr(4, 9), Math.sin(an) * sp, rr(0.7, 1.2), rr(0.45, 0.8), GOLD, GOLD, 6, 0, 1.1, 1); }
            dustRing(x, z, 6, 4, SURF.sand, 1.8, base);
        }
        const SMASH = {
            cone: [col('#ff7a1a'), col('#ffffff'), F.SHARD], hay: [STRAW0, STRAW1, F.LEAF], barrel: [col('#d83a3a'), col('#8f9aa8'), F.SHARD], tyres: [col('#1a1a1c'), col('#3a3a3e'), F.SHARD]
        };
        function smash(evt, race) {
            const s = SMASH[evt.kind] || SMASH.cone, v = carOf(race, evt.car), prof = v ? profOf(v) : SURF.asphalt, y0 = rzOf(race, evt.x, evt.y);
            curFloor = y0;
            for (let k = cnt(evt.kind === 'hay' ? 18 : 12); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 10); bit(s[2], evt.x, y0 + rr(0.3, 1), evt.y, Math.cos(an) * sp, rr(4, 10), Math.sin(an) * sp, rr(1.0, 1.8), rr(0.28, 0.55), k % 2 ? s[0] : s[1], s[1], 18, K_BOUNCE, 0.2); }
            for (let k = cnt(3); k > 0; k--) { const an = rnd() * TAU; bit(F.STAR, evt.x, y0 + 1.2, evt.y, Math.cos(an) * 3, rr(4, 8), Math.sin(an) * 3, 0.8, 0.6, GOLD, GOLD, 8, 0, 1.2, 1); }
            dustRing(evt.x, evt.y, 5, 3, evt.kind === 'tyres' ? { c0: SOOT0, c1: SOOT1, a: 0.6 } : evt.kind === 'hay' ? { c0: STRAW0, c1: STRAW1, a: 0.5 } : prof, 1.8, y0);
        }
        function crateBurst(evt, y0) {
            const fl = y0 || 0;
            curFloor = fl;
            glow(evt.x, fl + 1, evt.y, 0, 0, 0, 0.2, 2, 5, HOT, GOLD, 0.9);
            ring(evt.x, fl, evt.y, 0.5, 4.5, 0.4, GOLD, 0.6);
            for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 8); bit(F.SHARD, evt.x, fl + 1, evt.y, Math.cos(an) * sp, rr(4, 9), Math.sin(an) * sp, rr(0.8, 1.4), rr(0.25, 0.45), WOOD, WOOD, 20, K_BOUNCE, 0.2); }
            for (let k = cnt(9); k > 0; k--) { const an = rnd() * TAU, sp = rr(2, 7); bit(F.STAR, evt.x, fl + 1, evt.y, Math.cos(an) * sp, rr(3, 8), Math.sin(an) * sp, rr(0.6, 1.1), rr(0.4, 0.7), GOLD, GOLD, 6, 0, 1.2, 1); }
        }
        function emp(evt, race) {
            const r = evt.r || 20, y0 = rzOf(race, evt.x, evt.y);
            curFloor = y0;
            ring(evt.x, y0, evt.y, 1, r, 0.6, ELEC, reduced ? 0.25 : 0.5);
            IMP.shell(evt.x, y0 + 0.4, evt.y, 2, r * 0.9, 0.5, 0.55, ZAP, 0, 1, 0, null, reduced ? 0.2 : 0.42);
            IMP.shell(evt.x, y0 + 0.6, evt.y, 2.2, 5, 0.75, 0.7, ZAP, 0, 1, 0, carOf(race, evt.car), reduced ? 0.25 : 0.75);
            for (let k = 0; k < 9; k++) { const an = (k + rr(-0.3, 0.3)) / 9 * TAU, d = r * rr(0.55, 0.95); IMP.bolt(evt.x + Math.cos(an) * 2.6, y0 + 0.9, evt.y + Math.sin(an) * 2.6, evt.x + Math.cos(an) * d, y0 + 0.15, evt.y + Math.sin(an) * d, ZAP, 0.34, rr(0.28, 0.55), 2); }
            for (let k = cnt(26); k > 0; k--) { const an = rnd() * TAU, d = r * rr(0.3, 1); spark(evt.x + Math.cos(an) * d, y0 + 0.2, evt.y + Math.sin(an) * d, rr(-4, 4), rr(3, 9), rr(-4, 4), rr(0.25, 0.6), 0.25, ELEC, ELEC); }
            addLight(evt.x, y0 + 2, evt.y, ELEC, reduced ? 30 : 80, 0.4, 26);
        }
        function railFire(evt, race) {
            const y1 = rzOf(race, evt.x, evt.y), y2 = rzOf(race, evt.x2, evt.y2);
            const dx = evt.x2 - evt.x, dz = evt.y2 - evt.y, len = Math.hypot(dx, dz) || 1, steps = Math.min(40, Math.ceil(len / 6));
            curFloor = y2;
            IMP.bolt(evt.x, y1 + 0.9, evt.y, evt.x2, y2 + 0.9, evt.y2, ZAP, 0.6, 0.35, 5);
            IMP.bolt(evt.x, y1 + 0.9, evt.y, evt.x2, y2 + 0.9, evt.y2, PINK, 0.4, 0.28, 0);
            for (let k = 0; k < 4; k++) { const an = rnd() * TAU; IMP.bolt(evt.x2, y2 + 0.9, evt.y2, evt.x2 + Math.cos(an) * 3.5, y2 + 0.15, evt.y2 + Math.sin(an) * 3.5, ZAP, 0.3, 0.3, 1); }
            for (let k = 0; k < steps; k++) {
                const t = k / steps;
                glow(evt.x + dx * t, y1 + (y2 - y1) * t + 0.9, evt.y + dz * t, rr(-1, 1), rr(0, 1.5), rr(-1, 1), rr(0.3, 0.6), rr(0.8, 1.6), 0.2, ELEC, PINK, 0.8, 0.5);
            }
            glow(evt.x, y1 + 0.9, evt.y, 0, 0, 0, 0.14, 1.2, 3.2, WHITE, ELEC, 0.65);
            glow(evt.x2, y2 + 0.9, evt.y2, 0, 0, 0, 0.16, 1.6, 4.5, ELEC, PINK, 0.65);
            for (let k = cnt(16); k > 0; k--) { const an = rnd() * TAU, sp = rr(6, 20); spark(evt.x2, y2 + 0.9, evt.y2, Math.cos(an) * sp, rr(2, 10), Math.sin(an) * sp, rr(0.3, 0.7), 0.35, WHITE, PINK); }
            ring(evt.x2, y2, evt.y2, 0.5, 6, 0.35, PINK, 0.8);
            addLight(evt.x, y1 + 1.5, evt.y, ELEC, 120, 0.3, 24);
            addLight(evt.x2, y2 + 1.5, evt.y2, PINK, 150, 0.3, 24);
        }
        function hitFx(evt, race) {
            const v = carOf(race, evt.car), fl = v ? (v.roadZ || 0) : rzOf(race, evt.x, evt.y), h = (v ? carY(v) : fl) + 0.7, w = evt.weapon;
            curFloor = fl;
            if (w === 'mg') {
                for (let k = cnt(7); k > 0; k--) { const an = rnd() * TAU, sp = rr(5, 14); spark(evt.x, h, evt.y, Math.cos(an) * sp, rr(2, 8), Math.sin(an) * sp, rr(0.25, 0.5), 0.3, HOT, FIRE); }
                glow(evt.x, h, evt.y, 0, 0, 0, 0.08, 1, 2.2, HOT, FIRE, 0.9);
            } else if (w === 'popcorn' || w === 'bubblegum') {
                if (w === 'popcorn') {
                    WFX.popcorn(evt.x, h + 0.3, evt.y, fl, cnt(30));
                    glow(evt.x, h, evt.y, 0, 0, 0, 0.12, 0.8, 2.6, HOT, GOLD, 0.6);
                    addLight(evt.x, h + 0.5, evt.y, HOT, reduced ? 12 : 30, 0.2, 10);
                } else { sparkle(evt.x, evt.y, PINK, 12, fl); ringBb(evt.x, h, evt.y, 0.6, 4.5, 0.25, PINK, 0.7); }
            } else if (w === 'ducks') {
                creatureBurst(evt.x, evt.y, 'duck', true, fl);
            } else if (w === 'glove') {
                for (let k = cnt(8); k > 0; k--) { const an = rnd() * TAU; bit(F.STAR, evt.x, h, evt.y, Math.cos(an) * 5, rr(3, 8), Math.sin(an) * 5, 0.8, 0.7, GOLD, GOLD, 8, 0, 1.2, 1); }
                ringBb(evt.x, h, evt.y, 0.8, 5, 0.3, WHITE, 0.8);
            } else if (w === 'harpoon') {
                for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(5, 12); spark(evt.x, h, evt.y, Math.cos(an) * sp, rr(2, 7), Math.sin(an) * sp, rr(0.3, 0.6), 0.32, WHITE, FIRE); }
            } else {
                explode(evt.x, evt.y, h, evt.heavy ? 1.15 : 0.8, fl);
            }
        }
        function eliminated(evt, y0) {
            const fl = y0 || 0;
            curFloor = fl;
            glow(evt.x, fl + 1.5, evt.y, 0, 0, 0, 0.3, 2, 9, WHITE, GOLD, 0.9);
            ringBb(evt.x, fl + 1.5, evt.y, 1, 10, 0.5, GOLD, 0.8);
            for (let k = cnt(22); k > 0; k--) { const an = rnd() * TAU, sp = rr(5, 16), c = PARTY[(Math.random() * PARTY.length) | 0]; bit(k % 3 ? F.STAR : F.CONFETTI, evt.x, fl + 1.5, evt.y, Math.cos(an) * sp, rr(4, 14), Math.sin(an) * sp, rr(1.2, 2.2), rr(0.5, 0.9), c, c, 9, K_FLUTTER, 1.0, k % 3 ? 1 : 0); }
            for (let k = cnt(8); k > 0; k--) { const an = rnd() * TAU, sp = rr(2, 6); puff(evt.x, fl + 1.5, evt.y, Math.cos(an) * sp, rr(1, 4), Math.sin(an) * sp, rr(1, 1.8), 1.5, 4.5, WHITE, SMOKE1, 0.85, 1.6, -0.3); }
        }
        function frostBurst(evt, y0) {
            const r = evt.r || 8, fl = y0 || 0;
            curFloor = fl;
            ring(evt.x, fl, evt.y, 1, r * 1.3, 0.5, ICE0, 0.8);
            glow(evt.x, fl + 0.8, evt.y, 0, 0, 0, 0.25, 2, r * 1.2, WHITE, ICE1, 0.8);
            WFX.burst(evt.x, fl, evt.y, r * 0.8, cnt(30), 1.9);
            for (let k = cnt(12); k > 0; k--) { const an = rnd() * TAU, sp = rr(1, 5); puffS(F.MIST, evt.x + Math.cos(an) * 2, fl + 0.4, evt.y + Math.sin(an) * 2, Math.cos(an) * sp, rr(0.3, 1), Math.sin(an) * sp, rr(1.4, 2.4), 1.4, 4, ICE0, ICE1, 0.3, 1.4, -0.1); }
            for (let k = cnt(10); k > 0; k--) glow(evt.x + rr(-r, r) * 0.6, fl + rr(0.5, 2.5), evt.y + rr(-r, r) * 0.6, 0, rr(0.5, 1.5), 0, rr(0.8, 1.4), 0.7, 0.1, WHITE, ICE0, 0.95, 0, F.STAR);
            addLight(evt.x, fl + 1.5, evt.y, ICE0, 90, 0.4, 20);
        }
        function sparkle(x, z, c, n, y0) {
            const fl = y0 || 0;
            curFloor = fl;
            for (let k = cnt(n); k > 0; k--) { const an = rnd() * TAU, d = rr(0.4, 1.8); glow(x + Math.cos(an) * d, fl + rr(0, 1), z + Math.sin(an) * d, 0, rr(2, 6), 0, rr(0.6, 1.1), rr(0.35, 0.7), 0.1, c, c, 0.95, 0.3, k % 2 ? F.STAR : F.GLOW); }
        }
        function blackHole(evt, close, y0) {
            const r = evt.r || 26, fl = y0 || 0;
            curFloor = fl;
            if (close) {
                glow(evt.x, fl + 2, evt.y, 0, 0, 0, 0.3, 3, 16, WHITE, PURPLE, 1);
                ring(evt.x, fl, evt.y, r, 1, 0.5, PURPLE, 0.8);
                for (let k = cnt(30); k > 0; k--) { const an = rnd() * TAU, d = rr(0.4, 1) * r; glow(evt.x + Math.cos(an) * d, fl + rr(0.3, 3), evt.y + Math.sin(an) * d, -Math.cos(an) * d * 2.2, 0, -Math.sin(an) * d * 2.2, 0.45, 0.9, 0.1, PURPLE, PINK, 0.9, 0); }
                addLight(evt.x, fl + 3, evt.y, PURPLE, 220, 0.4, 28);
            } else {
                glow(evt.x, fl + 2, evt.y, 0, 0, 0, 0.4, 2, 16, WHITE, PURPLE, 0.9);
                ring(evt.x, fl, evt.y, 1, r, 0.7, PURPLE, 0.8);
                ringBb(evt.x, fl + 2.5, evt.y, 2, r * 1.2, 0.6, PURPLE, 0.6);
            }
        }

        /* ---- drift aura ------------------------------------------------------------- */
        /* The aura reads only presentation state (drift level, overdrive, slip) and never writes to
           the vehicle. It is the payoff for a long drift: a road sigil that climbs in colour with
           the charge level. */
        function auraEmit(race) {
            const car = race.cars && race.cars[0], v = car && car.v;
            if (!v || v.out) { auraTarget = 0; return; }
            const speed = Math.abs(v.vx), sliding = !v.airborne && speed > 8 && v.slip > 2.0;
            let lvl = sliding ? Math.max(1, clamp(v.driftLevel, 1, 3)) : 0;
            if (!v.airborne && v.overdrive > 0) lvl = 4;
            /* A drift that is still charging gets a dim teal hint, so the halo answers the input early. */
            const charging = lvl === 0 && !v.airborne && speed > 8 && v.driftCharge > 0.12;
            if (lvl <= 0 && !charging) { auraTarget = 0; return; }
            auraTarget = (reduced ? 0.3 : 0.6) * (lvl > 0 ? 1 : 0.4);
            auraSeen = time;
            auraX = v.x; auraY = v.roadZ || 0; auraZ = v.y; auraPitch = v.pitch || 0; auraYaw = -v.psi;
            const c = lvl === 4 ? OVER_CORE : lvl > 0 ? TURBO[clamp(lvl - 1, 0, 2)] : TEAL;
            auraCT[0] = c[0]; auraCT[1] = c[1]; auraCT[2] = c[2];
            auraRT = (lvl === 4 ? 2.4 : lvl > 0 ? 2.5 + 0.3 * (lvl - 1) : 2.2) + 0.7 * Math.min(1, Math.abs(v.r) * 0.45);
            if (reduced || lvl === 4) return;
            curFloor = v.roadZ || 0;
            if (rnd() < 12 * dens * (0.4 + 0.6 * auraA)) {
                const an = rnd() * TAU, d = auraRT * rr(0.5, 0.95);
                glow(v.x + Math.cos(an) * d, curFloor + rr(0.15, 0.9), v.y + Math.sin(an) * d, 0, rr(1.2, 3.4), 0,
                    rr(0.3, 0.6), rr(0.2, 0.4), 0.08, c, c, 0.6, 0.4, rnd() < 0.25 ? F.STAR : F.DOT);
            }
        }
        function stepAura(dt) {
            const target = time - auraSeen < 0.25 ? auraTarget : 0;
            auraA += (target - auraA) * (1 - Math.exp(-(target > auraA ? 10 : 5) * dt));
            if (auraA < 0.004) {
                if (auraGround.visible) { auraGround.visible = false; }
                return;
            }
            const k = 1 - Math.exp(-6 * dt);
            auraR += (auraRT - auraR) * k;
            for (let i = 0; i < 3; i++) auraC[i] += (auraCT[i] - auraC[i]) * k;
            if (!reduced) auraSpin += dt * (1.3 + 2.6 * auraA);
            auraGround.visible = true;
            auraGround.position.set(auraX, auraY + 0.075, auraZ);
            auraGround.rotation.order = 'YZX';
            auraGround.rotation.set(0, auraYaw, auraPitch);
            auraGround.scale.set(auraR, 1, auraR);
            const g = auraMatG.uniforms;
            g.uAlpha.value = auraA * 1.05;
            g.uSpin.value = auraSpin;
            g.uColor.value.setRGB(auraC[0], auraC[1], auraC[2]);
            g.uColor2.value.setRGB(auraC[0] * 0.45 + 0.35, auraC[1] * 0.45 + 0.4, auraC[2] * 0.45 + 0.45);
        }

        /* ---- weather animations ------------------------------------------------------- */
        /* A gust crosses the view as one broad wave of the biome's own motes, lifting a few leaves. */
        function gustSweep(race) {
            const p = race.cars && race.cars[0] ? race.cars[0].v : null, cy0 = p ? (p.roadZ || 0) : 0;
            if (reduced || !eyeSet) { if (p) sparkle(p.x, p.y, ICE1, 6, cy0); return; }
            curFloor = cy0;
            const m = MOTES[race.track.biomeId] || MOTES.alpine;
            const an = rnd() * TAU, dx = Math.cos(an), dz = Math.sin(an);
            const c0 = col(m[1], m[8] ? 1.5 : 1), c1 = col(m[2], m[8] ? 0.8 : 1);
            for (let k = cnt(54); k > 0; k--) {
                const ahead = rr(-70, 16), side = rr(-46, 46);
                spawn(m[0], m[8], eyeX + dx * ahead - dz * side, cy0 + rr(0.4, 7), eyeZ + dz * ahead + dx * side,
                    dx * rr(13, 24), rr(-0.6, 1.8), dz * rr(13, 24), rr(0.7, 1.5), m[6] * rr(0.7, 1.5), m[6] * 1.1,
                    c0, c1, m[8] ? 0.7 : 0.45, 0.3, 0, 0, 0, rr(-1, 1), 0);
            }
            const leafy = race.track.biomeId === 'forest' || race.track.biomeId === 'alpine';
            const leaf = col(leafy ? '#d8c46a' : m[1], 1.1);
            for (let k = cnt(leafy ? 16 : 8); k > 0; k--) {
                const ahead = rr(-40, 6), side = rr(-24, 24);
                bit(leafy ? F.LEAF : F.DOT, eyeX + dx * ahead - dz * side, cy0 + rr(0.3, 3), eyeZ + dz * ahead + dx * side,
                    dx * rr(10, 20), rr(0.5, 3), dz * rr(10, 20), rr(1.1, 2.0), rr(0.22, 0.4), leaf, leaf, 2.4, K_FLUTTER, 0.5, leafy ? 0 : 1, 0);
            }
            if (p) ring(p.x, cy0, p.y, 4, 26, 0.5, ICE1, 0.16);
        }

        /* ---- event dispatch --------------------------------------------------------- */
        function event(evt, race) {
            if (!race || !S) return;
            use(race);
            const v = evt.car !== undefined ? carOf(race, evt.car) : null;
            const ex = evt.x !== undefined ? evt.x : (v ? v.x : 0), ey = evt.y !== undefined ? evt.y : (v ? v.y : 0);
            const eFloor = v && evt.x === undefined ? (v.roadZ || 0) : rzOf(race, ex, ey);
            curFloor = eFloor;
            switch (evt.type) {
                case 'weapon': if (evt.id === 'popcorn' && v) {
                        const x = v.x + Math.cos(v.psi) * 2.5, z = v.y + Math.sin(v.psi) * 2.5;
                        WFX.popcorn(x + Math.cos(v.psi), carY(v) + 1, z + Math.sin(v.psi), v.roadZ || 0, cnt(reduced ? 6 : 18));
                        glow(x, carY(v) + 0.9, z, 0, 0, 0, 0.1, 0.6, 1.8, HOT, GOLD, 0.55);
                    }
                    break;
                case 'perfect_start': if (v) { flames.level(evt.car, 1); turboBurst(v, 1, 1.4); smokeBurst(v, 18); } break;
                case 'wheelspin': if (v && near(v.x, v.y, 220)) smokeBurst(v, evt.car === 0 ? 16 : 7); break;
                case 'drift_start': if (v) smokeBurst(v, 5); break;
                case 'drift_level': if (v) driftFlare(v, evt.level); break;
                case 'turbo_burst': if (v) { flames.level(evt.car, evt.level || 1); turboBurst(v, evt.level || 1, 0.8 + 0.3 * (evt.level || 1)); } break;
                case 'wall_hit': wallSparks(race, evt.x, evt.y, evt.speed || 20, evt.heavy, evt.car); break;
                case 'car_hit':
                    for (let k = cnt(evt.heavy ? 22 : 10); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 14); spark(evt.x, eFloor + rr(0.3, 0.9), evt.y, Math.cos(an) * sp, rr(1, 6), Math.sin(an) * sp, rr(0.3, 0.7), 0.3, HOT, FIRE); }
                    glow(evt.x, eFloor + 0.7, evt.y, 0, 0, 0, 0.1, 1.2, 3, HOT, FIRE, 0.8);
                    break;
                case 'slingshot': if (v) windStreaks(v, 18); break;
                case 'takeoff': if (v) { dustRing(evt.x, evt.y, 8, 4, profOf(v), 2.4, eFloor); windStreaks(v, 8); } break;
                case 'landing': landing(evt, race); break;
                case 'boost_pad':
                    flames.level(evt.car, evt.superTurbo ? 2 : 1);
                    if (evt.superTurbo && v) {
                        if (!reduced) turboBurst(v, 2, 1.5);
                        ring(evt.x, eFloor, evt.y, 1, 9, 0.45, GOLD, 0.85);
                        break;
                    }
                    glow(evt.x, eFloor + 0.6, evt.y, 0, 0, 0, 0.25, 2, 7, WHITE, TURBO[0], 0.9);
                    ring(evt.x, eFloor, evt.y, 0.5, 4.5, 0.4, TURBO[0], 0.7);
                    if (v) windStreaks(v, 14);
                    addLight(evt.x, eFloor + 1.2, evt.y, TURBO[0], 70, 0.35, 18);
                    break;
                case 'pickup': crateBurst(evt, eFloor); break;
                case 'gift': if (!reduced) confetti(evt.x, evt.y, race, false); sparkle(evt.x, evt.y, GOLD, reduced ? 5 : 14, eFloor); break;
                case 'smash': smash(evt, race); break;
                case 'animal_hit': creatureBurst(evt.x, evt.y, evt.kind, false, eFloor); break;
                case 'spider_hit': creatureBurst(evt.x, evt.y, 'spider', false, eFloor); break;
                case 'spider_leg':
                    for (let k = cnt(7); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 9); spark(evt.x, eFloor + rr(0.2, 0.8), evt.y, Math.cos(an) * sp, rr(1, 5), Math.sin(an) * sp, rr(0.25, 0.45), 0.25, HOT, FIRE); }
                    puff(evt.x, eFloor + 0.4, evt.y, rr(-2, 2), rr(0.5, 2), rr(-2, 2), 0.45, 0.9, 2.2, WHITE, SMOKE1, 0.55, 1.8, -0.1);
                    break;
                case 'spider_web':
                    for (let k = cnt(12); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 9); puff(evt.x, eFloor + rr(0.4, 1.3), evt.y, Math.cos(an) * sp, rr(1, 4), Math.sin(an) * sp, rr(0.45, 0.85), 0.7, 2.0, WHITE, SMOKE0, 0.75, 1.6, 0.3); }
                    ringBb(evt.x, eFloor + 0.9, evt.y, 0.8, 4.5, 0.3, WEB_SILK, 0.75);
                    break;
                case 'spider_web_snap':
                    for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 12); bit(F.CONFETTI, evt.x, eFloor + rr(0.8, 2.2), evt.y, Math.cos(an) * sp, rr(1, 5), Math.sin(an) * sp, rr(0.5, 0.9), rr(0.25, 0.55), WHITE, SMOKE0, 5, K_FLUTTER, 0.9, 0); }
                    break;
                case 'zombie_hit': creatureBurst(evt.x, evt.y, 'zombie', false, eFloor); break;
                case 'duck_hit': creatureBurst(evt.x, evt.y, 'duck', true, eFloor); break;
                case 'finish': if (v) { const big = evt.car === 0; confetti(v.x, v.y, race, big); if (big) { later(0.5, () => confetti(v.x + Math.cos(v.psi) * 20, v.y + Math.sin(v.psi) * 20, race, true)); later(1.1, () => confetti(v.x + Math.cos(v.psi) * 40, v.y + Math.sin(v.psi) * 40, race, true)); } } break;
                case 'respawn': ring(evt.x, eFloor, evt.y, 0.5, 4, 0.6, TEAL, 0.7); sparkle(evt.x, evt.y, TEAL, 22, eFloor); break;
                case 'ufo_abduct': ufos.push({ x: evt.x, z: evt.y, y: eFloor, t0: time, dur: 5.5 }); break;
                case 'hit': hitFx(evt, race); break;
                case 'shield':
                    ring(evt.x, eFloor, evt.y, 0.5, 4.5, 0.5, TEAL, 0.7); sparkle(evt.x, evt.y, TEAL, 12, eFloor);
                    if (v) IMP.shell(v.x, eFloor + 0.75, v.y, 1.6, 3.1, 0.72, 0.6, TEAL, 0, 1, 0, v);
                    break;
                case 'shield_block':
                    if (v) {
                        /* The ripple starts where the blow came from; without a direction, at the tail. */
                        let hx = evt.x - v.x, hz = evt.y - v.y;
                        if (hx * hx + hz * hz < 0.04) { hx = -Math.cos(v.psi); hz = -Math.sin(v.psi); }
                        IMP.shell(v.x, carY(v) + 0.75, v.y, 3, evt.broken ? 4.6 : 3.25, 0.72, 0.6, TEAL, hx, 0.35 * Math.hypot(hx, hz), hz, v);
                    }
                    ringBb(evt.x, eFloor + 1, evt.y, 1, evt.broken ? 7 : 3.5, 0.3, TEAL, 0.6);
                    for (let k = cnt(evt.broken ? 18 : 8); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 11); if (evt.broken) bit(F.HEX, evt.x, eFloor + 1, evt.y, Math.cos(an) * sp, rr(2, 7), Math.sin(an) * sp, 0.7, 0.7, TEAL, TEAL, 8, 0, 1.2, 1); else spark(evt.x, eFloor + 1, evt.y, Math.cos(an) * sp, rr(1, 5), Math.sin(an) * sp, 0.35, 0.3, TEAL, TEAL); }
                    break;
                case 'emp_charge': ringBb(evt.x, eFloor + 1, evt.y, 9, 1, 0.28, ELEC, 0.8); break;
                case 'emp_pulse': emp(evt, race); break;
                case 'emp_hit':
                    for (let k = cnt(9); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 9); spark(evt.x, eFloor + 0.9, evt.y, Math.cos(an) * sp, rr(2, 6), Math.sin(an) * sp, rr(0.2, 0.45), 0.3, ELEC, ELEC); }
                    for (let k = 0; k < 5; k++) { const an = rnd() * TAU; IMP.bolt(evt.x + Math.cos(an) * 0.4, eFloor + 2, evt.y + Math.sin(an) * 0.4, evt.x + Math.cos(an) * 2.2, eFloor + 0.2, evt.y + Math.sin(an) * 2.2, ZAP, 0.28, rr(0.2, 0.45), 1); }
                    break;
                case 'rail_charge': glow(evt.x, eFloor + 0.9, evt.y, 0, 0, 0, 0.35, 0.5, 2.4, ELEC, WHITE, 0.9); break;
                case 'rail_fire': railFire(evt, race); break;
                case 'flame_hit': if (carOf(race, evt.car)) embers(carOf(race, evt.car), 10); break;
                case 'toast': if (v) for (let k = cnt(10); k > 0; k--) puff(v.x + rr(-1, 1), carY(v) + 1, v.y + rr(-1, 1), rr(-1.5, 1.5), rr(2, 4), rr(-1.5, 1.5), rr(1.4, 2.4), 1.2, 4, SOOT0, SOOT1, 0.8, 0.8, -0.5); break;
                case 'frost_throw': glow(evt.x, eFloor + 1.2, evt.y, 0, 0, 0, 0.2, 0.8, 2.2, ICE0, ICE1, 0.8); break;
                case 'frost_burst': frostBurst(evt, eFloor); break;
                case 'stink_burst': for (let k = cnt(20); k > 0; k--) { const an = rnd() * TAU, d = (evt.r || 9) * Math.sqrt(rnd()); puff(evt.x + Math.cos(an) * d, eFloor + rr(0.3, 1.8), evt.y + Math.sin(an) * d, rr(-1.5, 1.5), rr(0.4, 1.6), rr(-1.5, 1.5), 1.5, 2.6, 5, STINK0, STINK1, 0.7, 0.9, -0.3); } ring(evt.x, eFloor, evt.y, 1, evt.r || 9, 0.5, STINK0, 0.5); break;
                case 'sticky_stick': for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 9); spark(evt.x, eFloor + 1, evt.y, Math.cos(an) * sp, rr(1, 5), Math.sin(an) * sp, rr(0.25, 0.5), 0.3, STICKY, STICKY); } glow(evt.x, eFloor + 1, evt.y, 0, 0, 0, 0.15, 1, 2.4, STICKY, STICKY, 0.9); break;
                case 'horn':
                    ring(evt.x, eFloor, evt.y, 1, evt.r || 20, 0.55, HOT, 0.32);
                    /* The blast of a horn reads as sound: three thin golden fronts, one after the other. */
                    if (v) { for (let k = 0; k < 3; k++) later(k * 0.09, () => ringBb(evt.x + Math.cos(v.psi) * (3 + k * 3), eFloor + 1.1, evt.y + Math.sin(v.psi) * (3 + k * 3), 0.6, 3.5 + k * 1.6, 0.3, GOLD, 0.45 - k * 0.09)); dustRing(evt.x, evt.y, 12, 12, SURF.asphalt, 1.8, eFloor); }
                    break;
                case 'hole_open': blackHole(evt, false, eFloor); break;
                case 'hole_close': blackHole(evt, true, eFloor); break;
                case 'disco_on': sparkle(evt.x, evt.y, PINK, 20, eFloor); ring(evt.x, eFloor, evt.y, 1, evt.r || 22, 0.7, PINK, 0.6); break;
                case 'glove':
                    if (evt.hit) { for (let k = cnt(9); k > 0; k--) { const an = rnd() * TAU; bit(F.STAR, evt.x, eFloor + 1, evt.y, Math.cos(an) * 6, rr(3, 8), Math.sin(an) * 6, 0.8, 0.7, GOLD, GOLD, 8, 0, 1.2, 1); } ringBb(evt.x, eFloor + 1, evt.y, 1, 6, 0.3, WHITE, 0.9); }
                    else if (v) ringBb(v.x + Math.cos(v.psi) * 2.5, carY(v) + 1, v.y + Math.sin(v.psi) * 2.5, 2, 0.6, 0.18, WHITE, 0.7);
                    break;
                case 'harpoon_break': { const t = carOf(race, evt.target); if (v && t) for (let k = cnt(12); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 10); spark((v.x + t.x) / 2, (carY(v) + carY(t)) * 0.5 + 0.9, (v.y + t.y) / 2, Math.cos(an) * sp, rr(1, 6), Math.sin(an) * sp, 0.4, 0.3, WHITE, FIRE); } break; }
                case 'cow_land': {
                    const r = evt.r || 9;
                    ring(evt.x, eFloor, evt.y, 1, r * 1.4, 0.55, WHITE, 0.6);
                    dustRing(evt.x, evt.y, 22, 9, SURF.sand, 3.2, eFloor);
                    for (let k = cnt(14); k > 0; k--) { const an = rnd() * TAU, sp = rr(4, 12); bit(F.SHARD, evt.x, eFloor + 0.5, evt.y, Math.cos(an) * sp, rr(5, 12), Math.sin(an) * sp, rr(0.9, 1.5), rr(0.3, 0.6), ROCK, ROCK, 22, K_BOUNCE, 0.2); }
                    for (let k = cnt(8); k > 0; k--) { const an = rnd() * TAU; bit(F.STAR, evt.x, eFloor + 1.5, evt.y, Math.cos(an) * 4, rr(5, 10), Math.sin(an) * 4, 0.9, 0.7, GOLD, GOLD, 8, 0, 1.2, 1); }
                    break;
                }
                case 'overdrive_on': if (v) turboBurst(v, 2, 1.1); break;
                case 'banana_slip':
                    ringBb(ex, eFloor + 0.8, ey, 0.8, 5.2, 0.35, GOLD, 0.9);
                    for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU; bit(F.STAR, ex, eFloor + 1, ey, Math.cos(an) * 6, rr(3, 8), Math.sin(an) * 6, 0.7, 0.6, GOLD, HOT, 8, 0, 1.1, 1); }
                    break;
                case 'trampoline_bounce':
                    ring(ex, eFloor, ey, 0.8, 7, 0.45, STICKY, 0.85);
                    for (let k = cnt(12); k > 0; k--) glow(ex + rr(-1.4, 1.4), eFloor + rr(0.3, 1.8), ey + rr(-1.4, 1.4), rr(-2, 2), rr(5, 11), rr(-2, 2), 0.55, 0.6, 0.1, WHITE, STICKY, 0.9, 0.4, F.STAR);
                    break;
                case 'anvil_land':
                    ring(ex, eFloor, ey, 0.8, 10, 0.5, WHITE, 0.8);
                    dustRing(ex, ey, 20, 9, SURF.asphalt, 3.0, eFloor);
                    for (let k = cnt(22); k > 0; k--) { const an = rnd() * TAU, sp = rr(5, 16); spark(ex, eFloor + 0.4, ey, Math.cos(an) * sp, rr(3, 10), Math.sin(an) * sp, rr(0.3, 0.65), 0.35, HOT, FIRE); }
                    addLight(ex, eFloor + 1.5, ey, FIRE, 90, 0.35, 18);
                    break;
                case 'shrink_hit':
                    ringBb(ex, eFloor + 1.0, ey, 6, 0.6, 0.4, PINK, 0.95);
                    for (let k = cnt(14); k > 0; k--) { const an = rnd() * TAU, d = rr(2.2, 4.2); glow(ex + Math.cos(an) * d, eFloor + rr(0.4, 1.8), ey + Math.sin(an) * d, -Math.cos(an) * d * 2.5, 0, -Math.sin(an) * d * 2.5, 0.38, 0.7, 0.1, PINK, ELEC, 0.95, 0, F.STAR); }
                    break;
                case 'clean_lap':
                    confetti(ex, ey, race, false);
                    sparkle(ex, ey, TEAL, 14, eFloor);
                    break;
                case 'hit_streak':
                    ringBb(ex, eFloor + 1.2, ey, 0.8, 6, 0.4, GOLD, 0.85);
                    sparkle(ex, ey, FIRE, 14, eFloor);
                    break;
                case 'eliminated': eliminated(evt, eFloor); break;
                case 'bomb_pass':
                    for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, sp = rr(3, 8); spark(evt.x, eFloor + 1.5, evt.y, Math.cos(an) * sp, rr(2, 6), Math.sin(an) * sp, 0.4, 0.3, GOLD, FIRE); }
                    ringBb(evt.x, eFloor + 1.5, evt.y, 0.8, 5, 0.3, GOLD, 0.8);
                    break;
                case 'bomb_blast': explode(evt.x, evt.y, eFloor + 0.8, clamp((evt.r || 8) / 6, 1, 2.2), eFloor); break;
                case 'near_miss': if (v) windStreaks(v, 9); sparkle(ex, ey, WHITE, 6, eFloor); break;
                case 'style_bank': {
                    for (let k = cnt(clamp((evt.multiplier || 1) * 4, 6, 34)); k > 0; k--) {
                        const an = rnd() * TAU, sp = rr(2, 9);
                        bit(F.STAR, ex, eFloor + rr(0.5, 2.2), ey, Math.cos(an) * sp, rr(3, 9), Math.sin(an) * sp, rr(0.6, 1.2), rr(0.35, 0.7), GOLD, PARTY[k % PARTY.length], 7, K_FLUTTER, 0.8, 1);
                    }
                    ringBb(ex, eFloor + 1.2, ey, 0.8, 5, 0.35, GOLD, 0.6);
                    break;
                }
                case 'sector': ring(ex, eFloor, ey, 0.5, 5, 0.45, TEAL, 0.6); sparkle(ex, ey, TEAL, 10, eFloor); break;
                case 'cloak_on': ringBb(ex, eFloor + 1.2, ey, 5, 0.8, 0.4, PURPLE, 0.7); sparkle(ex, ey, ELEC, 12, eFloor); break;
                case 'cloak_off': sparkle(ex, ey, PURPLE, 8, eFloor); break;
                case 'bomb_tick': if (v) ring(v.x, (v.roadZ || 0) + 0.4, v.y, 0.4, 3.2, 0.28, GOLD, 0.5); break;
                case 'lightning': { const p = race.cars[0].v, py0 = p ? (p.roadZ || 0) : 0, lx = p.x + Math.cos(p.psi) * 70 + rr(-30, 30), lz = p.y + Math.sin(p.psi) * 70 + rr(-30, 30); if (!reduced) IMP.bolt(lx + rr(-12, 12), py0 + 70, lz + rr(-12, 12), lx, py0, lz, ZAP, 1.6, 0.3, 5); sparkle(p.x, p.y, WHITE, 8, py0); break; }
                case 'gust': gustSweep(race); break;
                case 'weather': { const p = race.cars[0].v; sparkle(p.x, p.y, ICE0, 10, p ? (p.roadZ || 0) : 0); break; }
                default: break;
            }
        }
        function smokeBurst(v, n) {
            const g = geoOf(v), prof = profOf(v), cp = Math.cos(v.psi), sp = Math.sin(v.psi), cy0 = v.roadZ || 0;
            curFloor = cy0;
            for (const side of [-1, 1]) {
                const x = v.x - cp * g[0] - sp * g[2] * side, z = v.y - sp * g[0] + cp * g[2] * side;
                for (let k = cnt(n); k > 0; k--) puffS(prof.fr, x + rr(-0.3, 0.3), cy0 + 0.3, z + rr(-0.3, 0.3), -sp * side * rr(0.5, 3) - cp * rr(0, 3), rr(0.5, 1.8), cp * side * rr(0.5, 3) - sp * rr(0, 3), prof.life * rr(0.8, 1.2), prof.s0, prof.s1 * 1.1, prof.c0, prof.c1, prof.a, 1.5, -0.3);
            }
        }
        function driftFlare(v, level) {
            const g = geoOf(v), c = TURBO[clamp(level - 1, 0, 2)], cp = Math.cos(v.psi), sp = Math.sin(v.psi), cy0 = v.roadZ || 0;
            curFloor = cy0;
            for (const side of [-1, 1]) {
                const x = v.x - cp * g[0] - sp * g[2] * side, z = v.y - sp * g[0] + cp * g[2] * side;
                glow(x, cy0 + 0.35, z, 0, 0, 0, 0.22, 1.2, 3.2, WHITE, c, 0.95);
                for (let k = cnt(10); k > 0; k--) { const an = rnd() * TAU, s2 = rr(3, 9); spark(x, cy0 + 0.3, z, Math.cos(an) * s2, rr(1, 5), Math.sin(an) * s2, rr(0.25, 0.5), 0.3, c, c); }
            }
        }
        function windStreaks(v, n) {
            const cp = Math.cos(v.psi), sp = Math.sin(v.psi), cy = carY(v), c0 = v.slipstream > 0.3 ? ICE0 : WHITE;
            curFloor = v.roadZ || 0;
            for (let k = cnt(n); k > 0; k--) {
                const side = (rnd() < 0.5 ? -1 : 1) * rr(2.1, 4.4), fwd = rr(0, 5), sd = Math.abs(v.vx) * rr(0.45, 0.85);
                spawn(F.STREAK, 1, v.x + cp * fwd - sp * side, cy + rr(0.35, 1.9), v.y + sp * fwd + cp * side, -cp * sd, 0, -sp * sd, rr(0.2, 0.36), 0.7, 0.35, c0, WHITE, 0.24, 0.2, 0, 1.2, 0, 0, 0);
            }
        }
        function embers(v, n) {
            const cy = carY(v);
            curFloor = v.roadZ || 0;
            for (let k = cnt(n); k > 0; k--) glow(v.x + rr(-1, 1), cy + rr(0.3, 1.2), v.y + rr(-1, 1), rr(-2, 2), rr(1, 4), rr(-2, 2), rr(0.6, 1.2), 0.22, 0.05, FIRE, EMBER, 0.95, 0.4, F.DOT);
        }

        /* Camera-relative biome motes: one quiet layer of life in the air, never simulation state. */
        function ambientEmit(race, dt) {
            if (reduced || !eyeSet || dt <= 0) return;
            const m = MOTES[race.track.biomeId] || MOTES.alpine;
            const cond = race.conditions ? race.conditions.state : null;
            const gust = cond ? (cond.gust - 0.5) * 2 : 0, wet = cond ? cond.wetness : 0;
            moteAcc += m[3] * dens * dt * (1 + gust * 0.25);
            let n = Math.floor(moteAcc);
            moteAcc -= n;
            if (rnd() < moteAcc) { n++; moteAcc = 0; }
            const eyeBase = rzOf(race, eyeX, eyeZ);
            curFloor = eyeBase;
            for (; n > 0; n--) {
                const a = rnd() * TAU, d = 12 + Math.sqrt(rnd()) * 62, c0 = col(m[1], m[8] ? 1.5 : 1), c1 = col(m[2], m[8] ? 0.8 : 1);
                spawn(m[0], m[8], eyeX + Math.cos(a) * d, eyeBase + rr(0.3, 7), eyeZ + Math.sin(a) * d,
                    rr(-m[5], m[5]) + gust * 5, m[4] + rr(-0.25, 0.25), rr(-m[5], m[5]) + gust * 2, m[7] * rr(0.8, 1.2),
                    m[6], m[6] * 1.7, c0, c1, m[8] ? 0.55 : 0.35, 0.14, 0, 0, 0, rr(-1, 1), 0);
            }
            /* Rain on the wet road: puddles answer with a thin ripple ring and a small crown. */
            if (wet > 0.3 && rnd() < wet * dens * dt * 34) {
                const an = rnd() * TAU, d = 3 + Math.sqrt(rnd()) * 30;
                const x = eyeX + Math.cos(an) * d, z = eyeZ + Math.sin(an) * d;
                const sm = AD.sampleTrack(race.track, x, z);
                if (sm && Math.abs(sm.offset) < sm.halfWidth + 1.5) {
                    const rFloor = sm.z || 0;
                    curFloor = rFloor;
                    ripple(x, rFloor, z, rr(1.2, 3.2), rr(0.35, 0.6), col('#bfe6ff', 0.9), rr(0.16, 0.32), (sm.slope || 0) * sm.tx);
                    for (let k = N(6 * wet * dens); k > 0; k--) {
                        bit(F.DROP, x, rFloor + 0.08, z, rr(-0.7, 0.7), rr(1.4, 3.4), rr(-0.7, 0.7), rr(0.22, 0.38), rr(0.1, 0.2),
                            col('#dceffc', 1.1), col('#8fc4e8', 0.8), 14, K_DIE, 0.2, 0, 0);
                    }
                }
            }
        }

        /* ---- continuous emission ------------------------------------------------------ */
        function carEmit(race, car, i, dt) {
            const v = car.v;
            if (v.out || !near(v.x, v.y, i === 0 ? 220 : 130)) return;
            const cs = carState(i), g = geoOf(v), prof = v.planing > 0.08 ? SURF.wet : profOf(v), surf = v.surface || 'asphalt';
            const cp = Math.cos(v.psi), sp = Math.sin(v.psi), rx = -sp, rz = cp, speed = Math.abs(v.vx);
            const wvx = cp * v.vx + rx * v.vy, wvz = sp * v.vx + rz * v.vy, w = i === 0 ? 1 : 0.45;
            const gnd = !v.airborne, cy0 = v.roadZ || 0, cy = cy0 + (v.z || 0);
            curFloor = cy0;
            const slideK = gnd && speed > 7 ? clamp((v.slip - 2.2) / 7, 0, 1) : 0;
            const hb = gnd && v.handbrake && speed > 6 ? 0.65 : 0;
            const k = Math.max(slideK, hb);
            const brakeK = gnd && v.brake > 0.8 && speed > 22 ? 0.45 : 0;
            /* A charged drift tints the tyre smoke a little towards the colour of the mini-turbo tier. */
            let tc0 = prof.c0, tc1 = prof.c1;
            if (k > 0.08 && v.driftLevel > 0) {
                const lv = clamp(v.driftLevel - 1, 0, 2), m = 0.2 + 0.07 * lv, t3 = TURBO[lv];
                for (let j = 0; j < 3; j++) { TC0[j] = prof.c0[j] * (1 - m) + Math.min(1.2, t3[j] * 0.42) * m; TC1[j] = prof.c1[j] * (1 - m) + Math.min(1.2, t3[j] * 0.3) * m; }
                tc0 = TC0; tc1 = TC1;
            }
            for (let n = 0; n < 2; n++) {
                const side = n ? 1 : -1, st = n ? cs.wr : cs.wl;
                const wx = v.x - cp * g[0] + rx * g[2] * side, wz = v.y - sp * g[0] + rz * g[2] * side;
                if (Math.max(k, brakeK) > 0.12) SKOPS.add(skid, st, wx, cy0 + 0.045, wz, 0.3 + 0.24 * Math.max(k, brakeK), (SKID[surf] || SKID.asphalt), time);
                else SKOPS.end(skid, st);
                if (!gnd) continue;
                if (i === 0 && !reduced && AD.earnedDriftZone?.(car) > 1) {
                    for (let n = N(27 * dens * dt); n > 0; n--) {
                        spark(wx, cy0 + .18, wz, wvx * .45 + rx * side * 2, rr(1.2, 3.4), wvz * .45 + rz * side * 2,
                            rr(.19, .32), .36, ICE0, PURPLE);
                    }
                }
                /* Tyre smoke / dust / spray, sized and lit by the surface. */
                const loose = prof.powder || prof.clods || prof.stones || surf === 'sand';
                let rate = 0;
                if (k > 0.05) rate = prof.rate * (0.3 + 0.7 * k);
                else if (loose && speed > 10) rate = prof.rate * 0.45 * clamp(speed / 40, 0.3, 1);
                else if (prof.spray && speed > 14) rate = prof.rate * 0.5 * clamp(speed / 45, 0.3, 1);
                rate *= dens * w * (1 + (v.planing || 0) * 1.5) * (i === 0 && prof.powder ? 0.7 : 1);
                for (let c = N(rate * dt); c > 0; c--) {
                    puffS(prof.fr, wx + rr(-0.25, 0.25) - wvx * rr(0, dt), cy0 + 0.4, wz + rr(-0.25, 0.25) - wvz * rr(0, dt), wvx * 0.3 + rx * side * rr(0, prof.sp) + rr(-0.6, 0.6), rr(0.3, 1) * prof.up, wvz * 0.3 + rz * side * rr(0, prof.sp) + rr(-0.6, 0.6),
                        prof.life * rr(0.75, 1.25), prof.s0 * rr(0.8, 1.2), prof.s1 * rr(0.8, 1.2), tc0, tc1, prof.a * rr(0.8, 1) * (i === 0 && prof.powder ? 0.55 : 1), 1.3, -0.25 * prof.up);
                }
                const spray = (k > 0.2 || speed > 18) ? dens * w : 0;
                if (spray && prof.stones) for (let c = N(55 * k * spray * dt); c > 0; c--) bit(F.SHARD, wx, cy0 + 0.2, wz, -cp * speed * 0.2 + rx * side * rr(1, 6), rr(3, 7), -sp * speed * 0.2 + rz * side * rr(1, 6), rr(0.5, 0.9), rr(0.1, 0.2), ROCK, ROCK, 17, K_BOUNCE, 0.1);
                if (spray && prof.clods) for (let c = N(40 * (k + 0.3) * spray * dt); c > 0; c--) bit(F.DROP, wx, cy0 + 0.2, wz, -cp * speed * 0.25 + rx * side * rr(0, 4), rr(4, 9), -sp * speed * 0.25 + rz * side * rr(0, 4), rr(0.6, 1.0), rr(0.25, 0.45), prof.c0, prof.c1, 19, K_DIE, 0.1);
                if (spray && prof.spray) for (let c = N(50 * (speed / 40 + (v.planing || 0) * 1.4) * spray * dt); c > 0; c--) spawn(F.DROP, 0, wx, cy0 + 0.25, wz, wvx * 0.55 + rx * side * rr(1, 5), rr(2, 6), wvz * 0.55 + rz * side * rr(1, 5), rr(0.3, 0.6), 0.13, 0.06, WHITE, prof.c1, 0.3, 0.2, 14, 2.2, 0, 0, K_DIE);
                if (spray && prof.powder) for (let c = N(30 * k * spray * dt); c > 0; c--) glow(wx, cy0 + 0.5, wz, rr(-3, 3), rr(1, 4), rr(-3, 3), rr(0.5, 0.9), 0.14, 0.05, WHITE, ICE0, 0.95, 0.5, F.DOT);
                /* Turbo sparks at the rear wheels, in the colour of the charge level. */
                if (v.driftLevel > 0 && slideK > 0.08) {
                    const lv = clamp(v.driftLevel - 1, 0, 2);
                    for (let c = N((55 + 30 * lv) * dens * w * dt); c > 0; c--) {
                        const sd = rr(3, 9);
                        spark(wx - wvx * rr(0, dt), cy0 + rr(0.1, 0.35), wz - wvz * rr(0, dt), wvx * 0.66 - cp * sd * 0.6 + rx * side * rr(0.5, 6), rr(1.2, 5.5), wvz * 0.66 - sp * sd * 0.6 + rz * side * rr(0.5, 6), rr(0.18, 0.5), rr(0.16, 0.34), SPARKS[lv], TURBO_SOFT[lv]);
                    }
                    if (rnd() < 0.6) glow(wx, cy0 + 0.3, wz, 0, 0, 0, 0.08, 0.9, 1.6, TURBO[lv], TURBO[lv], 0.55);
                }
            }
            if (gnd && speed > 16) roadPlume(race, v, g, i === 0 ? 1 : 0.6, dt, wvx, wvz, speed, cy0);
            if (v.overdrive > 0 && !v.airborne) {
                for (let c = N(22 * dens * w * dt); c > 0; c--) {
                    const side = rnd() < 0.5 ? -1 : 1, fwd = rnd() < 0.5 ? g[0] : -g[0];
                    glow(v.x + cp * fwd + rx * (g[2] + 0.12) * side, cy + 0.4, v.y + sp * fwd + rz * (g[2] + 0.12) * side,
                        wvx, 0, wvz, 0.06, 0.55, 0.4, OVER_CORE, EMBER, 0.55, 0, F.GLOW);
                }
                for (let c = N(26 * dens * w * dt); c > 0; c--)
                    spark(v.x - cp * rr(0, g[1]) + rx * rr(-1, 1), cy + rr(0.3, 1), v.y - sp * rr(0, g[1]) + rz * rr(-1, 1), wvx * 0.7 + rr(-2, 2), rr(1.5, 4.5), wvz * 0.7 + rr(-2, 2), rr(0.3, 0.7), 0.13, OVER_CORE, EMBER);
            }
            /* Hard braking from speed heats the discs: a small animated glow at the rear wheels. */
            if (brakeK > 0 && speed > 30 && !reduced) {
                for (let c = N(16 * dens * w * dt); c > 0; c--) {
                    const side = rnd() < 0.5 ? -1 : 1;
                    glow(v.x - cp * g[0] + rx * g[2] * side, cy + 0.42, v.y - sp * g[0] + rz * g[2] * side,
                        0, rr(0.2, 1.1), 0, rr(0.18, 0.36), rr(0.24, 0.4), 0.05, HOT, EMBER, 0.55 * brakeK, 0, F.DOT);
                }
            }
            if (i === 0 && v.driftLevel > 0 && slideK > 0.08 && gnd) addLight(v.x, cy + 0.9, v.y, TURBO[clamp(v.driftLevel - 1, 0, 2)], 12, 1, 12, true);
            if (speed > 46 && gnd && rnd() < 28 * dens * w * dt) {
                for (const side of [-1, 1]) {
                    const wx = v.x - cp * (g[1] - 0.2) + rx * (g[2] + 0.15) * side, wz = v.y - sp * (g[1] - 0.2) + rz * (g[2] + 0.15) * side;
                    glow(wx, cy + 0.95, wz, wvx * 0.3 - cp * 6, 0.2, wvz * 0.3 - sp * 6, 0.14, 0.12, 0.48, WHITE, SMOKE0, 0.18 * clamp((speed - 46) / 24, 0, 1), 0.65, F.STREAK);
                }
            }
            /* Wall scrape sparks, damage smoke, soot, frost. */
            if (v.impact > 0.35 && speed > 8) {
                const sm = AD.sampleTrack(race.track, v.x, v.y), sd = sm.offset >= 0 ? 1 : -1;
                for (let c = N(70 * v.impact * dens * dt); c > 0; c--) spark(v.x - sm.nx * sd * 0.9, cy0 + rr(0.15, 0.7), v.y - sm.ny * sd * 0.9, wvx * rr(0.2, 0.6) - sm.nx * sd * rr(2, 6), rr(1, 6), wvz * rr(0.2, 0.6) - sm.ny * sd * rr(2, 6), rr(0.25, 0.6), rr(0.25, 0.4), HOT, FIRE);
            }
            if (v.damage > 62 && speed > 4) for (let c = N(14 * dens * w * dt); c > 0; c--) puff(v.x + cp * g[0] * 0.7, cy + 0.9, v.y + sp * g[0] * 0.7, rr(-0.5, 0.5) - cp * 3, rr(1, 2.5), rr(-0.5, 0.5) - sp * 3, rr(1, 1.8), 0.6, 2.2, SOOT0, SOOT1, 0.55, 1, -0.3);
            if (v.toast > 0) for (let c = N(22 * dens * w * dt); c > 0; c--) puff(v.x + rr(-0.8, 0.8), cy + 1.4, v.y + rr(-0.8, 0.8), rr(-0.8, 0.8) - cp * 2, rr(1.5, 3), rr(-0.8, 0.8) - sp * 2, rr(1.2, 2), 0.8, 2.8, SOOT0, SOOT1, 0.7, 1, -0.5);
            if (v.frozen > 0) for (let c = N(24 * dt); c > 0; c--) glow(v.x + rr(-1.4, 1.4), cy + rr(0.2, 1.4), v.y + rr(-1.4, 1.4), 0, rr(0.3, 1), 0, rr(0.5, 0.9), 0.5, 0.1, ICE0, WHITE, 0.95, 0, F.STAR);
            if (car.flame > 0) {
                const nx = v.x + cp * (g[1] + 0.6), nz = v.y + sp * (g[1] + 0.6);
                for (let c = N(200 * dens * dt); c > 0; c--) {   /* fan as wide as the 14 degree damage cone, rising: a jet from the chase seat, not an end-on blob */
                    const sd = rr(24, 36), bk = rr(0, dt), lat = rr(-0.26, 0.26) * sd;
                    glow(nx - wvx * bk, cy + 0.7, nz - wvz * bk, cp * sd + wvx * 0.5 + lat * rx, rr(0.5, 6.5), sp * sd + wvz * 0.5 + lat * rz, rr(0.35, 0.6), rr(0.4, 0.7), rr(1.8, 2.8), c % 5 ? FIRE : HOT, EMBER, 0.4, 1.2, F.FLAME);
                }
                for (let c = N(30 * dens * dt); c > 0; c--) puff(nx + cp * rr(4, 12), cy + 1.2, nz + sp * rr(4, 12), rr(-1, 1), rr(1, 3), rr(-1, 1), rr(0.9, 1.5), 1.2, 3.4, SOOT0, SOOT1, 0.5, 1, -0.4);
                if (i === 0 || near(v.x, v.y, 80)) addLight(nx + cp * 5, cy + 1, nz + sp * 5, FIRE, 40 + rnd() * 15, 1, 16, true);
            }
            if (i === 0) speedAir(v, speed, dt);
        }
        /* What the wheels lift at speed, beyond the surface's own smoke: water off a wet road, snow on the glacier,
           sand in the desert, torn grass beside the alpine and forest roads. */
        const MISTR = col('#d9a9bb'), MIST0 = col('#c4d6ee'), MIST1 = col('#7f93b4'), SNOW0 = col('#ffffff'), SNOW1 = col('#cfe0fa'), SAND0 = col('#e2bd86'), SAND1 = col('#b58c5c');
        const GRASS0 = col('#6f9a34'), GRASS1 = col('#39561c'), CLOD = col('#4a3320');
        function roadPlume(race, v, g, w, dt, wvx, wvz, speed, cy0) {
            const biome = race.track.biomeId, cond = race.conditions && race.conditions.state;
            const wet = clamp(roadWet * 0.5 + (cond ? cond.wetness || 0 : 0), 0, 1), k = clamp((speed - 16) / 40, 0, 1) * w * dens;
            const cp = Math.cos(v.psi), sp = Math.sin(v.psi), grass = (biome === 'alpine' || biome === 'forest') && v.surface === race.track.biome.runoff;
            curFloor = cy0;
            for (let side = -1; side <= 1; side += 2) {
                const x = v.x - cp * (g[0] + 0.3) - sp * g[2] * side, z = v.y - sp * (g[0] + 0.3) + cp * g[2] * side;
                const ox = -sp * side, oz = cp * side;
                if (wet > 0.3 && biome !== 'glacier' && biome !== 'desert') {
                    for (let c = N(30 * wet * k * dt); c > 0; c--) spawn(F.MIST, 0, x - wvx * rr(0, dt), cy0 + 0.45, z - wvz * rr(0, dt), wvx * 0.5 + ox * rr(0, 2.5), rr(0.6, 2.2), wvz * 0.5 + oz * rr(0, 2.5), rr(0.35, 0.65), 0.5, rr(2, 3.2), night ? MISTR : MIST0, MIST1, 0.18 * wet, 1.6, 0.6, 0.6, 1, rr(-0.4, 0.4), 0);
                    for (let c = N(36 * wet * k * dt); c > 0; c--) spawn(F.STREAK, 0, x, cy0 + 0.2, z, wvx * 0.6 + ox * rr(0.5, 4), rr(2.5, 6), wvz * 0.6 + oz * rr(0.5, 4), rr(0.25, 0.45), 0.16, 0.1, night ? MISTR : SNOW0, MIST0, 0.45, 0.2, 16, 2.2, 0, 0, K_DIE);
                }
                if (biome === 'glacier') {
                    for (let c = N(20 * k * dt); c > 0; c--) puffS(F.POWDER, x, cy0 + 0.4, z, wvx * 0.45 + ox * rr(0, 3), rr(0.8, 2.6), wvz * 0.45 + oz * rr(0, 3), rr(0.6, 1.1), 0.6, rr(2.6, 4), SNOW0, SNOW1, 0.34, 1.6, 0.2);
                    for (let c = N(24 * k * dt); c > 0; c--) spawn(F.DOT, 0, x, cy0 + 0.3, z, wvx * 0.6 + ox * rr(0, 5), rr(2, 6), wvz * 0.6 + oz * rr(0, 5), rr(0.4, 0.8), 0.11, 0.05, SNOW0, SNOW1, 0.9, 0.5, 9, 0.6, 0, 0, K_DIE);
                } else if (biome === 'desert') {
                    for (let c = N(22 * k * dt); c > 0; c--) puffS(F.DUST, x, cy0 + 0.5, z, wvx * 0.3 + ox * rr(0, 2.5), rr(0.6, 2), wvz * 0.3 + oz * rr(0, 2.5), rr(0.9, 1.6), 0.8, rr(3.5, 5.5), SAND0, SAND1, 0.28, 1.5, -0.2);
                }
                if (grass) {
                    for (let c = N(55 * w * dens * dt); c > 0; c--) bit(F.LEAF, x, cy0 + 0.15, z, wvx * 0.4 + ox * rr(0, 5), rr(3, 8), wvz * 0.4 + oz * rr(0, 5), rr(0.5, 1.1), rr(0.14, 0.3), GRASS0, GRASS1, 16, K_DIE, 0.4);
                    for (let c = N(22 * w * dens * dt); c > 0; c--) bit(F.SHARD, x, cy0 + 0.15, z, wvx * 0.35 + ox * rr(0, 4), rr(2.5, 6), wvz * 0.35 + oz * rr(0, 4), rr(0.5, 0.9), rr(0.11, 0.22), CLOD, CLOD, 20, K_BOUNCE, 0.3);
                }
            }
        }
        /* Thin streaks of air out at the edges of the picture, at top speed and in a rival's wake. */
        function speedAir(v, speed, dt) {
            if (reduced || !eyeSet || v.airborne) return;
            const draft = v.slipstream > 0.3 && speed > 34, fast = clamp((speed - 46) / 22, 0, 1);
            if (!draft && fast <= 0) return;
            const cp = Math.cos(v.psi), sp = Math.sin(v.psi);
            curFloor = v.roadZ || 0;
            for (let c = N((draft ? 40 : 26 * fast) * dens * dt); c > 0; c--) {
                const side = (rnd() < 0.5 ? -1 : 1) * (draft ? rr(3.2, 7) : rr(5, 10)), fwd = rr(9, 20), sd = speed * 0.45;
                spawn(F.STREAK, 1, eyeX + cp * fwd - sp * side, eyeY + rr(-2.6, 1.8), eyeZ + sp * fwd + cp * side, -cp * sd, 0, -sp * sd,
                    rr(0.14, 0.26), 0.55, 0.35, draft ? ICE0 : WHITE, WHITE, draft ? 0.3 : 0.14 + 0.1 * fast, 0, 0, 2.2, 0, 0, 0);
            }
        }
        function projectileEmit(race, dt) {
            for (const p of race.projectiles) {
                const cp = Math.cos(p.psi), sp = Math.sin(p.psi), fl = rzOf(race, p.x, p.y), h = fl + (p.z || 0) + 0.8;
                curFloor = fl;
                switch (p.type) {
                    case 'rocket': {
                        const tx = p.x - cp * 1.3, tz = p.y - sp * 1.3;
                        for (let c = N(70 * dens * dt); c > 0; c--) glow(tx, h, tz, -cp * 6 + rr(-1, 1), rr(-0.5, 0.8), -sp * 6 + rr(-1, 1), rr(0.1, 0.2), rr(0.7, 1), 0.2, HOT, FIRE, 0.9, 1, F.FLAME);
                        for (let c = N(55 * dens * dt); c > 0; c--) puff(tx + rr(-0.15, 0.15), h, tz + rr(-0.15, 0.15), -cp * 2 + rr(-0.6, 0.6), rr(0.2, 1), -sp * 2 + rr(-0.6, 0.6), rr(1.0, 1.7), 0.5, 2.2, SMOKE0, SMOKE1, 0.55, 1.3, -0.15);
                        addLight(tx, h, tz, FIRE, 28, 1, 14, true);
                        break;
                    }
                    case 'bullet': if (rnd() < 0.7) glow(p.x - cp, h, p.y - sp, 0, 0, 0, 0.1, 0.4, 0.1, HOT, FIRE, 0.7); break;
                    case 'grenade':
                        for (let c = N(40 * dt); c > 0; c--) glow(p.x + rr(-0.3, 0.3), h + rr(-0.3, 0.3), p.y + rr(-0.3, 0.3), rr(-1, 1), rr(-1, 1), rr(-1, 1), rr(0.4, 0.8), 0.4, 0.05, ICE0, ICE1, 0.9, 0, F.STAR);
                        break;
                    case 'hole_shot': case 'disco_shot': {
                        for (let c = N(70 * dt); c > 0; c--) {
                            const cc = p.type === 'hole_shot' ? PURPLE : PARTY[(Math.random() * PARTY.length) | 0];
                            glow(p.x + rr(-0.4, 0.4), h + rr(-0.4, 0.4), p.y + rr(-0.4, 0.4), rr(-2, 2), rr(-1, 2), rr(-2, 2), rr(0.3, 0.7), 0.7, 0.1, cc, cc, 0.85, 0.5);
                        }
                        break;
                    }
                    case 'cow':
                        for (let c = N(30 * dt); c > 0; c--) puff(p.x, h, p.y, rr(-1, 1), rr(-0.5, 0.5), rr(-1, 1), 0.9, 0.6, 2, WHITE, SMOKE1, 0.45, 1, 0);
                        if (rnd() < 0.5) bit(F.STAR, p.x, h, p.y, rr(-2, 2), rr(0, 2), rr(-2, 2), 0.6, 0.45, GOLD, GOLD, 4, 0, 1, 1);
                        break;
                    case 'emp_charge':
                        if (rnd() < 14 * dt) ringBb(p.x, fl + 1, p.y, 8, 1.2, 0.22, ELEC, 0.7);
                        /* Arcs crawl in from all around while the pulse charges. */
                        for (let c = N(30 * dt); c > 0; c--) { const an = rnd() * TAU, d = rr(2.8, 4.5); IMP.bolt(p.x + Math.cos(an) * d, fl + rr(0.15, 1.6), p.y + Math.sin(an) * d, p.x, fl + 0.9, p.y, ZAP, 0.22, rr(0.08, 0.16), 0); }
                        break;
                    case 'rail_charge':
                        for (let c = N(70 * dt); c > 0; c--) { const an = rnd() * TAU, d = rr(2, 4); glow(p.x + Math.cos(an) * d, fl + 0.9 + rr(-1, 1), p.y + Math.sin(an) * d, -Math.cos(an) * d * 3.5, 0, -Math.sin(an) * d * 3.5, 0.28, 0.5, 0.1, PINK, ELEC, 0.9, 0); }
                        glow(p.x, fl + 0.9, p.y, 0, 0, 0, 0.05, 1.2 + (1 - Math.min(1, p.ttl / 0.35)) * 2, 1.4, WHITE, ELEC, 0.7);
                        break;
                    default: break;
                }
            }
        }
        function hazardEmit(race, dt) {
            for (const hz of race.hazards) {
                if (!near(hz.x, hz.y, 260)) continue;
                const fl = rzOf(race, hz.x, hz.y);
                curFloor = fl;
                if (hz.type === 'black_hole') {
                    const r = hz.r || 26;
                    for (let c = N(70 * dens * dt); c > 0; c--) {
                        const an = rnd() * TAU, d = r * rr(0.3, 1), tx = -Math.sin(an), tz = Math.cos(an), sd = rr(8, 16), inw = rr(5, 12);
                        const cc = rnd() < 0.5 ? PURPLE : PINK;
                        glow(hz.x + Math.cos(an) * d, fl + rr(0.2, 2.8), hz.y + Math.sin(an) * d, tx * sd - Math.cos(an) * inw, 0, tz * sd - Math.sin(an) * inw, rr(0.5, 0.9), rr(1.2, 2.2), 0.2, cc, BLACK, 0.9, 0.3);
                    }
                    for (let c = N(9 * dt); c > 0; c--) spawn(F.PUFF, 0, hz.x + rr(-1, 1), fl + 1.8, hz.y + rr(-1, 1), 0, 0, 0, 0.6, 7, 4, BLACK, BLACK, 0.55, 0, 0, 0, 0, rr(-1, 1), 0);
                    addLight(hz.x, fl + 3, hz.y, PURPLE, 40, 1, 24, true);
                } else if (hz.type === 'disco') {
                    for (let c = N(22 * dt); c > 0; c--) { const an = rnd() * TAU, d = (hz.r || 22) * Math.sqrt(rnd()), cc = PARTY[(Math.random() * PARTY.length) | 0]; glow(hz.x + Math.cos(an) * d, fl + rr(1.5, 8), hz.y + Math.sin(an) * d, rr(-1, 1), rr(-1, 1), rr(-1, 1), rr(0.6, 1.2), 0.8, 0.1, cc, cc, 0.95, 0.3, F.STAR); }
                } else if (hz.type === 'ice') {
                    for (let c = N(5 * dt); c > 0; c--) { const an = rnd() * TAU, d = (hz.r || 8) * Math.sqrt(rnd()); glow(hz.x + Math.cos(an) * d, fl + 0.3, hz.y + Math.sin(an) * d, 0, rr(0.3, 1), 0, rr(0.6, 1.2), 0.45, 0.1, ICE0, WHITE, 0.9, 0, F.STAR); }
                }
            }
        }
        function beamsEmit(race) {
            beamN = 0;
            for (const b of race.beams) {
                if (b.type === 'rail') {
                    const y1 = rzOf(race, b.x, b.y), y2 = rzOf(race, b.x2, b.y2);
                    beam(0, b.x, y1 + 0.9, b.y, b.x2, y2 + 0.9, b.y2, 0.45, 0.45, ELEC, clamp(b.ttl / 0.25, 0, 1));
                } else if (b.type === 'rail_aim') {
                    const y1 = rzOf(race, b.x, b.y), y2 = rzOf(race, b.x2, b.y2);
                    beam(0, b.x, y1 + 0.9, b.y, b.x2, y2 + 0.9, b.y2, 0.06, 0.06, RAIL_AIM, 0.6 + 0.4 * Math.sin(time * 50));
                } else if (b.type === 'tether') {
                    const a = carOf(race, b.a), c = carOf(race, b.b);
                    if (a && c) beam(1, a.x, carY(a) + 0.9, a.y, c.x, carY(c) + 0.9, c.y, 0.12, 0.12, ROPE, 0.95);
                } else if (b.type === 'flame') {
                    const v = carOf(race, b.car);
                    if (v) {
                        const g = geoOf(v), cp = Math.cos(v.psi), sp = Math.sin(v.psi), vy = carY(v);
                        for (let f = 1; f <= 2; f++) beam(3, v.x + cp * g[1], vy + 0.7, v.y + sp * g[1], v.x + cp * (g[1] + 14), vy + 0.7, v.y + sp * (g[1] + 14), 0.2, 2.4, WHITE, 0.6, f);
                    }
                } else if (b.type === 'siphon') { const a = carOf(race, b.a), c = carOf(race, b.b); if (a && c) beam(1, a.x, carY(a) + 0.9, a.y, c.x, carY(c) + 0.9, c.y, 0.12, 0.2, SIPHON, 0.95); }
            }
            for (const p of race.projectiles) {
                if (p.type !== 'harpoon') continue;
                const o = carOf(race, p.owner);
                if (o) beam(1, o.x + Math.cos(o.psi) * 2, carY(o) + 0.9, o.y + Math.sin(o.psi) * 2, p.x, rzOf(race, p.x, p.y) + (p.z || 0) + 0.9, p.y, 0.1, 0.1, ROPE, 0.9);
            }
            for (const sp of (race.features && race.features.spiders) || []) {
                if (!sp.webs) continue;
                const spY = rzOf(race, sp.x, sp.y) + 3.4;
                for (const web of Object.values(sp.webs)) {
                    const v = carOf(race, web.car);
                    if (!v || v.out) continue;
                    const cvY = carY(v) + 0.9;
                    const w0 = 0.17 - 0.07 * (web.strain || 0);
                    const w1 = 0.12 - 0.05 * (web.strain || 0);
                    beam(1, sp.x, spY, sp.y, v.x, cvY, v.y, w0, w1, WEB_SILK, 0.92);
                    beam(1, sp.x, spY + 0.35, sp.y, v.x, cvY + 0.18, v.y, 0.07, 0.05, WHITE, 0.65);
                }
            }
            for (let i = ufos.length - 1; i >= 0; i--) {
                const u = ufos[i], age = time - u.t0, uy = u.y || 0;
                if (age > u.dur) { ufos.splice(i, 1); continue; }
                const f = Math.min(1, age / 0.6) * Math.min(1, (u.dur - age) / 0.8);
                beam(2, u.x, uy + 54, u.z, u.x, uy, u.z, 4, 26, UFO0, 1.0 * f);
                curFloor = uy;
                if (rnd() < 0.7 && near(u.x, u.z, 700)) glow(u.x + rr(-4, 4), uy + 0.3, u.z + rr(-4, 4), 0, rr(4, 9), 0, rr(1, 2), 0.7, 0.2, UFO1, WHITE, 0.8, 0.2);
            }
            for (let i = beamN; i < beams.length; i++) beams[i].mesh.visible = false;
        }

        /* ---- frame update ------------------------------------------------------------------ */
        /* Boost flames, gear-shift licks, road light and trails. Runs after the cars were posed for this frame, so the jets sit
           on the exhaust pipes at any frame rate. */
        function flameFrame(dt, keep) {
            const race = lastRace;
            flames.begin(dt, time, night);
            if (race && (race.state === 'running' || race.state === 'countdown' || race.state === 'finished')) {
                for (let i = 0; i < race.cars.length; i++) {
                    const v = race.cars[i].v;
                    if (v.out || !near(v.x, v.y, i === 0 ? 220 : 130)) continue;
                    const cp = Math.cos(v.psi), sp = Math.sin(v.psi);
                    curFloor = v.roadZ || 0;
                    flames.car(i, v, geoOf(v), cp * v.vx - sp * v.vy, sp * v.vx + cp * v.vy, i === 0 || near(v.x, v.y, 80));
                    if (race.cars[i].flame > 0) { const nose = geoOf(v)[1] + 0.3; flames.torch(v.x + cp * nose, carY(v) + 0.75, v.y + sp * nose, cp, sp, v.pitch ? Math.tan(v.pitch) : 0); }
                }
            }
            flames.end(keep);
        }

        const api = {
            event: event,
            emit(race, dt) {
                if (!race || !S) return;
                use(race);
                dt = Math.max(0, dt || 0);
                if (race.state !== 'finished' && race.state !== 'running' && race.state !== 'countdown') return;
                const pc = race.cars && race.cars[0] && race.cars[0].v;
                if (pc) { const pcp = Math.cos(pc.psi), psp = Math.sin(pc.psi); U.uPlayer.value.set(pc.x, pc.y, pcp, psp); }
                if (dt > 0) {
                    for (let i = 0; i < race.cars.length; i++) carEmit(race, race.cars[i], i, dt);
                    auraEmit(race);
                    projectileEmit(race, dt);
                    hazardEmit(race, dt);
                    ambientEmit(race, dt);
                }
                beamsEmit(race);
                SKOPS.flush(skid);
            },
            update(dt, pose) {
                if (!S) return;
                if (pose && pose.eye) { eyeX = pose.eye[0]; eyeY = pose.eye[1]; eyeZ = pose.eye[2]; eyeSet = true; }
                time += dt;
                if (!reduced) U.uTime.value = time;
                const wNow = warm > 0;
                if (wNow) {
                    warm--; warmShown = true;
                    IMP.show(true); WFX.show(true);
                    for (const b of beams) b.mesh.visible = true; flames.show(true);
                } else if (warmShown) {
                    warmShown = false;
                    IMP.show(false); WFX.show(false);
                    for (const b of beams) b.mesh.visible = false; flames.show(false);
                }
                if (scene.fog) { U.uFog.value.copy(scene.fog.color); U.uFogR.value.set(scene.fog.near, scene.fog.far); }
                if (dt > 0 || wNow) flameFrame(dt, wNow);
                for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const fn = timers[i].fn; timers.splice(i, 1); fn(); } }
                stepParticles(S, pools, dt, wNow);
                IMP.step(dt);
                if (lastRace) WFX.update(lastRace, dt, time, reduced);
                if (wNow) { IMP.show(true); WFX.show(true); }
                stepAura(dt);
                if (wNow) auraGround.visible = true;
                for (const b of beams) b.mat.uniforms.uTime.value = time;
                applyLights(dt);
                SKOPS.flush(skid);
            },
            setReducedMotion(flag) { reduced = !!flag; flames.setReducedMotion(reduced); if (reduced) moteAcc = 0; },
            setQuality(next) {
                const grew = next.particles !== gl.particles, skidChanged = next.skid !== gl.skid;
                gl = next;
                flames.setTier(gl.particles);
                WFX.setTier(gl.particles <= 900);
                if (grew) buildPools();
                if (skidChanged) buildSkid();
                for (const l of LT) l.on = false;
            },
            stats() {
                return { particles: S ? S.live : 0, capacity: S ? S.cap : 0, skid: skid ? (skid.full ? skid.cap : skid.filled) : 0, beams: beamN, rings: IMP.stats().rings, ripples: IMP.stats().ripples, bolts: IMP.stats().bolts, rippleTotal: rippleTotal, aura: auraA > 0.004 ? 1 : 0, lights: LT.filter(l => l.on).length, flames: flames.stats() };
            },
            dispose() {
                for (const l of LT) l.on = false;
                const pool = scene.userData.lightPool;
                if (pool) for (const l of pool) l.intensity = 0;
                for (const p of pools) { p.geo.dispose(); p.mat.dispose(); }
                skid.geo.dispose(); skid.mat.dispose();
                IMP.dispose();
                WFX.dispose();
                flames.dispose();
                noise.dispose();
                auraMatG.dispose();
                for (const b of beams) { b.mesh.geometry.dispose(); b.mat.dispose(); }
                ringGeo.dispose(); atlas.dispose();
                root.removeFromParent();
                S = null; pools = []; timers.length = 0; ufos.length = 0;
            }
        };
        buildPools();
        buildSkid();
        return api;
    };
})();

/* Aura Drift - 3D renderer orchestrator (three.js).
 *
 * Owns the WebGL renderer, camera, lights, image based light and the per-track module set. The
 * garage showcase lives in aura-drift-garage.js, the sky shader in aura-drift-envmap.js. World modules (terrain, road, sky, props, fx, post) are optional and guarded
 * with typeof checks, so each lands independently; without terrain/sky a flat lit ground and a
 * gradient dome stand in. Three space is [x, up, y_sim].
 * Interface: section 1.5 "Renderer interface". The shell swaps to the 2D renderer when
 * onContextLost fires or a frame throws, and back after onContextRestored. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const SOFTWARE = /swiftshader|llvmpipe|software/i;
    /* Aerial perspective: the linear fog keeps its near/far, but the density depends on the height of the
       fragment (valley mist thick, ridges clear) and the fog colour turns toward the sun on the sun side.
       Lit materials read the sun from the first directional light; unlit ones keep the plain fog colour. */
    function patchFog(T) {
        const C = T.ShaderChunk;
        if (!C || C.adFogPatched || !C.fog_fragment || C.fog_fragment.indexOf('smoothstep( fogNear, fogFar, vFogDepth )') < 0) return;
        const put = (key, from, to) => { if (C[key].indexOf(from) >= 0) C[key] = C[key].replace(from, to); else return false; return true; };
        const okV = put('fog_pars_vertex', 'varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vAdFogP;\n\tvarying float vAdFogY;')
            && put('fog_vertex', 'vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvAdFogP = mvPosition.xyz;\n\tvAdFogY = dot(viewMatrix[1].xyz, mvPosition.xyz) + cameraPosition.y;')
            && put('fog_pars_fragment', 'varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vAdFogP;\n\tvarying float vAdFogY;');
        if (!okV) return;
        C.lights_pars_begin = '#define AD_HAS_LIGHTS\n' + C.lights_pars_begin;
        C.fog_fragment = [
            '#ifdef USE_FOG',
            '\t#ifdef FOG_EXP2',
            '\t\tfloat fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
            '\t\tvec3 adFogCol = fogColor;',
            '\t#else',
            '\t\tfloat fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
            '\t\tfogFactor = 1.0 - pow( 1.0 - fogFactor, mix( 1.4, 0.78, smoothstep( 0.0, 150.0, vAdFogY ) ) );',
            '\t\tvec3 adFogCol = fogColor;',
            '\t\t#if defined( AD_HAS_LIGHTS ) && NUM_DIR_LIGHTS > 0',
            '\t\t\tfloat adS = max( dot( normalize( vAdFogP ), directionalLights[ 0 ].direction ), 0.0 );',
            '\t\t\tvec3 adSun = directionalLights[ 0 ].color / max( max( directionalLights[ 0 ].color.r, directionalLights[ 0 ].color.g ), max( directionalLights[ 0 ].color.b, 0.001 ) );',
            '\t\t\tadFogCol = fogColor * mix( vec3( 0.96, 0.98, 1.03 ), 0.55 + 0.9 * adSun, pow( adS, 5.0 ) * 0.4 );',
            '\t\t#endif',
            '\t#endif',
            '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, adFogCol, fogFactor );',
            '#endif'
        ].join('\n');
        C.adFogPatched = true;
    }

    function noopPost() {
        return {
            available: false, enabled: false, setQuality() {}, setBiome() {}, resize() {}, impulse() {}, setHoles() {},
            render() { return false; },
            stats() { return { available: false, enabled: false, degraded: true, quality: 'none', biome: 'none' }; },
            dispose() {}
        };
    }

    function groundTexture(T, renderer) {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const g = c.getContext('2d');
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, 256, 256);
        let seed = 12345;
        const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
        for (let i = 0; i < 2600; i++) {
            const v = 205 + Math.floor(rnd() * 50);
            g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.5)';
            g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
        }
        g.strokeStyle = 'rgba(0,0,0,0.12)';
        g.lineWidth = 2;
        g.strokeRect(0, 0, 256, 256);
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        return tex;
    }

    /* Whole-loop road strips and large terrain tiles each use one draw. Keep those batches,
       but only submit the parts that intersect the camera or the light's shadow volume.
       These meshes are static, in world space, with one material and no draw groups. */
    function trackVisibility(T, road, terrain) {
        const view = new T.Frustum(), vp = new T.Matrix4(), point = new T.Vector3(), batches = [];
        for (const layer of [road, terrain]) for (const mesh of layer?.group?.children || []) {
            const geo = mesh.geometry;
            if (!mesh.isMesh || geo.groups.length && Array.isArray(mesh.material)) continue;
            const pos = geo.attributes.position, inst = mesh.isInstancedMesh;
            const total = inst ? mesh.count : geo.index?.count || pos.count;
            if (total < (inst ? 64 : 768)) continue;
            const cells = new Map(), source = geo.index?.array;
            const matrices = inst && mesh.instanceMatrix.array.slice(), colours = inst && mesh.instanceColor?.array.slice();
            if (inst && !geo.boundingSphere) geo.computeBoundingSphere();
            for (let i = 0; i < total; i += inst ? 1 : 3) {
                if (inst) point.fromArray(matrices, i * 16 + 12);
                else point.fromBufferAttribute(pos, source ? source[i] : i);
                const id = Math.floor(point.x / 64) * 65536 + Math.floor(point.z / 64);
                let cell = cells.get(id);
                if (!cell) {
                    cell = { box: new T.Box3(), ids: [], visible: null };
                    cells.set(id, cell);
                }
                if (inst) {
                    cell.ids.push(i);
                    cell.box.expandByPoint(point);
                } else for (let j = i; j < i + 3; j++) {
                    const k = source ? source[j] : j;
                    cell.ids.push(k);
                    cell.box.expandByPoint(point.fromBufferAttribute(pos, k));
                }
            }
            // Road posts are translated and rotated, with no instance scale.
            const pad = inst ? geo.boundingSphere.radius + geo.boundingSphere.center.length() : .1;
            for (const cell of cells.values()) cell.box.expandByScalar(pad);
            if (!inst) {
                const Index = pos.count < 65535 ? Uint16Array : Uint32Array;
                geo.setIndex(new T.BufferAttribute(new Index(total), 1).setUsage(T.DynamicDrawUsage));
            }
            batches.push({ mesh, cells: Array.from(cells.values()), matrices, colours });
        }
        /* The cell test only runs again after the camera moved 3 m, turned about 1 degree or the shadow window moved
           4 m; in between the cells are tested with a 24 m margin, so nothing pops in at the edge of the picture. */
        const lastPos = new T.Vector3(), lastTarget = new T.Vector3(), lastQuat = new T.Quaternion(), grown = new T.Box3();
        let primed = false, lastFov = 0;
        const PAD = 24;
        const select = (camera, sun) => {
            if (primed && lastFov === camera.fov && camera.position.distanceToSquared(lastPos) < 9 && Math.abs(camera.quaternion.dot(lastQuat)) > 0.99985
                && sun.target.position.distanceToSquared(lastTarget) < 16) return;
            primed = true; lastFov = camera.fov;
            lastPos.copy(camera.position); lastQuat.copy(camera.quaternion); lastTarget.copy(sun.target.position);
            view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            let shadow = null;
            if (sun.castShadow) {
                sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
                sun.shadow.updateMatrices(sun);
                shadow = sun.shadow.getFrustum();
            }
            for (const { mesh, cells, matrices, colours } of batches) {
                let changed = false;
                for (const cell of cells) {
                    grown.copy(cell.box).expandByScalar(PAD);
                    const visible = view.intersectsBox(grown) ||
                        !!(mesh.castShadow && shadow && shadow.intersectsBox(grown));
                    if (visible !== cell.visible) { cell.visible = visible; changed = true; }
                }
                if (!changed) continue;
                let count = 0;
                for (const cell of cells) {
                    if (!cell.visible) continue;
                    if (matrices) {
                        for (const i of cell.ids) {
                            mesh.instanceMatrix.array.set(matrices.subarray(i * 16, i * 16 + 16), count * 16);
                            if (colours) mesh.instanceColor.array.set(colours.subarray(i * 3, i * 3 + 3), count * 3);
                            count++;
                        }
                    } else {
                        mesh.geometry.index.array.set(cell.ids, count);
                        count += cell.ids.length;
                    }
                }
                mesh.visible = count > 0;
                if (matrices) {
                    mesh.count = count;
                    mesh.instanceMatrix.needsUpdate = true;
                    if (colours) mesh.instanceColor.needsUpdate = true;
                } else {
                    mesh.geometry.setDrawRange(0, count);
                    mesh.geometry.index.needsUpdate = true;
                }
            }
        };
        select.reset = () => { primed = false; };
        return select;
    }

    AD.createRenderer3D = function (canvas, settings, t) {
        const T = window.AuraDriftThree;
        if (!T || !T.WebGLRenderer || !AD.LOOK || !AD.assets || typeof AD.createActors !== 'function' || typeof AD.createCarRig !== 'function'
            || typeof AD.buildEnvMap !== 'function' || typeof AD.createGarage !== 'function') return null;
        const hasPost = typeof AD.createPost === 'function';
        let renderer;
        try {
            // The garage goes straight to the canvas, without the race postprocessing pass.
            const antialias = !hasPost || settings?.quality === 'high' || settings?.quality === 'ultra';
            renderer = new T.WebGLRenderer({ canvas, antialias, alpha: false, powerPreference: 'high-performance', stencil: false });
        } catch (_) { return null; }
        try {
            const ctx = renderer.getContext();
            const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
            const name = dbg ? String(ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
            if (SOFTWARE.test(name) && (!settings || settings.quality === 'auto')) {
                renderer.dispose();
                renderer.forceContextLoss();
                return null;
            }
        } catch (_) { /* keep going: the probe is optional */ }

        patchFog(T);
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.NeutralToneMapping;
        renderer.shadowMap.type = T.PCFShadowMap;
        renderer.info.autoReset = false;
        renderer.setClearColor(0x0b1018, 1);

        const scene = new T.Scene();
        const camera = new T.PerspectiveCamera(60, 16 / 9, 0.3, 5000);
        const hemi = new T.HemisphereLight(0xffffff, 0x444444, 1);
        const sun = new T.DirectionalLight(0xffffff, 3);
        scene.add(hemi, sun, sun.target);
        let lightPool = [];
        scene.userData.lightPool = lightPool;
        const pmrem = new T.PMREMGenerator(renderer);
        const sunDir = new T.Vector3(0, 1, 0);

        let tier = 'high', glq = AD.QUALITY.high.gl;
        let size = { w: 960, h: 540, dpr: 1 };
        let applied = { w: 0, h: 0, dpr: 0 };
        let look = AD.LOOK.alpine, track = null, race = null, lost = false, disposed = false, held = true, needsPresent = false;
        let sizeDirty = false, tierDirty = false, lastPose = null, inShowcase = false;
        let env = null, envKey = '', wetness = 0, time = 0, gen = 0;
        let baseSunPower = 3, baseEnv = 1, wxDim = 0, wxGlare = 0;
        const baseSunCol = new T.Color(0xffffff), baseFogCol = new T.Color(0xd9c8b4), flashCol = new T.Color('#bcd8ff');
        let actors = null, carLights = null, terrain = null, road = null, sky = null, props = null, envFx = null, fx = null, fallback = null;
        let post = null, realPost = null, petDecor = null, landmarks = null, spider = null, zombie = null, roadside = null, flora = null, floraPack = null, heroes = null, shows = [];
        let shadowMode = '', discoCount = 0, ambient = null, selectTrack = null, compiling = null, biomeReady = null, raceTone = T.ACESFilmicToneMapping;

        const garage = AD.createGarage({ T: T, renderer: renderer, pmrem: pmrem, size: () => size, gl: () => glq, time: () => time });
        AD.assets.acquire();
        AD.assets.loadCore().then(() => { if (!disposed) garage.refresh(true); });

        function eachMaterial(fn) {
            const seen = new Set();
            scene.traverse(o => {
                const list = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
                for (const m of list) if (!seen.has(m)) { seen.add(m); fn(m); }
            });
        }

        /* The environment is built once per biome. A tier change must not rebuild the
           PMREM chain: that costs the GPU a long moment, and it happens in the middle
           of a race when the governor follows the frame times of a drifting car. */
        function setEnv(l, key) {
            if (envKey === key && env) return;
            if (env) env.dispose();
            env = AD.buildEnvMap(T, pmrem, l, glq.envSize, key);
            envKey = key;
            scene.environment = env.texture;
            scene.environmentIntensity = l.env;
        }

        /* ---- quality ---------------------------------------------------- */
        function applySun() {
            const want = glq.shadows ? 'pcf' : 'off';
            if (want !== shadowMode) {
                shadowMode = want;
                renderer.shadowMap.enabled = !!glq.shadows;
                eachMaterial(m => { m.needsUpdate = true; });
            }
            sun.castShadow = !!glq.shadows;
            selectTrack?.reset?.();
            if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
            if (glq.shadows) {
                const box = glq.shadowBox;
                sun.shadow.mapSize.set(glq.shadows, glq.shadows);
                const sc = sun.shadow.camera;
                sc.left = -box / 2; sc.right = box / 2; sc.top = box / 2; sc.bottom = -box / 2;
                sc.near = 1; sc.far = 900;
                sc.updateProjectionMatrix();
                sun.shadow.bias = -0.0003;
                sun.shadow.normalBias = 0.12;
                sun.shadow.radius = 2;
            }
        }
        function applyPool() {
            for (const l of lightPool) { l.removeFromParent(); l.dispose && l.dispose(); }
            lightPool = [];
            for (let i = 0; i < glq.lights; i++) {
                const l = new T.PointLight(0xffffff, 0, 30, 2);
                lightPool.push(l);
                scene.add(l);
            }
            scene.userData.lightPool = lightPool;
        }
        function applySize() {
            const dpr = Math.min(size.dpr, glq.dpr);
            /* Every reallocation of the drawing buffer empties it, and the frame after it has
               to paint again. The canvas is sized by the stylesheet (absolute, inset 0), so
               the size is only handed over when it really changed - an inline pixel size on
               the canvas would make the window content overflow and feed the resize loop.
               The reallocation itself waits for commitSize(): the buffer only exists between
               the reallocation and the next picture, and the browser shows the empty canvas
               until the GPU hands that picture over. */
            if (dpr !== applied.dpr || size.w !== applied.w || size.h !== applied.h) {
                applied = { w: size.w, h: size.h, dpr: dpr };
                sizeDirty = true;
            }
            camera.aspect = size.w / size.h;
            camera.updateProjectionMatrix();
        }

        /* Hands the new size over to the drawing buffer, right before the picture that
           fills it. Everything that costs time (shadow map, light pool, environment,
           composer, the program compiles of a new tier) has to run before this point:
           the empty canvas stands on the screen for the whole rebuild, and on a slow
           GPU that rebuild is a full second of black play field. */
        function commitSize() {
            if (!sizeDirty) return;
            sizeDirty = false;
            /* The composer draws into a target of its own, so it has to follow the tier:
               with the old resolution the picture comes in the wrong scale. */
            if (realPost) realPost.resize(applied.w, applied.h, applied.dpr);
            renderer.setPixelRatio(applied.dpr);
            renderer.setSize(applied.w, applied.h, false);
            needsPresent = true;
        }

        /* A new tier changes the programs of the scene (the count of the point lights,
           the materials of the car). Compiling them while the canvas still holds the
           old picture keeps the play field on the screen; compiling them after the
           reallocation would hold the empty canvas there for the whole compile. */
        function warmUp() {
            try {
                const show = inShowcase ? garage.show : null;
                if (show) renderer.render(show.scene, show.cam);
                else if (!(realPost && realPost.enabled && realPost.render(0, race, lastPose, false))) renderer.render(scene, camera);
            } catch (_) { /* the next frame draws the same view anyway */ }
        }

        /* A reallocated drawing buffer is empty, and the browser composites the empty canvas
           until the GPU hands over the new frame. That gap is the black play field: it lasts
           as long as the GPU needs for one frame, which on a slow GPU is a full second.
           Waiting for the frame here closes the gap - the wait costs exactly the work the
           player would have seen as black anyway, and the view is never empty. */
        function presentNow() {
            if (!needsPresent) return;
            needsPresent = false;
            try { renderer.getContext().finish(); } catch (_) { /* the frame is drawn either way */ }
        }

        /* ---- look --------------------------------------------------------- */
        function toneFor(l) {
            const want = l.tone || 'aces';
            return want === 'aces' ? T.ACESFilmicToneMapping : want === 'neutral' ? T.NeutralToneMapping : T.AgXToneMapping;
        }
        function applyLook(l, biomeKey) {
            look = l;
            const d = AD.sunDirection(l, AD.SUN_MIN_EL);
            sunDir.set(d[0], d[1], d[2]);
            baseSunCol.set(l.sun); baseFogCol.set(l.fog);
            baseSunPower = l.sunPower; baseEnv = l.env;
            wxDim = 0; wxGlare = 0;
            sun.color.copy(baseSunCol);
            sun.intensity = baseSunPower;
            hemi.color.set(l.hemiSky);
            hemi.groundColor.set(l.hemiGround);
            hemi.intensity = l.hemi * (l.night ? 1.0 : 0.6);
            raceTone = toneFor(l);
            renderer.toneMapping = raceTone;
            renderer.toneMappingExposure = l.exposure;
            scene.fog = new T.Fog(l.fog, l.fogFar * l.fogNear, l.fogFar);
            scene.background = new T.Color(l.skyHorizon);
            setEnv(l, biomeKey);
        }

        function makeFallback() {
            const grp = new T.Group();
            grp.name = 'stand-in';
            const tex = groundTexture(T, renderer);
            tex.repeat.set(500, 500);
            const gmat = new T.MeshStandardMaterial({ map: tex, color: new T.Color(look.ground).multiplyScalar(look.night ? 1.7 : 1), roughness: 0.92, metalness: 0 });
            const ground = new T.Mesh(new T.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), gmat);
            ground.receiveShadow = true;
            const b = track && track.bounds;
            if (b) ground.position.set((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2);
            grp.add(ground);
            const domeMat = AD.skyMaterial(T, look, 1, track ? track.biomeId : 'alpine');
            const dome = new T.Mesh(new T.SphereGeometry(2500, 32, 20), domeMat);
            dome.frustumCulled = false;
            dome.renderOrder = -10;
            grp.add(dome);
            scene.add(grp);
            return { group: grp, ground: ground, dome: dome, dispose() {
                grp.removeFromParent();
                tex.dispose(); gmat.dispose(); ground.geometry.dispose(); dome.geometry.dispose(); domeMat.dispose();
            } };
        }

        /* ---- per-track objects ------------------------------------------- */
        function stop(mod) { if (mod && typeof mod.dispose === 'function') { try { mod.dispose(); } catch (_) { /* partial module */ } } }
        function disposeTrack() {
            selectTrack = null;
            stop(ambient); ambient = null;
            stop(actors); stop(carLights); stop(terrain); stop(road); stop(sky); stop(props); stop(envFx); stop(fx); stop(fallback); stop(petDecor); stop(landmarks); stop(spider); stop(zombie); stop(roadside); stop(flora); stop(floraPack); stop(heroes);
            for (const m of [terrain, road]) if (m && m.group) m.group.removeFromParent();
            actors = carLights = terrain = road = sky = props = envFx = fx = fallback = petDecor = landmarks = spider = zombie = roadside = flora = floraPack = heroes = null;
            wetness = 0; discoCount = 0;
        }
        function buildTrack() {
            disposeTrack();
            if (!track) return;
            const id = track.biomeId;
            look = AD.LOOK[id] || AD.LOOK.alpine;
            applyLook(look, id);
            if (typeof AD.createTerrain === 'function') {
                terrain = AD.createTerrain(T, track, look, glq);
                if (terrain && terrain.group) scene.add(terrain.group);
            }
            if (typeof AD.createSky === 'function') sky = AD.createSky(T, scene, look, glq, track);
            if (typeof AD.createAmbient === 'function') ambient = AD.createAmbient(T, scene, track, look, () => glq);
            if (typeof AD.createRoad === 'function') {
                road = AD.createRoad(T, track, look, glq, sky?.horizon);
                if (road && road.group) scene.add(road.group);
            }
            selectTrack = trackVisibility(T, road, terrain);
            if (typeof AD.createProps === 'function') props = AD.createProps(T, scene, track, id, glq, t || (k => k));
            if (typeof AD.createEnvFx === 'function') envFx = AD.createEnvFx(T, scene, track, look, glq, props && props.placements);
            if (typeof AD.createFlora === 'function') flora = AD.createFlora(T, scene, track, id, glq, t || (k => k), props && props.placements);
            if (typeof AD.createFloraPack === 'function') floraPack = AD.createFloraPack(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createHeroes === 'function') heroes = AD.createHeroes(T, scene, track, glq);
            if (typeof AD.createPetDecor === 'function') petDecor = AD.createPetDecor(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createLandmarks === 'function') landmarks = AD.createLandmarks(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createSpider === 'function') spider = AD.createSpider(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createZombieView === 'function') zombie = AD.createZombieView(T, scene, track, glq);
            if (AD.createRoadsideShow) roadside = AD.createRoadsideShow(T, scene, shows, terrain?.group);
            if (!terrain && !sky) fallback = makeFallback();
            actors = AD.createActors(T, scene, glq);
            actors.setRace(race);
            AD.fxExhausts = slot => (actors ? actors.carExhausts(slot) : null);
            AD.fxLamps = slot => (actors ? actors.carLamps(slot) : null);
            if (typeof AD.createCarLights === 'function') carLights = AD.createCarLights(T, scene, glq, camera, look);
            if (typeof AD.createFx === 'function') fx = AD.createFx(T, scene, glq);
            const mine = ++gen;
            biomeReady = AD.assets.loadBiome(id).then(() => {
                if (mine === gen && props && typeof props.rebuild === 'function') {
                    props.rebuild();
                    if (envFx && typeof envFx.rebuild === 'function') envFx.rebuild(props.placements);
                    if (flora && typeof flora.rebuild === 'function') flora.rebuild(props.placements);
                }
            });
        }

        /* ---- camera and sun ----------------------------------------------- */
        function applyPose(pose) {
            camera.position.set(pose.eye[0], pose.eye[1], pose.eye[2]);
            const b = AD.cameraBasis(pose);
            camera.up.set(b.up[0], b.up[1], b.up[2]);
            camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
            if (camera.fov !== pose.fov) { camera.fov = pose.fov; camera.updateProjectionMatrix(); }
            camera.updateMatrixWorld();
        }
        function followSun(x, y, z) {
            const d = sunDir;
            const dist = 420;
            if (!glq.shadows) { sun.target.position.set(x, y, z); sun.position.set(x + d.x * dist, y + d.y * dist, z + d.z * dist); return; }
            /* Snap the shadow window to whole shadow texels so the shadows do not shimmer. */
            let rx = d.z, rz = -d.x;
            const rl = Math.hypot(rx, rz) || 1;
            rx /= rl; rz /= rl;
            const ux = d.y * rz, uy = d.z * rx - d.x * rz, uz = -d.y * rx;
            const texel = glq.shadowBox / glq.shadows;
            const px = Math.round((x * rx + z * rz) / texel) * texel;
            const py = Math.round((x * ux + y * uy + z * uz) / texel) * texel;
            const pd = x * d.x + y * d.y + z * d.z;
            const tx = rx * px + ux * py + d.x * pd, ty = uy * py + d.y * pd, tz = rz * px + uz * py + d.z * pd;
            sun.target.position.set(tx, ty, tz);
            sun.position.set(tx + d.x * dist, ty + d.y * dist, tz + d.z * dist);
        }

        /* ---- the interface ------------------------------------------------ */
        const carHalf = i => {
            const p = actors && actors.carPoints(i);
            return p ? Math.hypot(p.nose[0] - p.car[0], p.nose[2] - p.car[2]) : 2.2;
        };
        const carLamps = i => (actors && actors.carLamps ? actors.carLamps(i) : null);
        const projectVec = new T.Vector3();
        function projectX(p) {
            projectVec.set(p[0], p[1], p[2]).project(camera);
            return projectVec.x;
        }

        realPost = hasPost ? AD.createPost(T, renderer, scene, camera, glq) : null;
        const postApi = {
            get available() { return realPost ? !!realPost.available : false; },
            get enabled() { return realPost ? !!realPost.enabled : false; },
            setQuality(x) { if (realPost) realPost.setQuality(typeof x === 'string' ? (AD.QUALITY[x] || AD.QUALITY.high).gl : x); },
            setBiome(id) { if (realPost) realPost.setBiome(id); },
            resize(w, h, dpr) { if (realPost) realPost.resize(w, h, Math.min(dpr, glq.dpr)); },
            compileTarget() { return realPost && realPost.enabled && realPost.compileTarget ? realPost.compileTarget() : null; },
            impulse(kind, amount) { if (realPost && realPost.impulse) realPost.impulse(kind, amount); },
            setHoles(list) { if (realPost && realPost.setHoles) realPost.setHoles(list); },
            render(r, dt, reduced, pose) { return realPost ? realPost.render(dt, r, pose, reduced) : false; },
            stats() { return realPost ? realPost.stats() : noopPost().stats(); },
            dispose() { /* owned by the renderer */ }
        };
        post = postApi;

        function onLost(event) {
            event.preventDefault();
            lost = true;
            if (api.onContextLost) api.onContextLost();
        }
        function onRestored() {
            lost = false;
            env = null; envKey = '';
            if (realPost && realPost.restore) realPost.restore();
            garage.restore();
            if (track) buildTrack();
            if (api.onContextRestored) api.onContextRestored();
        }
        canvas.addEventListener('webglcontextlost', onLost, false);
        canvas.addEventListener('webglcontextrestored', onRestored, false);

        const api = {
            kind: 'three',
            post: postApi,
            lightPool: () => lightPool,
            scene: scene, camera: camera,
            resize(w, h, dpr) {
                size = { w: Math.max(320, Math.round(w)), h: Math.max(240, Math.round(h)), dpr: dpr || 1 };
                applySize();
            },
            setQuality(name) {
                if (!AD.QUALITY[name]) return;
                tier = name;
                glq = AD.QUALITY[name].gl;
                /* The order matters: everything that costs GPU time runs before the
                   drawing buffer is reallocated. The reallocation empties the canvas,
                   and the browser shows the empty canvas until the new picture is
                   there - the shorter that gap is, the shorter the black play field.
                   The programs of the new tier are compiled in warmUp(). */
                applySun();
                applyPool();
                setEnv(look, track ? track.biomeId : 'alpine');
                if (actors) actors.setQuality(glq);
                road?.setQuality?.(glq);
                terrain?.setQuality?.(glq);
                if (fx && fx.setQuality) fx.setQuality(glq);
                if (props && props.setQuality) props.setQuality(glq);
                if (envFx && envFx.setQuality) envFx.setQuality(glq);
                if (flora && flora.setQuality) flora.setQuality(glq);
                if (floraPack && floraPack.setQuality) floraPack.setQuality(glq);
                if (heroes) heroes.setQuality(glq);
                if (petDecor) petDecor.setQuality(glq);
                if (landmarks) landmarks.setQuality(glq);
                if (spider) spider.setQuality(glq);
                if (zombie) zombie.setQuality(glq);
                if (carLights) carLights.setQuality(glq);
                garage.setGl(glq);
                if (realPost) realPost.setQuality(glq);
                applySize();
                tierDirty = true;
            },
            get grandstands() { return props?.grandstands; },
            setTrack(next, r, sidelines) {
                track = next; race = r || race; shows = sidelines || AD.roadsideScenes?.(track, 0) || [];
                buildTrack();
                applySun();
            },
            /* The scene of the race, drawn before the race starts. The first picture of a new
               scene compiles the programs of its materials and uploads their textures - on a
               slow GPU that is a full second, and in the first race frame it would freeze the
               picture right in the middle of the intro swing. */
            warmScene(r, pose, reduced) {
                if (lost || disposed) return;
                race = r;
                lastPose = pose;
                inShowcase = false;
                /* The textures of the detailed plants go to the GPU now, not in the frame where a
                   plant materialises in front of the driver. */
                if (floraPack && typeof floraPack.warmTextures === 'function') floraPack.warmTextures(renderer);
                heroes?.warmTextures(renderer);
                try { api.render(r, pose, 0, !!reduced); } catch (_) { /* the first race frame draws the same view */ }
                /* Every program of the scene, also those of the parts that are out of view or empty right now
                   (particles, skid marks, the shadow variants of the props): compiled in parallel, awaited by sceneReady(). */
                try {
                    /* compile() only walks the visible objects: the plants, the spider and the other parts that stay hidden until the
                       driver comes close would link their programs (a full frame each) in the middle of the race. */
                    const go = () => {
                        const hidden = [];
                        scene.traverse(o => { if (!o.visible && !o.isLight && (o.isMesh || o.isGroup || o.isPoints || o.isLine)) { hidden.push(o); o.visible = true; } });
                        const rt = post && post.compileTarget ? post.compileTarget() : null, prevRt = renderer.getRenderTarget();
                        if (rt) renderer.setRenderTarget(rt);
                        /* Synchronous on purpose: compileAsync polls the programs, and a program that applySun replaced meanwhile makes that poll hit a deleted object (GL_INVALID_VALUE glGetProgramiv). */
                        try { renderer.compile(scene, camera); settle(); return null; }
                        finally { for (const o of hidden) o.visible = false; if (rt) renderer.setRenderTarget(prevRt); }
                    };
                    /* Once the models are in: one real picture of everything at once, into the target of the post chain. That also
                       links the shadow and depth variants, which compile() never touches. */
                    const LATE = /^(actors$|flora-pack|hero-props|pet-decor|landmarks|spider|zombie)/;
                    /* A program whose link is still pending when it is replaced or deleted makes the driver complain (GL_INVALID_VALUE glGetProgramiv):
                       asking for the link status of every program here waits for the links to finish while the loading view is up. */
                    const settle = () => { try { const gl = renderer.getContext(); for (const p of renderer.info.programs || []) if (p && p.program) gl.getProgramParameter(p.program, gl.LINK_STATUS); } catch (_) { /* best effort */ } };
                    const drawAll = () => {
                        const hidden = [], unculled = [];
                        for (const c of scene.children) if (LATE.test(c.name || '')) c.traverse(o => { if (!o.visible && (o.isMesh || o.isGroup)) { hidden.push(o); o.visible = true; } if (o.isMesh && o.castShadow && o.frustumCulled) { unculled.push(o); o.frustumCulled = false; } });
                        const rt = post && post.compileTarget ? post.compileTarget() : null, prevRt = renderer.getRenderTarget();
                        try { if (rt) renderer.setRenderTarget(rt); renderer.render(scene, camera); } catch (_) { /* the race frame does it */ }
                        finally { for (const o of hidden) o.visible = false; for (const o of unculled) o.frustumCulled = true; renderer.setRenderTarget(prevRt); settle(); }
                    };
                    const late = [floraPack, heroes, petDecor, landmarks, spider, zombie].filter(p => p && p.ready), gen = track;
                    compiling = late.length
                        ? Promise.all([go(), Promise.allSettled(late.map(p => p.ready)).then(() => (disposed || gen !== track ? null : (drawAll(), go()))).catch(() => null)])
                        : go();
                } catch (_) { compiling = null; }
            },
            /* Resolves when the models of the scene have arrived. The detailed plants are fetched
               in the background; until they are there the roadside stands empty. */
            sceneReady(onPart) {
                /* the photographic ground layers and the detailed plants; bounded by the caller's deadline */
                /* Also every other surface picture asked for while the scene was built (tower facades, paving, foliage
                   cards): decoded and uploaded here, else towers stand without windows in the first seconds. */
                const surfaces = AD.surfaces && AD.surfaces.settled ? Promise.resolve(biomeReady).catch(() => null).then(() => AD.surfaces.settled()).then(() => {
                    if (disposed || lost) return;
                    for (const tex of AD.surfaces.textures()) { try { renderer.initTexture(tex); } catch (_) { /* the first frame that shows it uploads it */ } }
                }) : null;
                const parts = [floraPack && floraPack.ready, heroes && heroes.ready, petDecor && petDecor.ready, landmarks && landmarks.ready, spider && spider.ready, zombie && zombie.ready, terrain && terrain.ready, road && road.ready, biomeReady && biomeReady.catch(() => null), surfaces, compiling].filter(Boolean);
                let done = 0;
                const arrived = () => { if (onPart) onPart(++done, parts.length); };
                return parts.length ? Promise.all(parts.map(part => Promise.resolve(part).finally(arrived))) : null;
            },
            setShowcase(cfg) { garage.configure(cfg); },
            orbitShowcase(delta) { garage.orbit(delta); },
            honkShowcase() { garage.honk(); },
            showcase(dt, reduced) {
                if (lost || disposed) return;
                time += dt;
                inShowcase = true;
                if (tierDirty) { tierDirty = false; warmUp(); }
                commitSize();
                garage.draw(dt, reduced);
                presentNow();
            },
            render(r, pose, dt, reduced) {
                if (lost) throw new Error('webgl context lost');
                race = r;
                lastPose = pose;
                inShowcase = false;
                time += dt;
                applyPose(pose);
                const v = r.cars[0].v;
                if (!track || track !== r.track) {
                    track = r.track; shows = AD.roadsideScenes?.(track, 0) || [];
                    buildTrack(); applySun();
                }
                actors.update(r, dt, pose, reduced);
                if (carLights) carLights.update(r, carHalf, carLamps);
                if (fallback) { fallback.dome.position.copy(camera.position); }
                if (sky && sky.update) {
                    sky.setReduced?.(reduced);
                    sky.update(dt, pose, r.conditions ? r.conditions.state : null);
                }
                if (ambient) ambient.update(reduced ? 0 : dt, camera, reduced ? 0 : time);
                if (props && props.update) {
                    props.setReduced?.(reduced);
                    props.update(pose, r);
                }
                if (flora && flora.update) {
                    flora.setReduced?.(reduced);
                    flora.update(pose, r);
                }
                if (envFx && envFx.update) {
                    envFx.setReduced?.(reduced);
                    envFx.update(dt, pose, r, wetness);
                }
                if (petDecor) petDecor.update(pose, r, dt, reduced);
                if (landmarks) landmarks.update(pose, r, dt, reduced);
                if (floraPack) floraPack.update(pose, r, dt, reduced);
                if (heroes) heroes.update(pose, r, dt, reduced);
                if (spider) spider.update(pose, r, dt, reduced);
                if (zombie) zombie.update(pose, r, dt, reduced);
                if (roadside) roadside.update(pose.eye, reduced ? 0 : r.time);
                if (fx && fx.setReducedMotion) fx.setReducedMotion(reduced);
                if (fx && fx.update) fx.update(dt, pose);
                const cond = r.conditions && r.conditions.state;
                const wxVal = (k, inten) => (k === 'rain' || k === 'snow' || k === 'fog' || k === 'mist' || k === 'haze') ? inten : 0;
                const wxInten = cond ? clamp(cond.intensity, 0, 1) : 0;
                const wxFade = cond && cond.blend !== undefined ? clamp(cond.blend, 0, 1) : 1;
                const wxDimT = cond ? wxVal(cond.kind, wxInten) * wxFade + (cond.prevKind && wxFade < 1 ? wxVal(cond.prevKind, wxInten) * (1 - wxFade) : 0) : 0;
                const wxGlareT = cond && cond.kind === 'glare' ? wxInten * wxFade : 0;
                const wxRate = dt > 0 ? 1 - Math.exp(-1.4 * dt) : 1;
                wxDim += (wxDimT - wxDim) * wxRate;
                wxGlare += (wxGlareT - wxGlare) * wxRate;
                const wxFlash = cond ? clamp(cond.flash || 0, 0, 1.1) * (reduced ? 0.35 : 1) : 0;
                sun.intensity = baseSunPower * (1 - wxDim * (look.night ? 0.32 : 0.48)) * (1 + wxGlare * 0.14) + wxFlash * 2.2;
                sun.color.copy(baseSunCol).lerp(baseFogCol, wxDim * 0.35).lerp(flashCol, clamp(wxFlash * 0.7, 0, 1));
                scene.environmentIntensity = baseEnv * (1 - wxDim * 0.25) + wxFlash * 0.45;
                const surfaceWetness = cond ? cond.wetness : 0;
                const wetTarget = clamp(look.wet * 0.5 + surfaceWetness, 0, 1);
                if (Math.abs(wetTarget - wetness) > 0.002) {
                    wetness += (wetTarget - wetness) * (1 - Math.exp(-0.8 * dt));
                    if (terrain && terrain.setWetness) terrain.setWetness(wetness);
                }
                if (road && road.setWetness) road.setWetness(wetness, surfaceWetness);
                road?.updateSurfacePrints?.(r, reduced);
                followSun(v.x, (v.roadZ || 0) + v.z, v.y);
                selectTrack?.(camera, sun);
                renderer.toneMapping = raceTone;
                renderer.toneMappingExposure = look.exposure;
                /* The programs of a new tier are compiled while the canvas still holds
                   the old picture. The drawing buffer is reallocated after that, in the
                   draw that fills it again - so the empty canvas is on screen for that
                   one picture and not for the whole rebuild. */
                if (tierDirty) { tierDirty = false; warmUp(); }
                commitSize();
                renderer.info.reset();
                if (!(realPost && realPost.enabled && realPost.render(dt, r, pose, reduced))) renderer.render(scene, camera);
                presentNow();
            },
            event(evt) {
                if (actors) actors.event(evt, race);
                if (fx && fx.event) fx.event(evt, race);
                if (evt.type === 'disco_on' || evt.type === 'disco_off') {
                    discoCount = Math.max(0, discoCount + (evt.type === 'disco_on' ? 1 : -1));
                    const skyApi = scene.userData.agdriftSky;
                    if (skyApi && skyApi.setDisco) skyApi.setDisco(discoCount > 0);
                }
                if (realPost && evt.type && realPost.impulse) {
                    if (evt.car === 0) {
                        if (evt.type === 'boost_pad' || evt.type === 'trampoline_bounce') realPost.impulse('boost', 1);
                        else if (evt.type === 'turbo_burst') { realPost.impulse('boost', 1); realPost.impulse('impact', 0.18); }
                        else if (evt.type === 'overdrive_on') { realPost.impulse('boost', 0.9); realPost.impulse('impact', 0.25); }
                        else if (evt.type === 'near_miss') realPost.impulse('impact', 0.22);
                        else if (evt.type === 'landing' && evt.quality === 'crash') realPost.impulse('impact', 1);
                        else if (evt.type === 'hit' || evt.type === 'shrink_hit') realPost.impulse('impact', evt.heavy ? 1 : 0.55);
                        else if ((evt.type === 'wall_hit' || evt.type === 'car_hit') && evt.heavy) realPost.impulse('impact', 0.55);
                    } else if (evt.type === 'anvil_land' && lastPose) {
                        const d = Math.hypot(evt.x - lastPose.simX, evt.y - lastPose.simY);
                        if (d < 45) realPost.impulse('impact', 0.65 * (1 - d / 45));
                    }
                }
            },
            emit(r, dt) { if (fx && fx.emit) fx.emit(r, dt); },
            stats() {
                const info = renderer.info;
                const pts = actors ? actors.carPoints(0) : null;
                let projection = null;
                if (pts) projection = { carX: projectX(pts.car), noseX: projectX(pts.nose), tailX: projectX(pts.tail) };
                const fxs = fx && fx.stats ? fx.stats() : null, ps = props && props.stats ? props.stats() : null;
                const ts = terrain && terrain.stats ? terrain.stats() : null;
                return {
                    kind: 'three', calls: info.render.calls, triangles: info.render.triangles,
                    geometries: info.memory.geometries, textures: info.memory.textures,
                    particles: fxs ? fxs.particles || 0 : 0, ripples: fxs ? fxs.ripples || 0 : 0, rippleTotal: fxs ? fxs.rippleTotal || 0 : 0, aura: fxs ? fxs.aura || 0 : 0, props: ps ? ps.props || 0 : 0,
                    standIns: AD.assets.stats().standIns + (ps && ps.standIns ? ps.standIns : 0),
                    wetness: wetness, chunks: ts ? ts.chunks || 0 : 0, projection: projection, tier: tier,
                    petDecor: petDecor ? petDecor.stats() : null,
                    flora: flora ? flora.stats() : null,
                    floraPack: floraPack ? floraPack.stats() : null, heroes: heroes ? heroes.stats() : null,
                    landmarks: landmarks ? landmarks.stats() : null, spider: spider ? spider.stats() : null, zombie: zombie ? zombie.stats() : null
                };
            },
            /* Draw-call accounting for tuning: visible meshes per scene child, main pass and shadow pass. */
            breakdown() {
                const frustum = new T.Frustum(), mat = new T.Matrix4(), sphere = new T.Sphere();
                mat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
                frustum.setFromProjectionMatrix(mat);
                const box = glq.shadows ? glq.shadowBox * 0.75 : 0, cx = sun.target.position.x, cz = sun.target.position.z;
                const out = {};
                const add = (key, main, shadow, tris) => {
                    const e = out[key] || (out[key] = { main: 0, shadow: 0, tris: 0, meshes: 0 });
                    e.main += main; e.shadow += shadow; e.tris += tris; e.meshes++;
                };
                const visit = (o, key, depth) => {
                    if (!o.visible) return;
                    if ((o.isMesh || o.isPoints || o.isLine) && o.geometry) {
                        const g = o.geometry, n = Array.isArray(o.material) ? (g.groups.length || 1) : 1;
                        let seen = true, near = true;
                        if (o.frustumCulled) {
                            if (!g.boundingSphere) g.computeBoundingSphere();
                            sphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
                            seen = frustum.intersectsSphere(sphere);
                            near = Math.abs(sphere.center.x - cx) < box + sphere.radius && Math.abs(sphere.center.z - cz) < box + sphere.radius;
                        }
                        const idx = g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
                        const tris = (o.isInstancedMesh ? o.count : 1) * idx / 3;
                        add(key.indexOf('stage') > 0 ? key + '|' + (o.parent && o.parent.name) + '|' + o.name + (o.isInstancedMesh ? ':I' + o.count : '') : key, seen ? n : 0, o.castShadow && glq.shadows && near ? n : 0, tris * (seen ? 1 : 0));
                    }
                    for (const c of o.children) visit(c, depth <= 2 && key.indexOf('stage') > 0 || depth === 1 ? key + '/' + (c.name || (c.isMesh ? 'mesh:' + (c.material && c.material.name || '') : c.type)) : key, depth + 1);
                };
                scene.children.forEach((c, i) => visit(c, c.name || ((c.isLight ? 'light:' : '') + c.type + '#' + i), 1));
                return out;
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                canvas.removeEventListener('webglcontextlost', onLost, false);
                canvas.removeEventListener('webglcontextrestored', onRestored, false);
                disposeTrack();
                garage.dispose();
                stop(realPost);
                if (env) env.dispose();
                for (const l of lightPool) l.removeFromParent();
                pmrem.dispose();
                if (sun.shadow.map) sun.shadow.map.dispose();
                renderer.dispose();
                renderer.forceContextLoss();
                if (held) { held = false; AD.assets.release(); }
            }
        };
        applySize();
        applySun();
        applyPool();
        applyLook(AD.LOOK.alpine, 'alpine');
        return api;
    };
})();

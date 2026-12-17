/* Aura Drift - 3D renderer orchestrator (three.js).
 *
 * Owns the WebGL renderer, camera, lights, image based light, the per-track module set and the
 * garage showcase. World modules (terrain, road, sky, props, fx, post) are optional and guarded
 * with typeof checks, so each lands independently; without terrain/sky a flat lit ground and a
 * gradient dome stand in. Three space is [x, up, y_sim].
 * Interface: section 1.5 "Renderer interface". The shell swaps to the 2D renderer when
 * onContextLost fires or a frame throws, and back after onContextRestored. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const SOFTWARE = /swiftshader|llvmpipe|software/i;
    const SKY_VERT = 'varying vec3 vDir;\nvoid main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const SKY_FRAG = [
        'uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uFog; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uBoost;',
        'uniform vec3 uAccentA; uniform vec3 uAccentB; uniform float uNeonStr; uniform float uAuroraStr; uniform float uBandStr;',
        'varying vec3 vDir;',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  float az = atan(d.z, d.x);',
        '  vec3 col = h >= 0.0 ? mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHorizon, uGround, smoothstep(0.0, 0.3, -h));',
        '  col = mix(col, uFog, exp(-abs(h) * 16.0) * 0.8);',
        '  col += uAccentA * (0.5 + 0.5 * sin(az * 3.0)) * smoothstep(0.04, 0.55, h) * (1.0 - smoothstep(0.55, 0.95, h)) * uBandStr;',
        '  if (uNeonStr > 0.0) {',
        '    float bandY = clamp((h - 0.11) / 0.11, -3.0, 3.0);',
        '    float nBand = exp(-bandY * bandY);',
        '    col += mix(uAccentA, uAccentB, 0.5 + 0.5 * cos(az * 5.0 + 1.1)) * nBand * (0.35 + 0.65 * pow(clamp(0.5 + 0.5 * sin(az * 4.0), 0.0, 1.0), 2.0)) * uNeonStr;',
        '  }',
        '  if (uAuroraStr > 0.0) {',
        '    float aBand = smoothstep(0.12, 0.32, h) * (1.0 - smoothstep(0.45, 0.85, h));',
        '    col += mix(vec3(0.15, 0.95, 0.65), vec3(0.35, 0.65, 1.0), 0.5 + 0.5 * sin(az * 3.0)) * aBand * (0.4 + 0.6 * pow(clamp(0.5 + 0.5 * cos(az * 6.0), 0.0, 1.0), 2.0)) * uAuroraStr;',
        '  }',
        /* Long highlights give the curves of the car body a readable reflection. */
        '  float strip = smoothstep(0.90, 0.98, cos(az * 5.0 + 0.8)) * smoothstep(0.03, 0.13, h) * (1.0 - smoothstep(0.5, 0.72, h));',
        '  col += mix(uAccentA, vec3(1.0), 0.72) * strip * 2.1;',
        '  float s = max(dot(d, uSunDir), 0.0);',
        '  col += uSun * (pow(clamp(s, 0.0, 1.0), 1400.0) * 40.0 * uBoost + pow(clamp(s, 0.0, 1.0), 40.0) * 0.55 + pow(clamp(s, 0.0, 1.0), 7.0) * 0.2);',
        '  gl_FragColor = vec4(col, 1.0);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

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

    const ENV_ACCENT = {
        harbour: ['#2de2ff', '#ff4fa3', 0.7, 0, 0.14],
        metro: ['#ff3ec8', '#31f5ff', 0.5, 0, 0.1],
        industry: ['#ff9238', '#ff5518', 0.65, 0, 0.12],
        glacier: ['#46e8a0', '#60a8ff', 0, 0.72, 0.18]
    };
    function skyMaterial(T, look, boost, biomeKey) {
        const c = hex => new T.Color(hex);
        const sd = AD.sunDirection(look, 0);
        const ea = ENV_ACCENT[biomeKey] || [look.sun, look.hemiSky, 0, 0, 0.12];
        return new T.ShaderMaterial({
            uniforms: {
                uTop: { value: c(look.skyTop) }, uHorizon: { value: c(look.skyHorizon) },
                uGround: { value: c(look.ground).multiplyScalar(0.6) }, uFog: { value: c(look.fog) },
                uSun: { value: c(look.sun) }, uSunDir: { value: new T.Vector3(sd[0], sd[1], sd[2]) }, uBoost: { value: boost },
                uAccentA: { value: c(ea[0]) }, uAccentB: { value: c(ea[1]) },
                uNeonStr: { value: ea[2] }, uAuroraStr: { value: ea[3] }, uBandStr: { value: ea[4] }
            },
            vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: T.BackSide, depthWrite: false, fog: false
        });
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
        if (!T || !T.WebGLRenderer || !AD.LOOK || !AD.assets || typeof AD.createActors !== 'function' || typeof AD.createCarRig !== 'function') return null;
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
        let post = null, realPost = null, petDecor = null, landmarks = null, spider = null, zombie = null, roadside = null, flora = null, floraPack = null, shows = [];
        let shadowMode = '', discoCount = 0, selectTrack = null, compiling = null, biomeReady = null, raceTone = T.ACESFilmicToneMapping;

        AD.assets.acquire();
        AD.assets.loadCore().then(() => { if (!disposed) refreshShowcase(true); });

        function eachMaterial(fn) {
            const seen = new Set();
            scene.traverse(o => {
                const list = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
                for (const m of list) if (!seen.has(m)) { seen.add(m); fn(m); }
            });
        }

        function buildEnv(l, envSize, key) {
            const skyScene = new T.Scene();
            const geo = new T.SphereGeometry(10, 32, 16);
            const mat = skyMaterial(T, l, 0.3, key);
            skyScene.add(new T.Mesh(geo, mat));
            const rt = pmrem.fromScene(skyScene, 0.03, 0.1, 100, { size: envSize });
            geo.dispose(); mat.dispose();
            return rt;
        }
        /* The environment is built once per biome. A tier change must not rebuild the
           PMREM chain: that costs the GPU a long moment, and it happens in the middle
           of a race when the governor follows the frame times of a drifting car. */
        function setEnv(l, key) {
            if (envKey === key && env) return;
            if (env) env.dispose();
            env = buildEnv(l, glq.envSize, key);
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
                if (inShowcase && show) renderer.render(show.scene, show.cam);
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
            const domeMat = skyMaterial(T, look, 1, track ? track.biomeId : 'alpine');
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
            stop(actors); stop(carLights); stop(terrain); stop(road); stop(sky); stop(props); stop(envFx); stop(fx); stop(fallback); stop(petDecor); stop(landmarks); stop(spider); stop(zombie); stop(roadside); stop(flora); stop(floraPack);
            for (const m of [terrain, road]) if (m && m.group) m.group.removeFromParent();
            actors = carLights = terrain = road = sky = props = envFx = fx = fallback = petDecor = landmarks = spider = zombie = roadside = flora = floraPack = null;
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
            if (typeof AD.createRoad === 'function') {
                road = AD.createRoad(T, track, look, glq, sky?.horizon);
                if (road && road.group) scene.add(road.group);
            }
            selectTrack = trackVisibility(T, road, terrain);
            if (typeof AD.createProps === 'function') props = AD.createProps(T, scene, track, id, glq, t || (k => k));
            if (typeof AD.createEnvFx === 'function') envFx = AD.createEnvFx(T, scene, track, look, glq, props && props.placements);
            if (typeof AD.createFlora === 'function') flora = AD.createFlora(T, scene, track, id, glq, t || (k => k), props && props.placements);
            if (typeof AD.createFloraPack === 'function') floraPack = AD.createFloraPack(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createPetDecor === 'function') petDecor = AD.createPetDecor(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createLandmarks === 'function') landmarks = AD.createLandmarks(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createSpider === 'function') spider = AD.createSpider(T, scene, track, glq, terrain && terrain.group);
            if (typeof AD.createZombieView === 'function') zombie = AD.createZombieView(T, scene, track, glq);
            if (AD.createRoadsideShow) roadside = AD.createRoadsideShow(T, scene, shows, terrain?.group);
            if (!terrain && !sky) fallback = makeFallback();
            actors = AD.createActors(T, scene, glq);
            actors.setRace(race);
            AD.fxExhausts = slot => (actors ? actors.carExhausts(slot) : null);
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

        /* ---- garage showcase ------------------------------------------------ */
        let show = null, showCfg = { carId: 'vektor', livery: 0, biomeId: 'alpine' };
        let showEnv = null, showEnvKey = '';
        /* One bay of the circular pit garage. The inside of the room and its reflection share
           this atlas. No vehicle or light can pass between the orbit camera and its subject. */
        function pitWall(accent) {
            const canvas = document.createElement('canvas');
            canvas.width = 2048; canvas.height = 1024;
            const g = canvas.getContext('2d');
            const panel = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
            const ramp = (y, h, a, b) => {
                const grad = g.createLinearGradient(0, y, 0, y + h);
                grad.addColorStop(0, a); grad.addColorStop(1, b);
                return grad;
            };
            const strip = (x, y, w, h, col) => {
                g.shadowColor = col; g.shadowBlur = 55;
                panel(x, y, w, h, col);
                g.shadowBlur = 18; panel(x, y, w, h, '#efffff');
                g.shadowBlur = 0;
            };
            panel(0, 0, 2048, 1024, ramp(0, 980, '#060a12', '#254469'));
            for (let x = 0; x < 2048; x += 128) {
                panel(x + 2, 98, 124, 370, ramp(98, 370, '#0f2239', '#6398bc'));
                panel(x + 6, 105, 7, 344, '#bddcff42');
                panel(x, 386, 128, 9, '#0b1321');
            }
            panel(0, 476, 2048, 32, '#0f1825');
            panel(0, 510, 2048, 16, '#050911');
            for (let x = 0; x < 2048; x += 512) {
                panel(x, 530, 512, 470, ramp(530, 456, '#27425a', '#101724'));
                panel(x, 555, 3, 400, '#010715');
                for (let y = 604; y < 921; y += 14) panel(x + 17, y, 478, 10, ramp(y, 10, '#263c52', '#101928'));
                panel(x, 940, 512, 9, accent);
                strip(x + 44, 533, 424, 9, '#91dcff');
            }
            for (const x of [256, 1792]) {
                panel(x - 86, 0, 172, 1024, '#09121d');
                panel(x - 68, 0, 136, 1024, ramp(240, 785, '#16283c', '#29405b'));
                panel(x - 60, 0, 20, 1024, '#91c0de1f');
                panel(x - 43, 489, 86, 411, '#0a1725');
                for (const side of [-1, 1]) strip(x + side * 23 - 5, 517, 10, 342, '#68bfff');
                for (let y = 924; y < 984; y += 22) {
                    g.beginPath(); g.moveTo(x - 51, y); g.lineTo(x + 51, y - 16);
                    g.strokeStyle = '#ff9734'; g.lineWidth = 9; g.stroke();
                }
            }
            // Slanted enamel badge in the same three colours as the car fascia.
            panel(743, 590, 562, 339, '#0b1322');
            panel(751, 598, 546, 323, ramp(597, 320, '#26374b', '#151e30'));
            g.save(); g.translate(1024, 745); g.transform(1, 0, -.44, 1, 0, 0);
            for (let i = 0; i < 3; i++) panel(-131 + i * 95, -82, 72, 164, ['#ff623b', '#ffb136', '#d2eafb'][i]);
            g.restore();
            panel(0, 987, 2048, 37, '#050f19');
            strip(418, 981, 1212, 5, accent);
            const map = new T.CanvasTexture(canvas);
            map.colorSpace = T.SRGBColorSpace; map.wrapS = T.RepeatWrapping;
            return map;
        }
        function pitRoom(map) {
            return new T.ShaderMaterial({
                uniforms: { uBay: { value: map } },
                vertexShader: `varying vec3 vP;
                    void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
                fragmentShader: `uniform sampler2D uBay;
                    varying vec3 vP;
                    void main(){
                        vec3 d = normalize(vP - cameraPosition);
                        vec2 dir = normalize(d.xz);
                        float b = dot(cameraPosition.xz, dir);
                        float s = sqrt(max(.01, b*b + 529. - dot(cameraPosition.xz,cameraPosition.xz))) - b;
                        vec3 hit = cameraPosition + d * s / max(.001, length(d.xz));
                        float h = hit.y + .22;
                        float u = atan(hit.z, hit.x) * .95492966;
                        vec3 col = texture2D(uBay,vec2(u,abs(h)/12.),h<0. ? 3.8 : .65).rgb;
                        if(h<0.){
                            vec2 p = cameraPosition.xz - d.xz * (cameraPosition.y + .22) / min(-.001,d.y);
                            vec2 f = abs(fract(p*.5)-.5) / max(fwidth(p*.5),vec2(.0001));
                            float line = smoothstep(.1,1.4,min(f.x,f.y));
                            col *= mix(.07,.6,pow(1.+d.y,4.));
                            col += vec3(.009,.016,.028) * (.5+line);
                        }
                        gl_FragColor = vec4(col,1.);
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
                side: T.BackSide, depthWrite: false, fog: false
            });
        }
        function turntable(accent) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1024;
            const g = canvas.getContext('2d');
            g.translate(512, 512);
            const grad = g.createRadialGradient(0, 0, 90, 0, 0, 512);
            grad.addColorStop(0, '#212b38'); grad.addColorStop(.79, '#475466'); grad.addColorStop(1, '#222c38');
            g.fillStyle = grad; g.fillRect(-512, -512, 1024, 1024);
            for (const radius of [276, 409, 417, 438, 491, 497]) {
                g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
                g.strokeStyle = radius === 491 ? accent : radius === 417 ? '#96b3cf' : '#0b121e';
                g.lineWidth = radius === 491 ? 5 : 2; g.stroke();
            }
            for (let i = 0; i < 120; i++) {
                g.rotate(Math.PI / 60);
                if (i % 10 === 0) { g.fillStyle = '#101a28'; g.fillRect(-1, 278, 2, 128); }
                g.fillStyle = i % 30 < 4 ? '#ff8b38' : i % 5 === 0 ? accent : '#67798d';
                g.fillRect(-3, i % 5 === 0 ? 444 : 458, i % 30 < 4 ? 13 : 5, i % 5 === 0 ? 35 : 21);
            }
            const map = new T.CanvasTexture(canvas);
            map.colorSpace = T.SRGBColorSpace; map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            return map;
        }
        function disposeShow() {
            if (!show) return;
            if (show.rig) show.rig.dispose();
            show.scene.traverse(o => {
                if (o.userData && o.userData.owned) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }
            });
            if (show.blobTex) show.blobTex.dispose();
            show.bay.dispose(); show.platform.dispose();
            if (show.key.shadow.map) show.key.shadow.map.dispose();
            show = null;
        }
        function buildShow() {
            disposeShow();
            const l = AD.LOOK[showCfg.biomeId] || AD.LOOK.alpine;
            const biome = (AD.BIOMES && AD.BIOMES[showCfg.biomeId]) || { accent: '#ffd166' };
            const sc = new T.Scene();
            const owned = o => { o.userData.owned = true; return o; };
            const cam = new T.PerspectiveCamera(36, size.w / size.h, 0.2, 500);
            const bay = pitWall(biome.accent), platform = turntable(biome.accent);
            const back = owned(new T.Mesh(new T.SphereGeometry(160, 24, 16), pitRoom(bay)));
            back.renderOrder = 10;
            sc.add(back);
            const stage = new T.Group();
            const disc = owned(new T.Mesh(new T.CylinderGeometry(3.7, 3.9, .22, 128),
                new T.MeshStandardMaterial({ color: 0x1b2b3c, roughness: .34, metalness: .56 })));
            disc.position.y = -.113;
            const face = owned(new T.Mesh(new T.CircleGeometry(3.70, 128).rotateX(-Math.PI / 2),
                new T.MeshStandardMaterial({ map: platform, roughness: .44, metalness: .32 })));
            face.receiveShadow = true;
            const ring = owned(new T.Mesh(new T.TorusGeometry(3.74, .024, 8, 128).rotateX(Math.PI / 2),
                new T.MeshStandardMaterial({ color: 0x253447, emissive: new T.Color(biome.accent), emissiveIntensity: 2.2 })));
            ring.position.y = -.042;
            stage.add(disc, face, ring);
            sc.add(stage);
            /* Warm key spot, cool rim, soft dome light. */
            const key = new T.SpotLight(0xfff0d9, 520, 80, .62, .68, 2);
            key.target.position.set(0, .6, 0);
            sc.add(key, key.target);
            const rim = new T.DirectionalLight(new T.Color(biome.accent).lerp(new T.Color(0x99d9ff), .7), 3.2);
            sc.add(rim);
            sc.add(new T.HemisphereLight(0xecf5ff, 0x8e9dc0, .66));
            show = { scene: sc, cam, key, rim, stage, ring, bay, platform, rig: null, blob: null, blobTex: null,
                angle: -.65, hold: 0, honk: 0, tpl: null, look: l };
            if (showEnvKey !== showCfg.biomeId) {
                if (showEnv) showEnv.dispose();
                showEnv = buildEnv(l, glq.envSize, showCfg.biomeId);
                showEnvKey = showCfg.biomeId;
            }
            sc.environment = showEnv.texture;
            sc.environmentIntensity = Math.max(0.8, l.env * 0.9);
            refreshShowcase(true);
        }
        function refreshShowcase(force) {
            if (!show || disposed) return;
            const def = AD.carById(showCfg.carId);
            const tpl = AD.assets.car(def.id);
            if (!force && show.tpl === tpl && show.rigId === def.id + ':' + showCfg.livery) return;
            if (show.rig) show.rig.dispose();
            show.tpl = tpl;
            show.rigId = def.id + ':' + showCfg.livery;
            const rig = show.rig = AD.createCarRig(T, def, { livery: showCfg.livery | 0, gl: glq, night: show.look.night });
            show.since = performance.now(); show.scene.add(rig.group);
            const s = rig.size;
            /* Everything is sized from the car, so a van or a monster truck fits the stage. */
            const k = Math.max(1, (s.l / 2 + 0.9) / 3.7);
            show.stage.scale.set(k, 1, k);
            show.key.position.set(7 * k, 9 * k, 6 * k);
            show.rim.position.set(-7 * k, 4 * k, -7 * k);
            show.key.castShadow = !!glq.shadows;
            if (glq.shadows) { show.key.shadow.mapSize.set(1024, 1024); show.key.shadow.bias = -0.0004; show.key.shadow.normalBias = 0.2; }
            rig.setGl(glq);
            if (!show.blob) {
                show.blobTex = AD.makeBlobTexture(T);
                show.blob = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                    new T.MeshBasicMaterial({ map: show.blobTex, color: 0, transparent: true, opacity: .84, depthWrite: false, fog: false }));
                show.blob.userData.owned = true;
                show.blob.position.y = 0.02;
                show.scene.add(show.blob);
            }
            show.blob.scale.set(s.l * 1.35, 1, s.w * 1.5);
            const rb = Math.hypot(s.l / 2, s.w / 2, s.h / 2);
            show.fit = rb;
            show.centre = s.h * 0.45;
        }
        const SHOW_VEHICLE = { x: 0, y: 0, z: 0, psi: 0, roll: 0, pitch: 0, steer: 0, vx: 0, r: 0, brake: 0, handbrake: 0, airborne: false, out: false };
        function drawShowcase(dt, reduced) {
            if (!show) buildShow();
            refreshShowcase(false);
            if (show.hold > 0) show.hold = Math.max(0, show.hold - dt);
            else if (!reduced) show.angle += dt * 0.25;
            if (show.honk > 0) show.honk = Math.max(0, show.honk - dt);
            const aspect = size.w / size.h;
            const cam = show.cam;
            cam.aspect = aspect;
            cam.fov = 36;
            /* Fit the car's bounding sphere into the narrower of the two view angles. */
            const half = Math.min(18, Math.atan(Math.tan(18 * Math.PI / 180) * aspect) * 180 / Math.PI) * Math.PI / 180;
            const R = show.fit / Math.sin(half) * 1.02;
            /* showCfg.view = { angle, elev } pins the camera (survey and visual checks). */
            const view = showCfg.view;
            const a = view ? view.angle : show.angle, elev = view && view.elev !== undefined ? view.elev : 0.2;
            cam.position.set(Math.cos(a) * R * Math.cos(elev), show.centre + R * Math.sin(elev), Math.sin(a) * R * Math.cos(elev));
            cam.lookAt(0, show.centre, 0);
            cam.updateProjectionMatrix();
            const vPose = showCfg.pose ? Object.assign({}, SHOW_VEHICLE, showCfg.pose) : Object.assign({}, SHOW_VEHICLE);
            /* The box stand-in only shows when the model does not arrive at all. */
            if (AD.assets.isStandIn(show.tpl) && performance.now() - show.since < 9000) vPose.out = true;
            if (show.honk > 0 && !reduced) {
                const k = show.honk / 0.45;
                vPose.z = Math.abs(Math.sin(k * Math.PI * 2)) * 0.14 * k;
                vPose.roll = Math.sin(k * Math.PI * 4) * 0.04 * k;
                if (show.ring && show.ring.material) show.ring.material.emissiveIntensity = 2.2 + 3.2 * k;
            } else if (show.ring && show.ring.material) {
                show.ring.material.emissiveIntensity = 2.2;
            }
            show.rig.update(vPose, dt, { night: show.look.night || show.honk > 0, reduced: reduced, time: time });
            renderer.toneMapping = T.NeutralToneMapping;
            renderer.toneMappingExposure = 1.0;
            renderer.info.reset();
            renderer.render(show.scene, cam);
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
            env = null; envKey = ''; showEnv = null; showEnvKey = '';
            if (realPost && realPost.restore) realPost.restore();
            if (show) { const keep = showCfg; disposeShow(); showCfg = keep; }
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
                if (petDecor) petDecor.setQuality(glq);
                if (landmarks) landmarks.setQuality(glq);
                if (spider) spider.setQuality(glq);
                if (zombie) zombie.setQuality(glq);
                if (carLights) carLights.setQuality(glq);
                if (show) show.rig && show.rig.setGl(glq);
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
                    const LATE = /^(actors$|flora-pack|pet-decor|landmarks|spider|zombie)/;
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
                    const late = [floraPack, petDecor, landmarks, spider, zombie].filter(p => p && p.ready), gen = track;
                    compiling = late.length
                        ? Promise.all([go(), Promise.allSettled(late.map(p => p.ready)).then(() => (disposed || gen !== track ? null : (drawAll(), go()))).catch(() => null)])
                        : go();
                } catch (_) { compiling = null; }
            },
            /* Resolves when the models of the scene have arrived. The detailed plants are fetched
               in the background; until they are there the roadside stands empty. */
            sceneReady() {
                /* the photographic ground layers and the detailed plants; bounded by the caller's deadline */
                const parts = [floraPack && floraPack.ready, petDecor && petDecor.ready, landmarks && landmarks.ready, spider && spider.ready, zombie && zombie.ready, terrain && terrain.ready, road && road.ready, biomeReady && biomeReady.catch(() => null), compiling].filter(Boolean);
                return parts.length ? Promise.all(parts) : null;
            },
            setShowcase(cfg) {
                showCfg = Object.assign({}, showCfg, cfg || {});
                if (show) {
                    const l = (show.look && show.look) || AD.LOOK.alpine;
                    if (AD.LOOK[showCfg.biomeId] !== l) { disposeShow(); return; }
                    refreshShowcase(true);
                }
            },
            orbitShowcase(delta) {
                if (!show) return;
                show.angle += Number(delta) || 0;
                show.hold = 2.0;
            },
            honkShowcase() {
                if (!show) return;
                show.honk = 0.45;
            },
            showcase(dt, reduced) {
                if (lost || disposed) return;
                time += dt;
                inShowcase = true;
                if (tierDirty) { tierDirty = false; warmUp(); }
                commitSize();
                drawShowcase(dt, reduced);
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
                    floraPack: floraPack ? floraPack.stats() : null,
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
                disposeShow();
                stop(realPost);
                if (env) env.dispose();
                if (showEnv) showEnv.dispose();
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

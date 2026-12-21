/* Aura Drift - the garage showcase of the 3D renderer: the circular pit bay, the turntable,
 * the lights and the orbit camera around the chosen car. It draws straight to the canvas.
 *
 * AD.createGarage(ctx) with ctx = { T, renderer, pmrem, size(), gl(), time() }; the getters
 * return the current drawing size, quality tier and clock of the renderer, which owns all three. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    AD.createGarage = function (ctx) {
        const T = ctx.T, renderer = ctx.renderer, pmrem = ctx.pmrem;

        let show = null, showCfg = { carId: 'vektor', livery: 0, biomeId: 'alpine' };
        let showEnv = null, showEnvKey = '', disposed = false;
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
            const cam = new T.PerspectiveCamera(36, ctx.size().w / ctx.size().h, 0.2, 500);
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
                showEnv = AD.buildEnvMap(T, pmrem, l, ctx.gl().envSize, showCfg.biomeId);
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
            const rig = show.rig = AD.createCarRig(T, def, { livery: showCfg.livery | 0, gl: ctx.gl(), night: show.look.night });
            show.since = performance.now(); show.scene.add(rig.group);
            const s = rig.size;
            /* Everything is sized from the car, so a van or a monster truck fits the stage. */
            const k = Math.max(1, (s.l / 2 + 0.9) / 3.7);
            show.stage.scale.set(k, 1, k);
            show.key.position.set(7 * k, 9 * k, 6 * k);
            show.rim.position.set(-7 * k, 4 * k, -7 * k);
            show.key.castShadow = !!ctx.gl().shadows;
            if (ctx.gl().shadows) { show.key.shadow.mapSize.set(1024, 1024); show.key.shadow.bias = -0.0004; show.key.shadow.normalBias = 0.2; }
            rig.setGl(ctx.gl());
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
            const aspect = ctx.size().w / ctx.size().h;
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
            show.rig.update(vPose, dt, { night: show.look.night || show.honk > 0, reduced: reduced, time: ctx.time() });
            renderer.toneMapping = T.NeutralToneMapping;
            renderer.toneMappingExposure = 1.0;
            renderer.info.reset();
            renderer.render(show.scene, cam);
        }

        return {
            /* The built showcase ({ scene, cam, rig, ... }) or null before the first draw. */
            get show() { return show; },
            refresh: refreshShowcase,
            draw: drawShowcase,
            configure(cfg) {
                showCfg = Object.assign({}, showCfg, cfg || {});
                if (show) {
                    const l = (show.look && show.look) || AD.LOOK.alpine;
                    if (AD.LOOK[showCfg.biomeId] !== l) { disposeShow(); return; }
                    refreshShowcase(true);
                }
            },
            setGl(gl) { if (show) show.rig && show.rig.setGl(gl); },
            orbit(delta) {
                if (!show) return;
                show.angle += Number(delta) || 0;
                show.hold = 2.0;
            },
            honk() {
                if (!show) return;
                show.honk = 0.45;
            },
            /* After a restored context: every GPU object is gone, the chosen car stays. */
            restore() {
                showEnv = null; showEnvKey = '';
                disposeShow();
            },
            dispose() {
                disposed = true;
                disposeShow();
                if (showEnv) showEnv.dispose();
                showEnv = null; showEnvKey = '';
            }
        };
    };
})();

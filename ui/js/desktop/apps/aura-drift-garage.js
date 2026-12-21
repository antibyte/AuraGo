/* Aura Drift - the garage showcase of the 3D renderer: the pit hall, the turntable, the lights,
 * the polished floor that mirrors the car, the orbit camera around the chosen car and the podium
 * of the results page. It draws straight to the canvas.
 *
 * AD.createGarage(ctx) with ctx = { T, renderer, pmrem, size(), gl(), time() }; the getters
 * return the current drawing size, quality tier and clock of the renderer, which owns all three.
 *
 * configure() takes { carId, livery, biomeId, view?, pose?, podium?, frame?, onCue? }:
 *  podium  [{ carId, place, livery? }] (up to three) replaces the turntable by a podium,
 *  frame   the share of the canvas width that no panel covers (for the camera fit),
 *  onCue   called with a sound group when something audible happens in the hall. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    const LAMPS = 12, LAMP_FIRST = 0.25, LAMP_STEP = 0.13;
    const PAGE_GAP_MS = 600;              /* a longer pause in drawing means the page was opened anew */
    const SWAP_OUT = 0.28, SWAP_IN = 0.62;
    const BLOCKS = [{ h: .78, z: 0, psi: 0, trim: '#ffc53d' }, { h: .5, z: 1, psi: -0.34, trim: '#cfdcee' }, { h: .32, z: -1, psi: 0.34, trim: '#e08a4c' }];
    const VEHICLE = { x: 0, y: 0, z: 0, psi: 0, roll: 0, pitch: 0, steer: 0, vx: 0, r: 0, brake: 0, handbrake: 0, airborne: false, out: false };
    const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
    const ease = v => { v = clamp01(v); return v * v * (3 - 2 * v); };

    AD.createGarage = function (ctx) {
        const T = ctx.T, renderer = ctx.renderer, pmrem = ctx.pmrem;

        let show = null, showCfg = { carId: 'vektor', livery: 0, biomeId: 'alpine' };
        let showEnv = null, showEnvKey = '', disposed = false;
        let openedAt = -1, lastDraw = -1e9, lampsCued = 0;
        const bufferSize = new T.Vector2(), wheelAt = new T.Vector3(), clearColour = new T.Color();
        const pose = Object.assign({}, VEHICLE), outPose = Object.assign({}, VEHICLE);
        const carCtx = { night: false, reduced: false, time: 0 };

        /* ---- painted surfaces ------------------------------------------------------------------ */
        function canvasTexture(w, h, paint) {
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            paint(canvas.getContext('2d'), w, h);
            const map = new T.CanvasTexture(canvas);
            map.colorSpace = T.SRGBColorSpace;
            return map;
        }

        /* One 60 degree bay of the round pit hall: 2048 x 1024 px are 24 m x 12 m. The tool wall,
           the badge wall and the roller door repeat six times around; the light strips are not
           painted, the shader draws them so that they can switch on one after the other. */
        function pitWall(accent) {
            const map = canvasTexture(2048, 1024, g => {
                const panel = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
                const ramp = (y, h, a, b) => {
                    const grad = g.createLinearGradient(0, y, 0, y + h);
                    grad.addColorStop(0, a); grad.addColorStop(1, b);
                    return grad;
                };
                const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); };
                const y = metres => 1024 * (1 - metres / 12);
                panel(0, 0, 2048, 1024, ramp(0, 1024, '#03060c', '#14243a'));
                /* roof trusses fading into the dark */
                g.strokeStyle = '#1c2c45'; g.lineWidth = 9;
                for (const h of [7.6, 9.4]) { g.beginPath(); g.moveTo(0, y(h)); g.lineTo(2048, y(h)); g.stroke(); }
                g.lineWidth = 5;
                for (let x = 0; x <= 2048; x += 128) {
                    g.beginPath(); g.moveTo(x, y(9.4)); g.lineTo(x + 64, y(7.6)); g.lineTo(x + 128, y(9.4)); g.stroke();
                }
                for (let x = 0; x < 2048; x += 256) {
                    panel(x + 3, y(6.6), 250, y(0) - y(6.6), ramp(y(6.6), 560, '#1b2d47', '#0d1828'));
                    panel(x + 3, y(6.6), 250, 4, '#35507a');
                }
                /* tool wall: pegboard with silhouettes over a workbench with drawers */
                panel(290, y(4.1), 430, y(1.55) - y(4.1), '#0a121f');
                g.fillStyle = '#1d2c44';
                for (let px = 306; px < 712; px += 22) for (let py = y(4.1) + 14; py < y(1.55) - 8; py += 22) g.fillRect(px, py, 4, 4);
                g.strokeStyle = '#6c87ae'; g.lineCap = 'round';
                g.shadowColor = '#000'; g.shadowOffsetX = 7; g.shadowOffsetY = 9; g.shadowBlur = 6;
                for (let i = 0; i < 6; i++) {                       /* spanners, longest first */
                    const x = 330 + i * 30, len = 120 - i * 12, top = y(3.8);
                    g.lineWidth = 9; g.beginPath(); g.moveTo(x, top); g.lineTo(x, top + len); g.stroke();
                    g.lineWidth = 6; g.beginPath(); g.arc(x, top - 6, 9, -0.9, Math.PI + 0.9); g.stroke();
                    g.beginPath(); g.arc(x, top + len + 6, 9, 0, 2 * Math.PI); g.stroke();
                }
                g.lineWidth = 10; g.beginPath(); g.moveTo(540, y(3.7)); g.lineTo(540, y(2.3)); g.stroke();
                panel(510, y(3.85), 62, 24, '#6c87ae');             /* hammer head */
                for (let i = 0; i < 3; i++) {                       /* screwdrivers */
                    const x = 600 + i * 34;
                    panel(x - 7, y(3.8), 14, 46, i === 1 ? accent : '#b4542f');
                    panel(x - 2, y(3.8) + 46, 4, 58, '#8299bb');
                }
                g.lineWidth = 7;
                for (const [x, r] of [[350, 24], [420, 31]]) { g.beginPath(); g.arc(x, y(2.0), r, 0, 2 * Math.PI); g.stroke(); }
                g.shadowColor = 'transparent'; g.shadowOffsetX = g.shadowOffsetY = g.shadowBlur = 0;
                panel(268, y(1.42), 474, 16, '#46607f');            /* bench top */
                panel(280, y(1.42) + 16, 450, y(0) - y(1.42) - 16, '#101b2c');
                for (let cx = 290; cx < 720; cx += 146) for (let row = 0; row < 3; row++) {
                    const top = y(1.42) + 24 + row * 32;
                    panel(cx, top, 134, 27, '#1c2c46');
                    panel(cx + 37, top + 8, 60, 4, row === 0 ? accent : '#5b769c');
                }
                /* a rack of tyres above the pegboard */
                panel(268, y(4.55), 474, 7, '#33496b');
                for (let i = 0; i < 6; i++) {
                    const cx = 306 + i * 79, cy = y(4.55) - 36;
                    disc(cx, cy, 36, '#04070d');
                    g.strokeStyle = '#2b3c58'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 17, 0, 2 * Math.PI); g.stroke();
                }
                /* badge wall in the three colours of the game */
                panel(850, y(5.2), 348, y(2.1) - y(5.2), '#060b15');
                panel(850, y(5.2), 348, 5, accent);
                g.save(); g.translate(1024, y(3.65)); g.transform(1, 0, -0.44, 1, 0, 0);
                for (let i = 0; i < 3; i++) panel(-104 + i * 76, -66, 56, 132, ['#e8562f', '#e9a227', '#b9d3ea'][i]);
                g.restore();
                for (const x of [842, 1038]) {                      /* tool trolleys */
                    panel(x, y(1.25), 168, y(0.14) - y(1.25), '#77231d');
                    panel(x - 6, y(1.33), 180, 9, '#8aa0c0');
                    for (let row = 0; row < 3; row++) panel(x + 10, y(1.15) + row * 27, 148, 4, '#cf5f4d');
                    for (const wx of [x + 18, x + 150]) disc(wx, y(0.12), 11, '#03060b');
                }
                /* roller door with a tyre stack */
                panel(1460, y(4.9), 500, y(0) - y(4.9), '#0b1524');
                for (let py = y(4.9) + 8; py < y(0) - 6; py += 17) panel(1470, py, 480, 9, ramp(py, 9, '#22344f', '#0e1a2b'));
                panel(1460, y(4.9) - 8, 500, 10, '#3d577c');
                for (let i = 0; i < 4; i++) {
                    const top = y(0) - (i + 1) * 30;
                    panel(1482, top, 130, 27, '#04070d');
                    panel(1482, top + 11, 130, 4, i % 2 ? accent : '#24344d');
                }
                for (let x = 0; x < 2048; x += 64) {                /* hazard edge along the floor */
                    g.fillStyle = (x / 64) % 2 ? '#0a1220' : '#8d571a';
                    g.beginPath(); g.moveTo(x, y(0.12)); g.lineTo(x + 64, y(0.12)); g.lineTo(x + 40, y(0)); g.lineTo(x - 24, y(0)); g.fill();
                }
            });
            map.wrapS = T.RepeatWrapping;
            return map;
        }

        function pitRoom(map, accent) {
            return new T.ShaderMaterial({
                uniforms: {
                    uBay: { value: map }, uTime: { value: 0 }, uOpen: { value: 9 }, uDim: { value: 1 },
                    uAccent: { value: new T.Color(accent) }
                },
                vertexShader: `varying vec3 vP;
                    void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
                fragmentShader: `uniform sampler2D uBay;
                    uniform float uTime, uOpen, uDim;
                    uniform vec3 uAccent;
                    varying vec3 vP;
                    float lamp(float i){
                        return smoothstep(0., .22, uOpen - (${LAMP_FIRST.toFixed(2)} + i * ${LAMP_STEP.toFixed(2)}));
                    }
                    /* a vertical light bar with its halo at distance x (metres) from its axis */
                    float bar(float x, float h, float lo, float hi){
                        float v = smoothstep(lo - .12, lo + .12, h) * smoothstep(hi + .12, hi - .12, h);
                        return v * (smoothstep(.085, .03, x) * 1.9 + .26 * exp(-x * 2.6) + .08 * exp(-x * .8));
                    }
                    vec3 wall(float u, float h, float bias){
                        vec3 col = texture2D(uBay, vec2(u, h / 12.), bias).rgb;
                        col *= (.2 + .8 * uDim) * mix(1., .55, smoothstep(4.5, 8.5, h));
                        /* two pillars of light per bay, one after the other around the hall */
                        float k = (u - .09) * 2.;
                        float i = mod(floor(k + .5), ${LAMPS.toFixed(1)});
                        float x = abs(k - floor(k + .5)) * 12.;
                        col += vec3(.45, .72, 1.) * bar(x, h, .7, 5.7) * lamp(i);
                        /* ceiling strips and the accent line above the tool wall */
                        float seg = smoothstep(.04, .07, abs(fract(u * 3.) - .5));
                        float c = lamp(mod(floor(u * 6.), ${LAMPS.toFixed(1)}));
                        col += vec3(.72, .86, 1.) * seg * c * (smoothstep(.07, .02, abs(h - 6.6)) * 1.1 + .1 * exp(-abs(h - 6.6) * 2.4));
                        col += uAccent * uDim * (smoothstep(.04, .012, abs(h - 5.55)) * .8 + .07 * exp(-abs(h - 5.55) * 3.));
                        return col;
                    }
                    void main(){
                        vec3 d = normalize(vP - cameraPosition);
                        vec2 dir = normalize(d.xz);
                        float b = dot(cameraPosition.xz, dir);
                        float s = sqrt(max(.01, b*b + 529. - dot(cameraPosition.xz,cameraPosition.xz))) - b;
                        vec3 hit = cameraPosition + d * s / max(.001, length(d.xz));
                        float h = hit.y + .22;
                        float u = atan(hit.z, hit.x) * .95492966;
                        vec3 col;
                        if (h >= 0.) col = wall(u, h, 0.);
                        else {
                            /* the polished floor: the wall again, blurred and fading, on dark concrete */
                            float dist = (cameraPosition.y + .22) / max(.001, -d.y);
                            vec2 p = cameraPosition.xz + d.xz * dist;
                            vec2 q = p * .42;
                            vec2 f = abs(fract(q) - .5) / max(fwidth(q), vec2(.0001));
                            float line = 1. - smoothstep(.1, 1.3, min(f.x, f.y));
                            float fres = mix(.06, .55, pow(1. + d.y, 4.));
                            col = wall(u, -h * .92, 4.) * fres;
                            col += vec3(.006, .011, .02) + vec3(.01, .017, .029) * line * exp(-length(p) * .09);
                            float r = length(p);
                            col += vec3(.03, .048, .075) * uDim * exp(-max(0., r - 4.) * .33);
                            col *= mix(1., .45, smoothstep(9., 23., r));
                        }
                        /* haze: thickest just above the floor at the far wall */
                        float haze = exp(-abs(h - .6) * .55) * .5 + .12;
                        float drift = .85 + .15 * sin(u * 7.3 + uTime * .11) * sin(u * 2.9 - uTime * .07);
                        col = mix(col, vec3(.014, .028, .054) * (.3 + .7 * uDim), haze * drift * smoothstep(0., 1., s / 30.));
                        col *= 1. - .38 * smoothstep(5.5, 11., h);
                        gl_FragColor = vec4(col, 1.);
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
                side: T.BackSide, depthWrite: false, fog: false
            });
        }

        function turntable(accent) {
            const map = canvasTexture(1024, 1024, g => {
                g.translate(512, 512);
                const grad = g.createRadialGradient(0, 0, 90, 0, 0, 512);
                grad.addColorStop(0, '#111824'); grad.addColorStop(.79, '#232e3f'); grad.addColorStop(1, '#121923');
                g.fillStyle = grad; g.fillRect(-512, -512, 1024, 1024);
                for (const radius of [276, 409, 417, 438, 491, 497]) {
                    g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
                    g.strokeStyle = radius === 491 ? accent : radius === 417 ? '#6f8bab' : '#070c15';
                    g.lineWidth = radius === 491 ? 5 : 2; g.stroke();
                }
                for (let i = 0; i < 120; i++) {
                    g.rotate(Math.PI / 60);
                    if (i % 10 === 0) { g.fillStyle = '#0a111c'; g.fillRect(-1, 278, 2, 128); }
                    g.fillStyle = i % 30 < 4 ? '#e87a2c' : i % 5 === 0 ? accent : '#45556b';
                    g.fillRect(-3, i % 5 === 0 ? 444 : 458, i % 30 < 4 ? 13 : 5, i % 5 === 0 ? 35 : 21);
                }
            });
            map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            return map;
        }

        /* Soft glow around the rim of the turntable, with two brighter runners that circle it. */
        function rimGlow(accent) {
            const mat = new T.ShaderMaterial({
                uniforms: { uColour: { value: new T.Color(accent) }, uTime: { value: 0 }, uGain: { value: 1 } },
                vertexShader: `varying vec2 vP;
                    void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
                fragmentShader: `uniform vec3 uColour; uniform float uTime, uGain; varying vec2 vP;
                    void main(){
                        float e = length(vP) - 3.9;
                        float glow = exp(-abs(e) * 3.4) * step(0., e) + exp(-abs(e) * 11.) * step(e, 0.);
                        float a = atan(vP.y, vP.x) / 6.2831853;
                        float run = pow(max(0., 1. - abs(fract((a - uTime * .045) * 2.) - .5) * 5.), 2.);
                        gl_FragColor = vec4(uColour * glow * (.28 + .6 * run) * uGain, 1.);
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
                blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false
            });
            const mesh = new T.Mesh(new T.RingGeometry(3.55, 5.6, 128, 1).rotateX(-Math.PI / 2), mat);
            mesh.position.y = -0.21;
            return mesh;
        }

        /* The mirrored car on the turntable. The car alone is drawn once more from the mirrored
           camera into a half-size target; the floor disc samples it, softer and fainter the
           farther a point lies from the footprint of the car. */
        function mirrorFloor() {
            const target = new T.WebGLRenderTarget(4, 4, {
                type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter
            });
            const material = new T.ShaderMaterial({
                uniforms: {
                    uMap: { value: target.texture }, uRes: { value: new T.Vector2(1, 1) },
                    uHalf: { value: new T.Vector2(2.3, 1) }, uRadius: { value: 3.7 }, uGain: { value: 1 }
                },
                vertexShader: `varying vec3 vW;
                    void main(){ vW = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.); }`,
                fragmentShader: `uniform sampler2D uMap; uniform vec2 uRes, uHalf; uniform float uRadius, uGain; varying vec3 vW;
                    void main(){
                        vec2 uv = gl_FragCoord.xy / uRes;
                        uv.y = 1. - uv.y;
                        float away = length(max(abs(vW.xz) - uHalf * .8, 0.));
                        float lod = .5 + away * 1.5;
                        vec2 o = pow(2., lod) * 1.3 / uRes;
                        vec4 c = textureLod(uMap, uv, lod) * .36
                            + (textureLod(uMap, uv + o, lod) + textureLod(uMap, uv - o, lod)
                             + textureLod(uMap, uv + vec2(o.x, -o.y), lod) + textureLod(uMap, uv + vec2(-o.x, o.y), lod)) * .16;
                        float fade = uGain * exp(-away * .7) * (1. - smoothstep(uRadius * .8, uRadius, length(vW.xz)));
                        gl_FragColor = vec4(c.rgb, clamp(c.a, 0., 1.)) * fade * .66;
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
                transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending,
                blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor
            });
            const mesh = new T.Mesh(new T.CircleGeometry(3.69, 96).rotateX(-Math.PI / 2), material);
            mesh.position.y = 0.004;
            mesh.renderOrder = 1;
            return { mesh: mesh, material: material, target: target, camera: new T.PerspectiveCamera() };
        }

        function shadowTexture(edge, blur) {
            return canvasTexture(256, 256, g => {
                g.shadowColor = '#000'; g.shadowBlur = blur; g.shadowOffsetX = 1000;
                g.fillStyle = '#000';
                g.beginPath();
                g.roundRect(edge - 1000, edge, 256 - 2 * edge, 256 - 2 * edge, 46);
                g.fill(); g.fill();
            });
        }
        function shadowPlane(map, opacity) {
            const mesh = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                new T.MeshBasicMaterial({ map: map, color: 0, transparent: true, opacity: opacity, depthWrite: false, fog: false }));
            mesh.userData.owned = true;
            mesh.renderOrder = 2;
            return mesh;
        }

        /* ---- the hall -------------------------------------------------------------------------- */
        function disposeShow() {
            if (!show) return;
            if (show.rig) show.rig.dispose();
            if (show.old) show.old.dispose();
            clearPodium();
            show.scene.traverse(o => {
                if (o.userData && o.userData.owned) {
                    if (o.geometry) o.geometry.dispose();
                    for (const m of [].concat(o.material || [])) m.dispose();
                }
            });
            for (const tex of show.textures) tex.dispose();
            if (show.mirror) { show.mirror.target.dispose(); show.mirror.material.dispose(); show.mirror.mesh.geometry.dispose(); }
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
            const soft = shadowTexture(84, 46), contact = shadowTexture(48, 34);
            const room = owned(new T.Mesh(new T.SphereGeometry(160, 24, 16), pitRoom(bay, biome.accent)));
            room.renderOrder = -10;
            sc.add(room);
            const stage = new T.Group();
            const disc = owned(new T.Mesh(new T.CylinderGeometry(3.7, 3.9, .22, 128),
                new T.MeshStandardMaterial({ color: 0x141f2e, roughness: .42, metalness: .62 })));
            disc.position.y = -.113;
            const face = owned(new T.Mesh(new T.CircleGeometry(3.70, 128).rotateX(-Math.PI / 2),
                new T.MeshStandardMaterial({ map: platform, roughness: .3, metalness: .38 })));
            face.receiveShadow = true;
            const ringMat = new T.MeshStandardMaterial({ color: 0x253447, emissive: new T.Color(biome.accent), emissiveIntensity: 2.6 });
            const ring = owned(new T.Mesh(new T.TorusGeometry(3.74, .03, 8, 160).rotateX(Math.PI / 2), ringMat));
            ring.position.y = -.035;
            const foot = owned(new T.Mesh(new T.TorusGeometry(3.91, .018, 6, 160).rotateX(Math.PI / 2), ringMat));
            foot.position.y = -.2;
            const glow = owned(rimGlow(biome.accent));
            stage.add(disc, face, ring, foot, glow);
            sc.add(stage);
            const gl = ctx.gl();
            const mirror = gl.clearcoat ? mirrorFloor() : null;
            if (mirror) stage.add(mirror.mesh);
            /* Warm key spot, cool rim, soft dome light and a slow sweep over the body. */
            const key = new T.SpotLight(0xfff0d9, 520, 80, .62, .68, 2);
            key.target.position.set(0, .6, 0);
            sc.add(key, key.target);
            const rim = new T.DirectionalLight(new T.Color(biome.accent).lerp(new T.Color(0x99d9ff), .7), 3.2);
            const sweep = new T.DirectionalLight(0xdcecff, 0);
            const dome = new T.HemisphereLight(0xecf5ff, 0x8e9dc0, .56);
            sc.add(rim, sweep, dome);
            const blob = shadowPlane(soft, .7), under = shadowPlane(contact, .78);
            blob.position.y = 0.012; under.position.y = 0.014;
            sc.add(blob, under);
            const wheelShade = [];
            for (let i = 0; i < 4; i++) {
                const w = shadowPlane(soft, .85);
                w.visible = false; sc.add(w); wheelShade.push(w);
            }
            const podium = { key: '', group: new T.Group(), rigs: [], width: 9, height: 2.4, t: 0 };
            sc.add(podium.group);
            show = {
                scene: sc, cam, key, rim, sweep, dome, stage, ring, ringMat, glow, room, mirror, blob, under, wheelShade,
                textures: [bay, platform, soft, contact], contact, rig: null, rigId: '', tpl: null, old: null, swap: null,
                since: 0, angle: -.65, hold: 0, honk: 0, look: l, envBase: 1, fit: 3, centre: 1, podium
            };
            if (showEnvKey !== showCfg.biomeId) {
                if (showEnv) showEnv.dispose();
                showEnv = AD.buildEnvMap(T, pmrem, l, gl.envSize, showCfg.biomeId);
                showEnvKey = showCfg.biomeId;
            }
            sc.environment = showEnv.texture;
            show.envBase = Math.max(0.8, l.env * 0.9);
            refreshShowcase(true);
        }

        function makeRig(def, livery) {
            const rig = AD.createCarRig(T, def, { livery: livery | 0, gl: ctx.gl(), night: show.look.night });
            rig.setGl(ctx.gl());
            return rig;
        }

        function sizeStage(rig) {
            const s = rig.size;
            /* Everything is sized from the car, so a van or a monster truck fits the stage. */
            const k = Math.max(1, (s.l / 2 + 0.9) / 3.7);
            show.stage.scale.set(k, 1, k);
            show.key.position.set(7 * k, 9 * k, 6 * k);
            show.rim.position.set(-7 * k, 4 * k, -7 * k);
            show.key.castShadow = !!ctx.gl().shadows;
            if (ctx.gl().shadows) { show.key.shadow.mapSize.set(1024, 1024); show.key.shadow.bias = -0.0004; show.key.shadow.normalBias = 0.2; }
            show.blob.scale.set(s.l * 1.75, 1, s.w * 2.2);
            show.under.scale.set(s.l * 1.2, 1, s.w * 1.36);
            if (show.mirror) {
                show.mirror.material.uniforms.uHalf.value.set(s.l / 2, s.w / 2);
                show.mirror.material.uniforms.uRadius.value = 3.69 * k;
            }
            show.fit = Math.hypot(s.l / 2, s.w / 2, s.h / 2);
            show.centre = s.h * 0.45;
        }

        function refreshShowcase(force) {
            if (!show || disposed) return;
            const def = AD.carById(showCfg.carId);
            const tpl = AD.assets.car(def.id);
            const id = def.id + ':' + showCfg.livery;
            if (!force && show.tpl === tpl && show.rigId === id) return;
            /* A chosen car rolls in while the old one rolls out; a new paint only dips the light.
               The first car and a model that replaces its stand-in appear at once. */
            const previous = show.rig;
            const changed = !!previous && show.rigId !== id;
            const carChanged = changed && previous.id !== def.id;
            if (show.old) { show.scene.remove(show.old.group); show.old.dispose(); show.old = null; }
            show.tpl = tpl;
            show.rigId = id;
            const rig = show.rig = makeRig(def, showCfg.livery);
            show.since = performance.now();
            show.scene.add(rig.group);
            if (changed) {
                show.old = previous;
                show.swap = { t: carChanged ? 0 : SWAP_OUT * 0.5, drive: carChanged };
                rig.group.visible = false;
            } else {
                if (previous) { show.scene.remove(previous.group); previous.dispose(); }
                show.swap = null;
                sizeStage(rig);
            }
        }

        /* ---- the podium ------------------------------------------------------------------------ */
        /* The front of a podium block; the canvas has the shape of the face, so the number keeps its form. */
        function numberTexture(n, colour, aspect) {
            return canvasTexture(Math.round(128 * aspect), 128, (g, w, h) => {
                const grad = g.createLinearGradient(0, 0, 0, h);
                grad.addColorStop(0, '#26364f'); grad.addColorStop(1, '#0a111d');
                g.fillStyle = grad; g.fillRect(0, 0, w, h);
                g.fillStyle = colour;
                g.font = 'italic 600 104px "AD Display", "Barlow Condensed", "Arial Narrow", sans-serif';
                g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillText(String(n), w / 2, h * 0.56);
            });
        }
        function clearPodium() {
            const p = show.podium;
            for (const r of p.rigs) r.rig.dispose();
            p.rigs.length = 0;
            p.group.traverse(o => {
                if (!o.userData.block) return;
                o.geometry.dispose();
                for (const m of [].concat(o.material)) { if (m.map && m.map !== show.contact) m.map.dispose(); m.dispose(); }
            });
            p.group.clear();
            p.key = '';
        }
        function syncPodium() {
            const rows = showCfg.podium;
            let key = '';
            if (rows) for (const r of rows) key += r.carId + ':' + r.place + (AD.assets.isStandIn(AD.assets.car(r.carId)) ? 's|' : 'm|');
            const p = show.podium;
            if (key === p.key) return;
            clearPodium();
            p.key = key;
            p.t = 0;
            if (!rows) return;
            const rigs = rows.slice(0, 3).map(r => ({ row: r, rig: makeRig(AD.carById(r.carId), r.livery) }));
            const width = Math.max.apply(null, rigs.map(r => r.rig.size.w));
            const length = Math.max.apply(null, rigs.map(r => r.rig.size.l));
            const gap = width + 1.15;
            const deep = Math.min(length * .62, 2.6);
            const part = mesh => { mesh.userData.block = true; return mesh; };
            let top = 0;
            rigs.forEach((entry, i) => {
                const spot = BLOCKS[i];
                const side = new T.MeshStandardMaterial({ color: 0x16233a, roughness: .3, metalness: .6 });
                const front = new T.MeshStandardMaterial({ map: numberTexture(entry.row.place, spot.trim, (gap - .16) / (spot.h + .22)), roughness: .45, metalness: .25 });
                const deck = new T.MeshStandardMaterial({ color: 0x24344e, roughness: .26, metalness: .65 });
                const block = part(new T.Mesh(new T.BoxGeometry(deep, spot.h + .22, gap - .16), [front, side, deck, side, side, side]));
                block.position.set(0, spot.h / 2 - .11, spot.z * gap);
                block.receiveShadow = true;
                const trim = part(new T.Mesh(new T.BoxGeometry(deep + .04, .045, gap - .12),
                    new T.MeshStandardMaterial({ color: 0x111111, emissive: new T.Color(spot.trim), emissiveIntensity: 1.8 })));
                trim.position.set(0, spot.h - .03, spot.z * gap);
                const shade = part(new T.Mesh(new T.PlaneGeometry(entry.rig.size.l * 1.15, entry.rig.size.w * 1.35).rotateX(-Math.PI / 2),
                    new T.MeshBasicMaterial({ map: show.contact, color: 0, transparent: true, opacity: .8, depthWrite: false, fog: false })));
                shade.position.set(0, spot.h + .008, spot.z * gap);
                shade.rotation.y = -spot.psi;
                p.group.add(block, trim, shade, entry.rig.group);
                p.rigs.push({ rig: entry.rig, pose: Object.assign({}, VEHICLE, { y: spot.z * gap, z: spot.h, psi: spot.psi }) });
                top = Math.max(top, spot.h + entry.rig.size.h);
            });
            p.width = rigs.length > 1 ? gap * 3 : length;
            p.height = top;
        }

        /* ---- per frame ------------------------------------------------------------------------- */
        /* Lamps come on one after the other when the page opens; four of them are heard. */
        function lamps(now, reduced) {
            if (now - lastDraw > PAGE_GAP_MS) { openedAt = now; lampsCued = 0; }
            lastDraw = now;
            const t = reduced ? 9 : (now - openedAt) / 1000;
            const due = Math.min(LAMPS, Math.floor((t - LAMP_FIRST) / LAMP_STEP) + 1);
            while (lampsCued < due) {
                if (lampsCued % 3 === 0 && !reduced && typeof showCfg.onCue === 'function') showCfg.onCue('garage.light');
                lampsCued++;
            }
            return t;
        }

        /* Exit and entrance of the cars; returns the share of the hall light. */
        function swap(dt, reduced) {
            const s = show.swap;
            pose.x = 0; pose.vx = 0;
            if (!s) return 1;
            s.t += reduced ? 9 : dt;
            if (show.old) {
                if (s.t < SWAP_OUT) {
                    const k = clamp01(s.t / SWAP_OUT);
                    outPose.x = s.drive ? k * k * 5 : 0;
                    outPose.vx = s.drive ? 14 * k : 0;
                    show.old.update(outPose, dt, carCtx);
                    show.rig.group.visible = false;
                } else {
                    show.scene.remove(show.old.group); show.old.dispose(); show.old = null;
                    sizeStage(show.rig);
                }
            }
            if (s.t >= SWAP_OUT && s.drive) {
                const k = clamp01((s.t - SWAP_OUT) / SWAP_IN);
                pose.x = -Math.pow(1 - k, 3) * 5.2;
                pose.vx = (1 - k) * 12;
            }
            if (s.t >= SWAP_OUT + SWAP_IN) { show.swap = null; return 1; }
            return s.t < SWAP_OUT ? 1 - 0.8 * ease(s.t / SWAP_OUT) : 0.2 + 0.8 * ease((s.t - SWAP_OUT) / SWAP_IN);
        }

        function placeWheelShades(rig, visible) {
            const list = rig.wheels || [];
            for (let i = 0; i < 4; i++) {
                const shade = show.wheelShade[i], w = list[i];
                shade.visible = visible && !!w;
                if (!shade.visible) continue;
                w.node.getWorldPosition(wheelAt);
                const r = w.radius * rig.scale;
                shade.position.set(wheelAt.x, 0.016, wheelAt.z);
                shade.scale.set(r * 2.7, 1, r * 2.1);
            }
        }

        /* Draws the car alone, seen from below the floor, into the mirror target. */
        function drawMirror(cam) {
            const m = show.mirror;
            renderer.getDrawingBufferSize(bufferSize);
            const w = Math.max(4, Math.round(bufferSize.x / 2)), h = Math.max(4, Math.round(bufferSize.y / 2));
            if (m.target.width !== w || m.target.height !== h) m.target.setSize(w, h);
            m.material.uniforms.uRes.value.copy(bufferSize);
            const c = m.camera;
            c.fov = cam.fov; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far;
            c.position.set(cam.position.x, -cam.position.y, cam.position.z);
            c.lookAt(0, -show.centre, 0);
            c.updateProjectionMatrix();
            show.room.visible = show.stage.visible = show.blob.visible = show.under.visible = false;
            for (const shade of show.wheelShade) shade.userData.was = shade.visible, shade.visible = false;
            renderer.getClearColor(clearColour);
            const alpha = renderer.getClearAlpha(), shadowUpdate = renderer.shadowMap.autoUpdate;
            renderer.shadowMap.autoUpdate = false;
            renderer.setClearColor(0x000000, 0);
            renderer.setRenderTarget(m.target);
            renderer.clear();
            renderer.render(show.scene, c);
            renderer.setRenderTarget(null);
            renderer.setClearColor(clearColour, alpha);
            renderer.shadowMap.autoUpdate = shadowUpdate;
            show.room.visible = show.stage.visible = show.blob.visible = show.under.visible = true;
            for (const shade of show.wheelShade) shade.visible = shade.userData.was;
        }

        function placePodiumCamera(cam, dt, reduced, tanV, free) {
            const p = show.podium;
            p.t += dt;
            for (const item of p.rigs) item.rig.update(item.pose, dt, carCtx);
            const dist = Math.max(p.width * 0.5 / (tanV * free), (p.height + 1.2) * 0.62 / tanV);
            /* The camera settles in from a little higher and then sways. */
            const settle = reduced ? 1 : ease(p.t / 2.4);
            const a = reduced ? 0 : Math.sin(p.t * 0.21) * 0.16 + (1 - settle) * 0.55;
            const elev = 0.11 + (1 - settle) * 0.18;
            const R = dist * (1.02 + (1 - settle) * 0.22) + 1.2;
            const centre = p.height * 0.5;
            cam.position.set(Math.cos(a) * R * Math.cos(elev), centre + R * Math.sin(elev), Math.sin(a) * R * Math.cos(elev));
            cam.lookAt(0, centre + 0.45, 0);
            show.key.position.set(11, 10, 3);
            show.rim.position.set(-8, 5, -6);
        }

        function drawShowcase(dt, reduced) {
            if (!show) buildShow();
            refreshShowcase(false);
            syncPodium();
            const now = performance.now();
            const open = lamps(now, reduced);
            const time = ctx.time();
            const onPodium = !!show.podium.rigs.length;
            if (show.hold > 0) show.hold = Math.max(0, show.hold - dt);
            else if (!reduced) show.angle += dt * 0.25;
            if (show.honk > 0) show.honk = Math.max(0, show.honk - dt);
            const size = ctx.size();
            const aspect = size.w / size.h;
            const cam = show.cam;
            cam.aspect = aspect;
            cam.fov = 36;
            const tanV = Math.tan(18 * Math.PI / 180);
            const free = aspect * Math.min(1, Math.max(0.35, showCfg.frame || 1));
            carCtx.night = show.look.night || show.honk > 0;
            carCtx.reduced = reduced; carCtx.time = time;

            show.stage.visible = !onPodium;
            show.blob.visible = show.under.visible = !onPodium;
            show.rig.group.visible = !onPodium;
            if (show.old) show.old.group.visible = !onPodium;

            let level = ease(open / 1.6) * 0.65 + 0.35;
            if (onPodium) {
                placeWheelShades(show.rig, false);
                placePodiumCamera(cam, dt, reduced, tanV, free);
            } else {
                /* Fit the car's bounding sphere into the narrower of the two view angles. */
                const half = Math.min(18 * Math.PI / 180, Math.atan(tanV * free));
                const R = show.fit / Math.sin(half) * 1.02;
                /* showCfg.view = { angle, elev } pins the camera (survey and visual checks). */
                const view = showCfg.view;
                const a = view ? view.angle : show.angle, elev = view && view.elev !== undefined ? view.elev : 0.2;
                cam.position.set(Math.cos(a) * R * Math.cos(elev), show.centre + R * Math.sin(elev), Math.sin(a) * R * Math.cos(elev));
                cam.lookAt(0, show.centre, 0);
                level *= swap(dt, reduced);
                const x = pose.x, vx = pose.vx;
                Object.assign(pose, VEHICLE, showCfg.pose || null);
                pose.x += x; pose.vx = vx;
                /* The box stand-in only shows when the model does not arrive at all. */
                if (AD.assets.isStandIn(show.tpl) && now - show.since < 9000) pose.out = true;
                if (show.honk > 0 && !reduced) {
                    const k = show.honk / 0.45;
                    pose.z = Math.abs(Math.sin(k * Math.PI * 2)) * 0.14 * k;
                    pose.roll = Math.sin(k * Math.PI * 4) * 0.04 * k;
                }
                /* While the old car leaves, the new one waits out of sight. */
                if (!show.old) {
                    show.rig.update(pose, dt, carCtx);
                    show.rig.group.updateWorldMatrix(true, true);
                }
                placeWheelShades(show.rig, !show.old && !pose.out && !show.swap && !(pose.z > 0.3));
            }
            cam.updateProjectionMatrix();

            const honk = show.honk > 0 && !reduced ? show.honk / 0.45 : 0;
            show.ringMat.emissiveIntensity = (2.6 + 3.2 * honk) * level;
            show.glow.material.uniforms.uTime.value = reduced ? 0 : time;
            show.glow.material.uniforms.uGain.value = level * (0.66 + honk);
            const room = show.room.material.uniforms;
            room.uTime.value = reduced ? 0 : time;
            room.uOpen.value = open;
            room.uDim.value = level;
            show.key.intensity = 520 * level * level * (onPodium ? 1.3 : 1);
            show.rim.intensity = 3.2 * level;
            show.dome.intensity = 0.56 * level;
            show.scene.environmentIntensity = show.envBase * level;
            /* Slow light over the paint: the reflections wander and a soft lamp passes above. */
            show.scene.environmentRotation.y = reduced ? 0 : Math.sin(time * 0.17) * 0.9;
            const pass = reduced ? 0.5 : (time % 7.5) / 7.5;
            show.sweep.position.set((pass - 0.5) * 18, 7, Math.sin(pass * Math.PI) * 3 - 1);
            show.sweep.intensity = reduced ? 0 : Math.pow(Math.sin(pass * Math.PI), 4) * 1.9 * level;

            renderer.toneMapping = T.NeutralToneMapping;
            renderer.toneMappingExposure = 1.0;
            renderer.info.reset();
            if (show.mirror) {
                show.mirror.mesh.visible = !onPodium;
                if (!onPodium) {
                    show.mirror.material.uniforms.uGain.value = Math.min(1, level + 0.1);
                    drawMirror(cam);
                }
            }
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
                    refreshShowcase(false);
                }
            },
            setGl(gl) {
                if (!show) return;
                /* The mirror exists only on the upper tiers: a tier change rebuilds the hall. */
                if (!!gl.clearcoat !== !!show.mirror) { disposeShow(); return; }
                show.rig.setGl(gl);
                for (const p of show.podium.rigs) p.rig.setGl(gl);
            },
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

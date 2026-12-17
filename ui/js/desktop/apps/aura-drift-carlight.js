/* Aura Drift - car readability in the 3D renderer.
 *
 * AD.carRimFor(look)            -> { key, rim:[r,g,b], fill } shading constants for one biome (data only).
 * AD.carShade(material, rim)    adds a fresnel rim and a small albedo fill to a standard or physical
 *                               material. The constants are baked into the shader, so every car of a biome
 *                               shares one program and no uniform is touched per frame.
 * AD.createCarLights(T, scene, q, camera, look)
 *                               -> { update(race, halfOf, lampsOf), setQuality(q), dispose() }: two instanced draws for all cars,
 *                               additive lamp and tail glows (billboards, they bloom) and a headlight pool on the
 *                               road at night. halfOf(idx) is the half length of a car, lampsOf(idx) its lamp
 *                               anchors in world space ({ head: [l, r], tail: [l, r] } or null). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    const lin = hex => {
        const n = parseInt(String(hex || '#ffffff').slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(c => Math.pow(c, 2.2));
    };

    AD.carRimFor = function (look) {
        if (!look) return null;
        const h = lin(look.skyHorizon), s = lin(look.hemiSky || look.skyHorizon);
        const night = !!look.night, k = night ? 0.9 : 0.3;
        /* Horizon and dome colour, pulled towards white so a pink or teal sky does not tint the paint. */
        const rim = [0, 1, 2].map(i => (0.5 * h[i] + 0.5 * s[i]) * 0.55 * k + 0.5 * k * 0.3);
        const fill = night ? 0.16 : 0.02;
        return { key: rim.map(c => c.toFixed(2)).join(',') + '/' + fill, rim: rim, fill: fill };
    };

    AD.carShade = function (material, spec) {
        if (!material || !spec) return;
        const f = n => n.toFixed(3);
        const code = [
            '{',
            '  float agRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);',
            '  outgoingLight += vec3(' + spec.rim.map(f).join(',') + ') * agRim + diffuseColor.rgb * ' + f(spec.fill) + ';',
            '}'
        ].join('\n');
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', code + '\n#include <opaque_fragment>');
        };
        const key = 'agrim:' + spec.key;
        material.customProgramCacheKey = () => key;
    };

    const SHARED_TUNE = {
        glass: m => { m.envMapIntensity = 1.8; m.transparent = m.opacity < 0.995; m.depthWrite = !m.transparent; m.roughness = 0.05; },
        chrome: m => { m.metalness = 1; m.roughness = 0.1; m.envMapIntensity = 1.5; },
        tyre: m => { m.envMapIntensity = 0.35; },
        trim: m => { m.envMapIntensity = 0.7; },
        /* The wheel wells are plain black matte: no maps, no shine. */
        well: m => { m.envMapIntensity = 0; m.roughness = 1; m.metalness = 0; }
    };

    /* A near-black accent (Big Bertha's #2a2a2a) would turn its flames and trim into holes in the
       paint, so dark accents are lifted to a warm orange. fx uses the same colour for flames. */
    AD.accentColour = function (carDef) {
        const hex = String(carDef.accent || '#ffffff');
        const n = parseInt(hex.slice(1), 16);
        const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
        return lum < 0.3 ? '#ffa01e' : hex;
    };

    /* The paint material of a car. `src` is the template's own `paint` material (or an object with the same maps);
       a bare texture is the old atlas-only call. The atlas alpha is the livery mask: 0.5 keeps the texel, 1.0 turns it
       into paint (livery colour times the texel). Inside the mask the showroom lacquer applies (roughness, metalness and,
       on the physical tiers, the clearcoat); outside it the roughness and metalness of the model's own ORM texture
       decide and the clearcoat is zero, so glass, rubber, chrome, carbon, fabric and the driver stay what they are.
       The normal map is taken over everywhere. */
    AD.carPaint = function (T, hex, gl, vertexColors, ghost, rim, src) {
        const maps = src && src.isTexture ? { map: src } : (src || {});
        const map = maps.map || null, physical = !!gl.clearcoat;
        const base = { color: hex, vertexColors: vertexColors, map: map, roughness: physical ? 0.17 : 0.22, metalness: physical ? 0.35 : 0.30 };
        if (map && maps.normalMap) {
            base.normalMap = maps.normalMap;
            base.normalScale = maps.normalScale ? maps.normalScale.clone() : new T.Vector2(1, 1);
        }
        if (map && maps.roughnessMap) base.roughnessMap = maps.roughnessMap;
        if (map && maps.metalnessMap) base.metalnessMap = maps.metalnessMap;
        const m = physical
            ? new T.MeshPhysicalMaterial(Object.assign(base, { clearcoat: 1, clearcoatRoughness: 0.07 }))
            : new T.MeshStandardMaterial(base);
        m.envMapIntensity = physical ? 1.0 : 1.35;
        if (ghost) { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; } else if (rim && AD.carShade) AD.carShade(m, rim);
        if (map) {
            const shade = m.onBeforeCompile, key = m.customProgramCacheKey();
            m.onBeforeCompile = shader => {
                shade(shader);
                let f = shader.fragmentShader;
                f = f.replace('#include <map_fragment>', [
                    'vec4 agTexel = texture2D(map, vMapUv);',
                    'float agMask = clamp((agTexel.a - 0.5) * 2.0, 0.0, 1.0);',
                    'vec3 agPaint = diffuseColor.rgb * agTexel.rgb;',
                    'agPaint = mix(vec3(dot(agPaint, vec3(0.2126, 0.7152, 0.0722))), agPaint, 1.2);',
                    'diffuseColor.rgb = mix(agTexel.rgb, agPaint, agMask);'
                ].join('\n'));
                /* The material's roughness and metalness are the lacquer; the maps rule everything outside the mask. */
                f = f.replace('#include <roughnessmap_fragment>', [
                    'float roughnessFactor = roughness;',
                    '#ifdef USE_ROUGHNESSMAP',
                    '  roughnessFactor = mix(texture2D(roughnessMap, vRoughnessMapUv).g, roughness, agMask);',
                    '#endif'
                ].join('\n'));
                f = f.replace('#include <metalnessmap_fragment>', [
                    'float metalnessFactor = metalness;',
                    '#ifdef USE_METALNESSMAP',
                    '  metalnessFactor = mix(texture2D(metalnessMap, vMetalnessMapUv).b, metalness, agMask);',
                    '#endif'
                ].join('\n'));
                if (physical) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= agMask;\n#endif');
                shader.fragmentShader = f;
            };
            m.customProgramCacheKey = () => key + '/paint-pbr' + (maps.normalMap ? 'n' : '') + (maps.roughnessMap ? 'r' : '') + (maps.metalnessMap ? 'm' : '');
        }
        return m;
    };

    /* The 2048 px atlases are halved on the lean tiers (low, medium: no clearcoat). The shared template textures swap their
       image for a half-size canvas (and back when a rich tier asks again); the GPU copy is recreated. */
    AD.carTextureScale = function (root, half) {
        const seen = new Set();
        root.traverse(o => {
            const m = o.isMesh ? o.material : null;
            if (!m || Array.isArray(m)) return;
            for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
                const t = m[key];
                if (!t || !t.isTexture || seen.has(t)) continue;
                seen.add(t);
                const img = t.image, d = t.userData;
                if (half && !d.adFull && img && img.width >= 512 && typeof document !== 'undefined') {
                    const c = document.createElement('canvas');
                    c.width = img.width >> 1; c.height = img.height >> 1;
                    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                    d.adFull = img; t.dispose(); t.image = c; t.needsUpdate = true;
                } else if (!half && d.adFull) {
                    t.dispose(); t.image = d.adFull; d.adFull = null; t.needsUpdate = true;
                }
            }
        });
    };

    /* Shared template materials are tuned once, by their GLB name. */
    AD.carTune = function (src) {
        if (SHARED_TUNE[src.name] && !src.userData.adTuned) { SHARED_TUNE[src.name](src); src.userData.adTuned = true; }
    };

    /* Per-frame shadow-caster gate for cars on the lean tier (gl.casters 1): only cars near the camera cast, and
       only their painted shell. High tiers keep every part casting (set once by the rig). */
    const BODY = { paint: 1, paint_accent: 1 };
    AD.carCast = function (rig, near, gl) {
        if (!gl || gl.casters !== 1 || rig.castNear === near) return;
        rig.castNear = near;
        rig.group.traverse(o => { if (o.isMesh) o.castShadow = !!near && !!gl.shadows && !!BODY[o.userData.srcName]; });
    };

    /* The four wheels as one instanced draw per car. Every wheel node of a car carries the same tyre mesh, the
       right-hand ones mirrored in z; a wheel spins, so a half turn about y (hub out, no mirror) is equivalent.
       The original wheel nodes stay in the rig as the animated transforms and are only hidden. */
    AD.carWheelInst = function (T, wheels, root) {
        if (wheels.length !== 4 || wheels.some(w => !w.node.isMesh)) return null;
        const src = wheels[0].node;
        const im = new T.InstancedMesh(src.geometry, src.material, 4);
        im.frustumCulled = false;
        im.userData.srcName = src.userData.srcName || (src.material && src.material.name) || 'tyre';
        const flip = new T.Matrix4().makeRotationY(Math.PI), m = new T.Matrix4();
        for (const w of wheels) w.node.visible = false;
        root.add(im);
        return {
            mesh: im,
            sync() {
                wheels.forEach((w, i) => {
                    w.node.updateMatrix();
                    m.copy(w.node.matrix);
                    if (w.node.position.z > 0) m.multiply(flip);
                    im.setMatrixAt(i, m);
                });
                im.instanceMatrix.needsUpdate = true;
            }
        };
    };

    /* World positions of the lamp anchors of the car slot `s`: { head: [Vector3, Vector3], tail: [Vector3, Vector3], cone? }
       ([left, right]; cone only for the ice cream van), or null when its model carries no anchors. The vectors are reused between calls. */
    AD.carLampPoints = function (T, s) {
        if (!s) return null;
        const L = s.rig.lamps;
        if (!L || !L.head[0] || !L.head[1] || !L.tail[0] || !L.tail[1]) return null;
        const out = s.lampPts || (s.lampPts = { head: [new T.Vector3(), new T.Vector3()], tail: [new T.Vector3(), new T.Vector3()] });
        for (let k = 0; k < 2; k++) { L.head[k].getWorldPosition(out.head[k]); L.tail[k].getWorldPosition(out.tail[k]); }
        /* The roof cone of the ice cream van pulses at night: its glow sits in the middle of the cone. */
        const cone = s.rig.parts.cone;
        if (cone) {
            out.cone = out.cone || new T.Vector3();
            cone.getWorldPosition(out.cone);
            out.cone.y += 0.45 * s.rig.scale;
        }
        return out;
    };

    /* Exhausts of the car slot `s` for flames and smoke: { pos: [Vector3, Vector3], dir: [Vector3, Vector3], halfWidth, tail }
       ([left, right]; world positions and unit directions the gas leaves along; halfWidth and tail, the distance from the
       centre to the rear, in world metres). Null without the anchors. The vectors are reused between calls. */
    /* Opacity 0..1 of a rival for the camera: gone inside ~2.5 m, solid from 6 m, and faded while it sits between the camera and the player car. */
    AD.carCamFade = function (pose, v, lead) {
        const e = pose && pose.eye;
        if (!e || !lead) return 1;
        const ex = e[0], ey = e[1], ez = e[2], rx = v.x - ex, rz = v.y - ez, ry = (v.roadZ || 0) + 0.7 - ey;
        const d = Math.hypot(rx, ry, rz), near = Math.min(1, Math.max(0, (d - 2.5) / 3.5));
        const px = lead.x - ex, pz = lead.y - ez, pl2 = px * px + pz * pz;
        if (pl2 < 1) return near;
        const t = (rx * px + rz * pz) / pl2, side = Math.hypot(rx - px * t, rz - pz * t);
        const between = t > 0 && t < 1.05 ? Math.min(1, Math.max(0, (side - 1.4) / 1.6)) : 1;
        return Math.min(near, 0.12 + 0.88 * between);
    };

    AD.carExhaustPoints = function (T, s) {
        if (!s) return null;
        const E = s.rig.exhausts;
        if (!E || !E[0] || !E[1]) return null;
        const out = s.exhPts || (s.exhPts = { pos: [new T.Vector3(), new T.Vector3()], dir: [new T.Vector3(), new T.Vector3()], halfWidth: 0, tail: 0 });
        const d = s.rig.exhaustDir;
        for (let k = 0; k < 2; k++) {
            E[k].getWorldPosition(out.pos[k]);
            out.dir[k].set(d[0], d[1], d[2]).transformDirection(s.rig.group.matrixWorld);
        }
        out.halfWidth = s.rig.size.w / 2;
        out.tail = s.rig.size.l / 2;
        return out;
    };

    function glowTexture(T) {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.18, 'rgba(255,255,255,0.75)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.18)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 64);
        return new T.CanvasTexture(c);
    }

    /* Beam pool: u runs forward from the lamps, v across the road. Smooth near fade avoids hood glare, focused core + soft spill. */
    function beamTexture(T) {
        const W = 128, H = 64;
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        const img = g.createImageData(W, H);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const u = x / (W - 1), v = (y / (H - 1) - 0.5) * 2;
                const half = 0.22 + 0.78 * Math.pow(u, 0.75);
                const edge = clamp(1 - Math.abs(v) / half, 0, 1);
                const nearIn = clamp(u / 0.14, 0, 1);
                const prof = 0.54 * Math.pow(edge, 3.0) + 0.26 * Math.pow(edge, 1.4);
                const a = Math.min(0.46, prof * Math.pow(1 - u, 1.7) * nearIn * nearIn * (3 - 2 * nearIn));
                const i = (y * W + x) * 4;
                img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
                img.data[i + 3] = Math.round(a * 255);
            }
        }
        g.putImageData(img, 0, 0);
        return new T.CanvasTexture(c);
    }

    AD.createCarLights = function (T, scene, q, camera, look) {
        const MAX = 8, night = !!(look && look.night), headK = look && look.headlights ? look.headlights : 0.6;
        let useBeams = night && !(q && q.shadows === 0);
        const glowTex = glowTexture(T), beamTex = beamTexture(T);
        const additive = map => new T.MeshBasicMaterial({
            map: map, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        });
        const glowMat = additive(glowTex), beamMat = additive(beamTex);
        const glowGeo = new T.PlaneGeometry(1, 1);
        const beamGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
        const glows = new T.InstancedMesh(glowGeo, glowMat, MAX * 6);
        const beams = new T.InstancedMesh(beamGeo, beamMat, MAX * 5);
        for (const m of [glows, beams]) {
            m.frustumCulled = false; m.count = 0; m.renderOrder = 4;
            m.instanceMatrix.setUsage(T.DynamicDrawUsage);
            m.setColorAt(0, new T.Color(0, 0, 0));
            m.instanceColor.setUsage(T.DynamicDrawUsage);
            m.name = 'agdrift-carlights';
            scene.add(m);
        }
        const o = new T.Object3D(), col = new T.Color(), q0 = new T.Quaternion(), qB = new T.Quaternion(), e0 = new T.Euler(0, 0, 0, 'YXZ');
        const sc = new T.Vector3(), pos = new T.Vector3();

        function put(mesh, i, x, y, z, qt, sx, sy, sz, r, g, b) {
            pos.set(x, y, z); sc.set(sx, sy, sz);
            o.matrix.compose(pos, qt, sc);
            mesh.setMatrixAt(i, o.matrix);
            mesh.setColorAt(i, col.setRGB(r, g, b));
        }

        return {
            update(race, halfOf, lampsOf) {
                let gi = 0, bi = 0;
                const eye = camera.position;
                const wetBase = look && look.wet ? look.wet : 0;
                const wetNow = clamp(wetBase + (race.conditions && race.conditions.state ? race.conditions.state.wetness || 0 : 0), 0, 1);
                for (let idx = 0; idx < race.cars.length; idx++) {
                    const car = race.cars[idx], v = car.v;
                    if (v.out || v.cloak > 0 || gi + 6 > MAX * 6) continue;
                    const dx = v.x - eye.x, dz = v.y - eye.z;
                    if (dx * dx + dz * dz > 190 * 190) continue;
                    const c = Math.cos(v.psi), s = Math.sin(v.psi);
                    const half = halfOf ? halfOf(idx) : 2.2, wid = half * 0.24;
                    const braking = v.brake > 0.1 || v.handbrake || v.vx < -0.5;
                    const reversing = v.vx < -0.5;
                    /* Only a frame that draws a glow needs the anchors. */
                    const anchors = (night || braking || reversing || car.carId === 'softeis') && lampsOf ? lampsOf(idx) : null;
                    const baseZ = (v.roadZ || 0) + v.z;
                    const lift = baseZ + 0.7;
                    /* Seen from the front the lamps glow, seen from behind the tail lights do. */
                    const fx = eye.x - v.x, fz = eye.z - v.y, fl = Math.hypot(fx, fz) || 1;
                    const facing = (fx * c + fz * s) / fl;
                    const headK2 = clamp((facing + 0.15) / 0.6, 0, 1), tailK = clamp((0.25 - facing) / 0.6, 0, 1);
                    /* The glows sit on the model's own lamp anchors, 0.12 m proud of the lens so the billboard is not
                       cut by the bodywork. Without anchors (no rig) they fall back to an estimate from the car
                       length: left of the car is -z_local; in sim space the side vector is (-s, c). */
                    for (let k = 0; k < 2; k++) {
                        const side = k ? 1 : -1;
                        const h = anchors ? anchors.head[k] : null, t = anchors ? anchors.tail[k] : null;
                        const hx = h ? h.x + c * 0.04 : v.x + c * (half + 0.12) - s * wid * side;
                        const hz = h ? h.z + s * 0.04 : v.y + s * (half + 0.12) + c * wid * side;
                        const tx = t ? t.x - c * 0.04 : v.x - c * (half + 0.1) - s * wid * side;
                        const tz = t ? t.z - s * 0.04 : v.y - s * (half + 0.1) + c * wid * side;
                        if (night) put(glows, gi++, hx, h ? h.y : lift, hz, camera.quaternion, 0.45, 0.45, 1, 1.8 * headK * headK2, 1.65 * headK * headK2, 1.3 * headK * headK2);
                        if (night || braking) {
                            const big = braking ? 0.46 : 0.28;
                            put(glows, gi++, tx, t ? t.y : lift, tz, camera.quaternion, big, big, 1, (braking ? 2.4 : 1.5) * tailK, (braking ? 0.18 : 0.09) * tailK, (braking ? 0.1 : 0.05) * tailK);
                        }
                        if (!anchors && reversing && tailK > 0.05 && gi < MAX * 6) {
                            put(glows, gi++, v.x - c * (half + 0.11) - s * wid * side * 0.55, lift - 0.04, v.y - s * (half + 0.11) + c * wid * side * 0.55, camera.quaternion, 0.42, 0.42, 1, 1.5 * tailK, 1.55 * tailK, 1.7 * tailK);
                        }
                    }
                    /* One reverse lamp between the tail lights. */
                    if (anchors && reversing && tailK > 0.05 && gi < MAX * 6) {
                        const a = anchors.tail[0], b = anchors.tail[1];
                        put(glows, gi++, (a.x + b.x) / 2 - c * 0.11, (a.y + b.y) / 2 - 0.04, (a.z + b.z) / 2 - s * 0.11, camera.quaternion, 0.42, 0.42, 1, 1.5 * tailK, 1.55 * tailK, 1.7 * tailK);
                    }
                    if (car.carId === 'softeis' && (night || v.boost || v.overdrive > 0 || v.burst > 0) && gi < MAX * 6) {
                        const pulse = 0.65 + 0.35 * Math.sin((race.time || 0) * 14 + idx);
                        const cone = anchors && anchors.cone;
                        put(glows, gi++, cone ? cone.x : v.x - c * 0.15, cone ? cone.y : baseZ + 2.25, cone ? cone.z : v.y - s * 0.15, camera.quaternion, 1.1, 1.1, 1, 2.1 * pulse, 0.38 * pulse, 0.65 * pulse);
                    }
                    if (v.z < 1.2 && !v.airborne) {
                        e0.order = 'YZX';
                        e0.set(0, -v.psi, v.pitch || 0);
                        q0.setFromEuler(e0);
                        const hasUnder = v.overdrive > 0 || v.boost || v.burst > 0 || v.shield > 0 || (v.driftLevel > 0 && v.slip > 1.1);
                        if (hasUnder && bi < MAX * 5) {
                            const ur = v.overdrive > 0 ? 1.35 : v.shield > 0 ? 0.25 : v.driftLevel === 3 ? 1.35 : v.driftLevel === 2 ? 1.25 : 0.2;
                            const ug = v.overdrive > 0 ? 0.48 : v.shield > 0 ? 1.15 : v.driftLevel === 3 ? 0.22 : v.driftLevel === 2 ? 0.82 : 0.95;
                            const ub = v.overdrive > 0 ? 0.12 : v.shield > 0 ? 0.85 : v.driftLevel === 3 ? 0.88 : v.driftLevel === 2 ? 0.18 : 1.35;
                            /* A plain nitro or burst glows in the flame colour; every glow is kept low so the underside stays visible. */
                            const flame = !(v.overdrive > 0 || v.shield > 0 || v.driftLevel >= 2) && (v.boost || v.burst > 0);
                            const ug2 = 0.3 * (flame ? 1 : 1);
                            put(beams, bi++, v.x - c * half * 0.85, baseZ + 0.08, v.y - s * half * 0.85, q0, half * 1.5, 1, half * 1.15, (flame ? 1.1 : ur) * ug2, (flame ? 0.42 : ug) * ug2, (flame ? 0.1 : ub) * ug2);
                        }
                        if (useBeams && bi + 2 <= MAX * 5) {
                            const bk = clamp(0.45 + headK * 0.25, 0.4, 0.9);
                            for (const side of [-1, 1]) {
                                const lat = half * 0.36 * side;
                                e0.set(0, -v.psi - side * 0.035, v.pitch || 0);
                                qB.setFromEuler(e0);
                                put(beams, bi++, v.x + c * (half + 0.25) - s * lat, baseZ + 0.085, v.y + s * (half + 0.25) + c * lat, qB, 16 + 9 * headK, 1, 2.35, 0.56 * bk, 0.52 * bk, 0.42 * bk);
                            }
                        }
                        /* Tail lamps on the road: a dry road only shows a faint, short glow while braking; a wet road
                           mirrors each lamp in a long, narrow streak (longer and redder under the brakes). */
                        const wetK = clamp((wetNow - 0.22) / 0.55, 0, 1);
                        if (wetK > 0.02 && (night || braking) && bi + 2 <= MAX * 5) {
                            const rk = (braking ? 0.62 : 0.2) * wetK, len = (braking ? 6.5 : 3.6) * (0.55 + 0.45 * wetK);
                            e0.set(0, -v.psi + Math.PI, -(v.pitch || 0));
                            qB.setFromEuler(e0);
                            for (let k = 0; k < 2; k++) {
                                const side = k ? 1 : -1, t = anchors ? anchors.tail[k] : null;
                                const tx = t ? t.x : v.x - c * (half + 0.06) - s * wid * side, tz = t ? t.z : v.y - s * (half + 0.06) + c * wid * side;
                                put(beams, bi++, tx, baseZ + 0.07, tz, qB, len, 1, 0.75, 0.9 * rk, 0.06 * rk, 0.03 * rk);
                            }
                        } else if (braking && bi < MAX * 5) {
                            e0.set(0, -v.psi + Math.PI, -(v.pitch || 0));
                            qB.setFromEuler(e0);
                            put(beams, bi++, v.x - c * (half + 0.06), baseZ + 0.07, v.y - s * (half + 0.06), qB, 1.9, 1, half * 1.1, 0.2, 0.025, 0.012);
                        }
                    }
                }
                glows.count = gi; beams.count = bi;
                glows.visible = gi > 0; beams.visible = bi > 0;
                for (const m of [glows, beams]) {
                    m.instanceMatrix.needsUpdate = true;
                    if (m.instanceColor) m.instanceColor.needsUpdate = true;
                }
            },
            setQuality(next) { q = next; useBeams = night && !(q && q.shadows === 0); },
            dispose() {
                for (const m of [glows, beams]) { m.removeFromParent(); m.dispose(); }
                glowGeo.dispose(); beamGeo.dispose(); glowMat.dispose(); beamMat.dispose(); glowTex.dispose(); beamTex.dispose();
            }
        };
    };
})();

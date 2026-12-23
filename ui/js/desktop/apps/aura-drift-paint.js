/* Aura Drift - car surfaces: lacquer, metallic flakes, sliding roadside light, lamp lenses, the camera
 * fade and the contact shadow. Render side only.
 *
 * AD.carRimFor(look, biomeId)   -> thin rim colour and the roadside lights of one biome (data only).
 * AD.carPaint(T, hex, gl, vertexColors, ghost, rim, src, drive)  the paint material of a car. `drive.travel`
 *                               is the distance the car has rolled; the roadside reflections slide with it.
 * AD.carLens(material, gain)    glass lens with a bright core for head and tail lamps.
 * AD.carEnvHook(mesh)           makes a car mesh mirror the structured car environment (envmap.js).
 * AD.carFader(T, root)          -> { set(alpha), dispose() }: a clean see-through car (depth first, then one blended layer).
 * AD.carShadowTexture(T, rig)   soft contact shadow of one car model, tight under its four tyres. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    const lin = hex => {
        const n = parseInt(String(hex || '#ffffff').slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(c => Math.pow(c, 2.2));
    };

    /* rim: colour and strength of the thin edge light. lamps: two alternating roadside light colours and
       their strength (night). shade: depth of the tree and cloud shadows that run over the body by day. */
    const BIOME = {
        alpine: { rim: ['#5fa8ff', 0.22], shade: 0.34 },
        desert: { rim: ['#6fb4f0', 0.2], shade: 0.14 },
        forest: { rim: ['#7fd0d8', 0.2], shade: 0.42 },
        salt: { rim: ['#8fc4ff', 0.18], shade: 0.1 },
        harbour: { rim: ['#2de2ff', 0.35], lamps: ['#ffd9a0', '#ff4fa3', 1.2] },
        metro: { rim: ['#8a6cff', 0.32], lamps: ['#31f5ff', '#e8d8ff', 1.1] },
        industry: { rim: ['#ff8a30', 0.3], lamps: ['#ff9a38', '#ffc070', 1.2] },
        glacier: { rim: ['#6fc8ff', 0.35], lamps: ['#46e8a0', '#60a8ff', 0.6] }
    };

    AD.carRimFor = function (look, biomeId) {
        if (!look) return null;
        const b = BIOME[biomeId] || (look.night ? BIOME.harbour : BIOME.alpine);
        const L = b.lamps;
        return {
            rim: lin(b.rim[0]).map(c => c * b.rim[1]),
            lampA: lin(L ? L[0] : '#000000').map(c => c * (L ? L[2] : 0)),
            lampB: lin(L ? L[1] : '#000000').map(c => c * (L ? L[2] : 0)),
            shade: b.shade || 0,
            fill: look.night ? 0.05 : 0
        };
    };
    const STUDIO = { rim: lin('#99d9ff').map(c => c * 0.25), lampA: [0, 0, 0], lampB: [0, 0, 0], shade: 0, fill: 0 };

    const VERT_PARS = 'varying vec3 vAgP; varying vec3 vAgN; varying vec3 vAgV;';
    const VERT_MAIN = [
        'vAgP = position; vAgN = objectNormal;',
        'vAgV = transpose(mat3(modelMatrix)) * (cameraPosition - (modelMatrix * vec4(transformed, 1.0)).xyz);'
    ].join('\n');
    const FRAG_PARS = [
        VERT_PARS,
        'uniform vec3 uAgRim; uniform vec3 uAgLampA; uniform vec3 uAgLampB; uniform float uAgShade; uniform float uAgFill; uniform float uAgTravel;',
        'float agMask = 1.0; float agGlass = 0.0;',
        'vec3 agHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }',
        'float agNoise(vec2 p) {',
        '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(agHash(i.xyx).x, agHash((i + vec2(1.0, 0.0)).xyx).x, f.x), mix(agHash((i + vec2(0.0, 1.0)).xyx).x, agHash((i + 1.0).xyx).x, f.x), f.y);',
        '}'
    ].join('\n');
    /* Deeper, more saturated colour towards grazing angles. */
    const FRAG_DEPTH = [
        'float agNV = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
        '{',
        '  vec3 base = diffuseColor.rgb;',
        '  float peak = max(max(base.r, base.g), max(base.b, 1e-4));',
        '  vec3 deep = base * pow(clamp(base / peak, 0.0, 1.0), vec3(1.1));',
        '  diffuseColor.rgb = mix(base, deep * mix(1.0, 0.45, pow(1.0 - agNV, 1.3)), agMask * mix(0.55, 1.0, 1.0 - agNV));',
        '}'
    ].join('\n');
    /* The grain of the metallic flakes, faded out before a flake gets smaller than a pixel. */
    const FRAG_GRAIN = [
        '#ifdef AG_RICH',
        'vec3 agCell = vAgP * 150.0;',
        'float agNear = 1.0 - smoothstep(0.55, 1.3, max(length(dFdx(agCell)), length(dFdy(agCell))));',
        'vec3 agRnd = agHash(floor(agCell));',
        'diffuseColor.rgb *= 1.0 + (agRnd.x - 0.5) * 0.36 * agNear * agMask;',
        '#endif'
    ].join('\n');
    /* A faint orange-peel ripple in the clearcoat: highlights break up like on a real sprayed panel. */
    const FRAG_PEEL = [
        '#if defined(AG_RICH) && defined(USE_CLEARCOAT)',
        '{',
        '  vec3 q = vAgP * 34.0;',
        '  float far = 1.0 - smoothstep(0.5, 1.4, length(fwidth(q)));',
        '  clearcoatNormal = normalize(clearcoatNormal + far * 0.016 * agMask * vec3(sin(q.y + 1.7 * sin(q.z)), sin(q.z + 1.7 * sin(q.x)), sin(q.x + 1.7 * sin(q.y))));',
        '}',
        '#endif'
    ].join('\n');
    const FRAG_LIGHT = [
        '{',
        '  float fres = pow(1.0 - agNV, 5.0);',
        '  outgoingLight += uAgRim * fres + diffuseColor.rgb * uAgFill;',
        '  #ifdef AG_RICH',
        /* Flakes: every cell is a tiny mirror with its own tilt, so the glitter moves with sun and camera. */
        '  #if NUM_DIR_LIGHTS > 0',
        '  vec3 nf = normalize(normal + (agRnd - 0.5) * 0.9);',
        '  vec3 hv = normalize(directionalLights[0].direction + normalize(vViewPosition));',
        '  outgoingLight += (diffuseColor.rgb * 0.8 + 0.04) * directionalLights[0].color * pow(clamp(dot(nf, hv), 0.0, 1.0), 60.0) * agNear * agMask * 0.9;',
        '  #endif',
        /* Roadside lights and shadows in car space (x forward, y up): where the mirrored ray meets the
           lamp plane 5 m up, moved along by the distance the car has rolled. */
        '  vec3 on = normalize(vAgN), ov = normalize(vAgV);',
        '  vec3 r = reflect(-ov, on);',
        '  float up = smoothstep(0.05, 0.3, r.y);',
        '  vec3 hit = vAgP + r * ((5.0 - vAgP.y) / max(r.y, 0.12));',
        '  float x = hit.x + uAgTravel;',
        '  float barD = (fract(x / 17.0) - 0.5) * 17.0 / 0.75;',
        '  float bar = exp(-barD * barD) * (1.0 - smoothstep(3.0, 11.0, abs(hit.z)));',
        '  vec3 tint = mod(floor(x / 17.0), 2.0) < 0.5 ? uAgLampA : uAgLampB;',
        '  outgoingLight += tint * bar * up * (0.3 + 0.7 * pow(1.0 - agNV, 2.0)) * max(agMask, agGlass);',
        '  float leaf = smoothstep(0.42, 0.72, agNoise(vec2(x * 0.22, hit.z * 0.3)) * 0.7 + agNoise(vec2(x * 0.8, hit.z * 0.9)) * 0.3);',
        '  outgoingLight *= 1.0 - uAgShade * leaf * smoothstep(-0.1, 0.5, on.y);',
        '  #endif',
        '}'
    ].join('\n');

    /* The paint material of a car. `src` is the template's own `paint` material (or an object with the same maps);
       a bare texture is the old atlas-only call. The atlas alpha is the livery mask: 0.5 keeps the texel, 1.0 turns it
       into paint (livery colour times the texel). Inside the mask the showroom lacquer applies; outside it the model's
       own ORM texture decides, and only smooth dark texels (the windows) keep a clearcoat. */
    AD.carPaint = function (T, hex, gl, vertexColors, ghost, rim, src, drive) {
        const maps = src && src.isTexture ? { map: src } : (src || {});
        const map = maps.map || null, physical = !!gl.clearcoat;
        const base = { color: hex, vertexColors: vertexColors, map: map, roughness: physical ? 0.3 : 0.26, metalness: physical ? 0.55 : 0.4 };
        if (map && maps.normalMap) {
            base.normalMap = maps.normalMap;
            base.normalScale = maps.normalScale ? maps.normalScale.clone() : new T.Vector2(1, 1);
        }
        if (map && maps.roughnessMap) base.roughnessMap = maps.roughnessMap;
        if (map && maps.metalnessMap) base.metalnessMap = maps.metalnessMap;
        const m = physical
            ? new T.MeshPhysicalMaterial(Object.assign(base, { clearcoat: 1, clearcoatRoughness: 0.025 }))
            : new T.MeshStandardMaterial(base);
        m.userData.agEnvK = physical ? 1.0 : 1.25;
        if (ghost) { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; return m; }
        const s = rim || STUDIO;
        const v3 = a => ({ value: new T.Vector3(a[0], a[1], a[2]) });
        const uniforms = { uAgRim: v3(s.rim), uAgLampA: v3(s.lampA), uAgLampB: v3(s.lampB), uAgShade: { value: s.shade }, uAgFill: { value: s.fill }, uAgTravel: drive ? drive.travel : { value: 0 } };
        m.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\n' + VERT_PARS)
                .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
            let f = shader.fragmentShader;
            f = f.replace('#include <common>', (physical ? '#define AG_RICH\n' : '') + '#include <common>\n' + FRAG_PARS);
            if (map) {
                f = f.replace('#include <map_fragment>', [
                    'vec4 agTexel = texture2D(map, vMapUv);',
                    'agMask = clamp((agTexel.a - 0.5) * 2.0, 0.0, 1.0);',
                    'vec3 agPaint = diffuseColor.rgb * agTexel.rgb;',
                    'agPaint = mix(vec3(dot(agPaint, vec3(0.2126, 0.7152, 0.0722))), agPaint, 1.2);',
                    'diffuseColor.rgb = mix(agTexel.rgb, max(agPaint, 0.0), agMask);'
                ].join('\n'));
                /* The material's roughness and metalness are the lacquer; the maps rule everything outside the mask. */
                f = f.replace('#include <roughnessmap_fragment>', [
                    'float roughnessFactor = roughness;',
                    '#ifdef USE_ROUGHNESSMAP',
                    '  float agOrm = texture2D(roughnessMap, vRoughnessMapUv).g;',
                    '  agGlass = (1.0 - agMask) * (1.0 - smoothstep(0.2, 0.42, agOrm)) * (1.0 - smoothstep(0.08, 0.3, dot(agTexel.rgb, vec3(0.333))));',
                    '  roughnessFactor = mix(mix(agOrm, 0.22, agGlass), roughness, agMask);',
                    '#endif'
                ].join('\n'));
                f = f.replace('#include <metalnessmap_fragment>', [
                    'float metalnessFactor = metalness;',
                    '#ifdef USE_METALNESSMAP',
                    '  metalnessFactor = mix(texture2D(metalnessMap, vMetalnessMapUv).b, metalness, agMask);',
                    '#endif'
                ].join('\n'));
                if (physical) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= max(agMask, agGlass * 0.45);\n#endif');
            }
            f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_DEPTH + '\n' + FRAG_GRAIN);
            f = f.replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + FRAG_PEEL);
            shader.fragmentShader = f.replace('#include <opaque_fragment>', FRAG_LIGHT + '\n#include <opaque_fragment>');
        };
        const key = 'agcar:' + (physical ? 'rich' : 'lean') + (map ? 'm' : '') + (maps.normalMap ? 'n' : '') + (maps.roughnessMap ? 'r' : '') + (maps.metalnessMap ? 'm' : '');
        m.customProgramCacheKey = () => key;
        return m;
    };

    AD.carLens = function (material, gain) {
        material.roughness = 0.04;
        material.userData.agEnvK = 1.8;
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', [
                '#include <emissivemap_fragment>',
                '{',
                '  float agFace = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);',
                '  totalEmissiveRadiance *= 0.45 + ' + gain.toFixed(2) + ' * agFace * agFace * agFace;',
                '}'
            ].join('\n'));
        };
        const key = 'aglens:' + gain.toFixed(2);
        material.customProgramCacheKey = () => key;
    };

    /* The car maps hang on the scene environment (envmap.js). The race scene has fog, the garage none:
       that picks the outdoor map or the studio. Runs before the mesh is drawn, so no other module
       has to hand anything to the rigs. */
    function useCarEnv(renderer, scene, camera, geometry, m) {
        const tex = scene.environment, ag = tex && tex.userData.agEnv;
        if (!ag || !m || m.envMapIntensity === undefined) return;
        if (m.userData.agEnvK === undefined) m.userData.agEnvK = m.envMapIntensity;
        const studio = !scene.fog;
        m.envMap = studio ? ag.studio : ag.outdoor;
        /* Weather dims and lightning brightens the scene environment; the car follows. */
        m.envMapIntensity = m.userData.agEnvK * (studio ? 1 : ag.level * scene.environmentIntensity / ag.base);
    }
    AD.carEnvHook = function (mesh) { mesh.onBeforeRender = useCarEnv; };

    /* A fading car must not turn into noise or show its insides: one depth-only pass lays down the nearest
       surface, then the car is blended over the picture once with a constant alpha. The materials stay
       "opaque" for three (same programs, so fading never recompiles) and are drawn after the rest. */
    AD.carFader = function (T, root) {
        const depth = new T.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        let parts = null, last = 1;
        function arm() {
            parts = [];
            const found = [];
            root.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material)) found.push(o); });
            for (const mesh of found) {
                const twin = mesh.isInstancedMesh ? new T.InstancedMesh(mesh.geometry, depth, mesh.count) : new T.Mesh(mesh.geometry, depth);
                if (mesh.isInstancedMesh) { twin.instanceMatrix = mesh.instanceMatrix; twin.frustumCulled = false; }
                twin.renderOrder = 49; twin.visible = false;
                mesh.add(twin);
                parts.push({ mesh: mesh, twin: twin, shared: mesh.material, own: null });
            }
        }
        return {
            set(alpha) {
                const a = alpha > 0.995 ? 1 : Math.max(0, alpha);
                if (a === last) return;
                last = a;
                if (!parts) arm();
                const clear = a < 1;
                for (const p of parts) {
                    /* Template materials are shared between cars: a fading car draws its own copies. */
                    if (clear && !p.own) {
                        p.own = p.shared.clone();
                        p.own.onBeforeCompile = p.shared.onBeforeCompile;
                        p.own.customProgramCacheKey = p.shared.customProgramCacheKey;
                        /* The first draw uses the normal state, so the copy picks up the program that is already
                           linked; from the second draw on it blends with the constant alpha. */
                        const own = p.own;
                        p.mesh.onAfterRender = () => { own.blending = T.CustomBlending; };
                        p.own.blendSrc = T.ConstantAlphaFactor; p.own.blendDst = T.OneMinusConstantAlphaFactor;
                        p.own.blendSrcAlpha = T.ZeroFactor; p.own.blendDstAlpha = T.OneFactor;
                    }
                    if (clear) {
                        p.own.color.copy(p.shared.color);
                        if (p.own.emissive) { p.own.emissive.copy(p.shared.emissive); p.own.emissiveIntensity = p.shared.emissiveIntensity; }
                        p.own.blendAlpha = a;
                        /* Below 2 % the car is gone. */
                        p.own.visible = a > 0.02;
                    }
                    p.mesh.material = clear ? p.own : p.shared;
                    p.mesh.renderOrder = clear ? 50 : 0;
                    p.twin.visible = clear && a > 0.02;
                }
            },
            dispose() {
                if (parts) for (const p of parts) {
                    p.mesh.material = p.shared;
                    p.twin.removeFromParent();
                    if (p.twin.isInstancedMesh) p.twin.dispose();
                    if (p.own) p.own.dispose();
                }
                depth.dispose();
            }
        };
    };

    const shadows = new Map();
    /* Canvas texture (alpha) that covers 1.3 x the car length and 1.45 x its width, like the blob plane. */
    AD.carShadowTexture = function (T, rig) {
        /* a stand-in model has no wheel nodes: its shadow must not stay for the real one */
        const key = rig.id + '/' + rig.wheels.length, known = shadows.get(key);
        if (known) return known;
        const W = 256, H = 128, c = document.createElement('canvas');
        c.width = W; c.height = H;
        const g = c.getContext('2d');
        const sx = W / (rig.size.l / rig.scale * 1.3), sz = H / (rig.size.w / rig.scale * 1.45);
        /* Soft shapes: the shape itself is drawn far off the canvas, only its blurred shadow lands on it. */
        const soft = (x, y, w, h, blur, alpha) => {
            g.shadowColor = 'rgba(0,0,0,' + alpha + ')'; g.shadowBlur = blur; g.shadowOffsetX = W * 2;
            g.beginPath();
            g.roundRect(x - w / 2 - W * 2, y - h / 2, w, h, Math.min(w, h) * 0.45);
            g.fill();
        };
        g.fillStyle = '#000';
        soft(W / 2, H / 2, W * 0.76, H * 0.7, 20, 0.5);
        soft(W / 2, H / 2, W * 0.68, H * 0.52, 14, 0.55);
        for (const wheel of rig.wheels) {
            const p = wheel.node.position, x = W / 2 + p.x * sx, y = H / 2 + p.z * sz, len = wheel.radius * 1.5 * sx;
            soft(x, y, len, H * 0.17, 9, 0.9);
            soft(x, y, len * 0.6, H * 0.11, 4, 0.95);
        }
        const tex = new T.CanvasTexture(c);
        shadows.set(key, tex);
        return tex;
    };

    AD.paintReady = true;
})();

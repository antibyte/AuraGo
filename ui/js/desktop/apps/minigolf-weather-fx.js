import * as THREE from 'three';
import { MAX_PUDDLES } from './minigolf-weather.js';

// Rain, ash or snow streaks and puddles for one scene. Both are decoration: the physics owns the
// braking, this only shows it. The streaks are animated on the GPU from the shared
// shader clock, the puddles are one instanced disc per validated puddle.
const RAIN_BOX = new THREE.Vector3(46, 22, 46);
const RAIN_LENGTH = 0.85;
// Dark wet ground under the reflection; sRGB, so the puddle reads as water and not as a hole.
const PUDDLE_DEEP = 0x263330;

const RAIN_VERT = `attribute float aTail;
uniform float golfTime; uniform vec3 uCenter; uniform vec3 uBox; uniform vec3 uSlant; uniform float uLength; uniform float uSpeed;
varying float vFade;
void main() {
    float fall = (0.8 + 0.4 * fract(position.z * 7.31)) * uSpeed;
    vec3 p = vec3(position.x, fract(position.z - golfTime * fall * 0.55), position.y) * uBox;
    p.xz += uSlant.xz * (uBox.y - p.y);
    p = mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5 + uCenter;
    p += vec3(-uSlant.x, 1.0, -uSlant.z) * uLength * aTail;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vFade = (1.0 - 0.8 * aTail) * smoothstep(1.5, 5.0, -mv.z) * (1.0 - smoothstep(26.0, 42.0, -mv.z));
}`;
const RAIN_FRAG = `uniform vec3 uColor; uniform float uOpacity; varying float vFade;
void main() {
    gl_FragColor = vec4(uColor, vFade * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

const PUDDLE_VERT = `attribute float aSeed;
varying vec2 vLocal; varying vec3 vWorld; varying float vSeed;
#include <fog_pars_vertex>
void main() {
    vLocal = position.xz; vSeed = aSeed;
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;
const PUDDLE_FRAG = `uniform vec3 uSky; uniform vec3 uDeep; uniform vec3 uSunDir; uniform vec3 uSunColor;
uniform float uRain; uniform float golfTime; uniform float golfMotion;
varying vec2 vLocal; varying vec3 vWorld; varying float vSeed;
#include <fog_pars_fragment>
float rippleHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
    // An uneven outline that stays inside the physics circle of the puddle.
    float angle = atan(vLocal.y, vLocal.x);
    float wobble = sin(angle * 3.0 + vSeed * 6.283) * 0.07 + sin(angle * 5.0 - vSeed * 9.42) * 0.045;
    float mask = 1.0 - smoothstep(0.76 + wobble, 0.95 + wobble, length(vLocal));
    if (mask < 0.01) discard;
    vec3 view = normalize(cameraPosition - vWorld);
    float fresnel = pow(1.0 - clamp(view.y, 0.0, 1.0), 2.4);
    vec3 color = mix(uDeep, uSky, 0.2 + 0.62 * fresnel);
    color += uSunColor * pow(max(normalize(uSunDir + view).y, 0.0), 160.0);
    // Rain drops ring on the surface; one expanding ring per cell of a world grid.
    float rain = uRain * golfMotion;
    if (rain > 0.0) {
        vec2 cell = vWorld.xz * 3.4, local = fract(cell) - 0.5;
        float pick = rippleHash(floor(cell)), phase = fract(golfTime * (0.7 + 0.6 * pick) + pick * 7.0);
        float ring = smoothstep(0.05, 0.0, abs(length(local) - phase * 0.42)) * (1.0 - phase);
        color += uSky * ring * 0.5 * rain;
    }
    gl_FragColor = vec4(color, mask * 0.88);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function createWeatherFx(parent, state) {
    const group = new THREE.Group();
    group.name = 'aurago-weather';
    parent.add(group);

    // Two vertices per streak share one seed; aTail marks the upper end.
    const maxStreaks = 1600, seeds = new Float32Array(maxStreaks * 6), tails = new Float32Array(maxStreaks * 2);
    for (let i = 0; i < maxStreaks; i++) {
        const x = Math.random(), y = Math.random(), z = Math.random();
        seeds.set([x, y, z, x, y, z], i * 6);
        tails[i * 2 + 1] = 1;
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    rainGeometry.setAttribute('aTail', new THREE.BufferAttribute(tails, 1));
    const rainUniforms = {
        golfTime: state.golfTime, uCenter: { value: new THREE.Vector3(0, 9, 0) }, uBox: { value: RAIN_BOX.clone() }, uSlant: { value: new THREE.Vector3() },
        uLength: { value: RAIN_LENGTH }, uSpeed: { value: 1 }, uColor: { value: new THREE.Color(0xcfe4f2) }, uOpacity: { value: 0.3 }
    };
    const rainMaterial = new THREE.ShaderMaterial({ uniforms: rainUniforms, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false });
    const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
    rain.name = 'weather-rain'; rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 3;
    group.add(rain);

    const puddleGeometry = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
    puddleGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUDDLES), 1));
    const puddleUniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uSky: { value: new THREE.Color(0xffffff) }, uDeep: { value: new THREE.Color(PUDDLE_DEEP) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(0x000000) }, uRain: { value: 0 }
    }]);
    puddleUniforms.golfTime = state.golfTime;
    puddleUniforms.golfMotion = state.golfMotion;
    const puddleMaterial = new THREE.ShaderMaterial({
        uniforms: puddleUniforms, vertexShader: PUDDLE_VERT, fragmentShader: PUDDLE_FRAG, transparent: true, depthWrite: false, fog: true,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4
    });
    const puddles = new THREE.InstancedMesh(puddleGeometry, puddleMaterial, MAX_PUDDLES);
    puddles.name = 'weather-puddles'; puddles.count = 0; puddles.renderOrder = 1; puddles.frustumCulled = false;
    group.add(puddles);

    const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let capacity = maxStreaks, wanted = 0, reduced = false, rainOn = 0;

    return {
        group,
        // look: the look in use (see weatherLook), condition: the weather of the hole or null.
        setLook(look, condition) {
            puddleUniforms.uSky.value.set(look.sky.horizon);
            puddleUniforms.uSunDir.value.fromArray(look.sun.direction).normalize();
            puddleUniforms.uSunColor.value.set(look.sun.color).multiplyScalar(Math.min(1, look.sun.intensity / 2.6) * 0.6);
            const raining = condition?.kind === 'rain' || condition?.kind === 'storm';
            rainOn = raining ? Math.min(1, 0.35 + 0.65 * condition.intensity) : 0;
            puddleUniforms.uRain.value = condition?.kind === 'storm' ? 1 : raining ? 0.6 : 0;
            wanted = Math.round(capacity * rainOn);
            // Ash falls slower, shorter and darker than rain; snow drifts slowest, white and denser.
            const ash = !!condition?.ash, snow = !!condition?.snow;
            rainUniforms.uColor.value.set(ash ? 0x9a938c : snow ? 0xffffff : 0xcfe4f2);
            rainUniforms.uLength.value = ash ? 0.22 : snow ? 0.14 : RAIN_LENGTH;
            rainUniforms.uSpeed.value = ash ? 0.32 : snow ? 0.22 : 1;
            rainUniforms.uOpacity.value = ash ? 0.3 + 0.3 * rainOn : snow ? 0.45 + 0.4 * rainOn : 0.2 + 0.22 * rainOn;
            const wind = condition?.wind;
            rainUniforms.uSlant.value.set((wind?.x || 0) * 0.09, 0, (wind?.z || 0) * 0.09);
        },
        // list: [{ x, y, z, r }] as validated by the physics.
        setPuddles(list) {
            const count = Math.min(MAX_PUDDLES, list?.length || 0), seed = puddleGeometry.getAttribute('aSeed');
            for (let i = 0; i < count; i++) {
                const puddle = list[i];
                rotation.setFromAxisAngle(up, (i * 2.399963) % (Math.PI * 2));
                matrix.compose(position.set(puddle.x, puddle.y + 0.008, puddle.z), rotation, size.setScalar(puddle.r));
                puddles.setMatrixAt(i, matrix);
                seed.setX(i, ((i * 0.6180339887) % 1));
            }
            puddles.count = count;
            puddles.instanceMatrix.needsUpdate = true;
            seed.needsUpdate = true;
        },
        // The tier scales the streak budget through its particle cap (60, 160, 320).
        setTier(cfg) { capacity = Math.min(maxStreaks, Math.max(200, Math.round((cfg?.particles || 160) * 5))); wanted = Math.round(capacity * rainOn); },
        setReduced(value) { reduced = !!value; },
        // center: the camera target; the rain box follows it and wraps its streaks around it.
        update(dt, center, motion) {
            rainUniforms.uCenter.value.set(center.x, center.y + 9, center.z);
            const visible = wanted > 0 && motion && !reduced;
            rain.visible = visible;
            rainGeometry.setDrawRange(0, wanted * 2);
        },
        stats() { return { rain: rain.visible ? wanted : 0, puddles: puddles.count }; },
        dispose() {
            group.removeFromParent();
            rainGeometry.dispose(); rainMaterial.dispose(); puddleGeometry.dispose(); puddleMaterial.dispose(); puddles.dispose();
        }
    };
}

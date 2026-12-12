import * as THREE from 'three';

const OPEN_VERT = `varying vec3 vGolfWorld;
#include <fog_pars_vertex>
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vGolfWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;
const OPEN_FRAG = `uniform vec3 shallow; uniform vec3 deep; uniform vec3 foam; uniform vec3 skyColor; uniform float inner; uniform float outer; uniform float glints; uniform float uLava; uniform float uIce;
uniform float golfTime; uniform float golfMotion; uniform float golfWaterMotion;
uniform vec2 uIslandCenter; uniform vec2 uIslandHalf; uniform float uIslandPower; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uHasIsland;
varying vec3 vGolfWorld;
#include <fog_pars_fragment>
float waterField(vec2 p, float t) {
    float a = sin(p.x * 1.3 + t * 0.9) * sin(p.y * 1.1 - t * 0.7);
    float b = 0.5 * sin((p.x + p.y) * 2.7 + t * 1.6);
    float c = 0.25 * cos(p.x * 3.9 - p.y * 2.3 + t * 1.35);
    return a + b + c;
}
float grain(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float surfaceNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(grain(i), grain(i + vec2(1,0)), f.x),
               mix(grain(i + vec2(0,1)), grain(i + vec2(1)), f.x), f.y);
}
// The molten channels extend across several plates. Broad slow folds drive
// the current, narrow cracks pick out hotter edges through the cooled crust.
vec3 caldera(vec2 p, float t, float depth) {
    vec2 drift = vec2(0.07, -0.035) * t;
    float folds = surfaceNoise(p * 0.21 + drift);
    float chips = surfaceNoise(p * 1.43 - drift);
    vec2 q = p * vec2(.15, .235) + drift + .69 * vec2(folds, surfaceNoise(p * .31 + 17.0));
    float field = surfaceNoise(q) * .68 + surfaceNoise(q * 2.17 + chips * .15) * .25 + .07 * chips;
    float width = abs(field - .46);
    float hot = 1.0 - smoothstep(.005, .125, width);
    float fire = (1.0 - smoothstep(.0, .033, width)) * smoothstep(.29, .74, chips);
    vec3 basalt = deep * (.5 + folds * .62 + .5 * chips);
    vec3 current = shallow * (.5 + folds * .52) + foam * fire;
    return mix(basalt, current, hot * hot) * mix(.97, .24, depth) + deep * .26;
}
void main() {
    float t = golfTime * golfMotion * golfWaterMotion;
    float depth = smoothstep(inner, outer, length(vGolfWorld.xz));
    if (uHasIsland > 0.5) {
        vec2 rel = max(vec2(1e-5), abs(vGolfWorld.xz - uIslandCenter) / uIslandHalf);
        float isleD = pow(pow(rel.x, uIslandPower) + pow(rel.y, uIslandPower), 1.0 / uIslandPower);
        depth = smoothstep(0.95, 2.35, isleD);
    }
    vec2 wp = vGolfWorld.xz;
    float camDist = length(cameraPosition.xz - wp);
    float distFade = 1.0 - smoothstep(20.0, 65.0, camDist);
    vec3 color;
    if (uLava > 0.5) {
        color = caldera(wp, t, depth);
    } else {
        float wave = waterField(wp, t) * distFade;
        float eps = 0.12;
        float dwDx = (waterField(wp + vec2(eps, 0.0), t) * distFade - wave) / eps;
        float dwDz = (waterField(wp + vec2(0.0, eps), t) * distFade - wave) / eps;
        vec3 n = normalize(vec3(-dwDx * 0.045, 1.0, -dwDz * 0.045));
        vec3 view = normalize(cameraPosition - vGolfWorld);
        vec3 halfVec = normalize(uSunDir + view);
        float specCore = pow(max(dot(n, halfVec), 0.0), 96.0) * 1.45;
        if (uIce > 0.5) {
            // Dark channels between the snow floes, streaked by wind along the fjord.
            float plume = surfaceNoise(wp * .16 + .14 * wave);
            float wind = surfaceNoise(wp * vec2(.56, 2.8) + .21 * plume + vec2(.13 * t, 0));
            float jade = (1.0 - smoothstep(.0, .89, depth)) * (.17 + .53 * plume);
            color = mix(deep, shallow, jade) * (.8 + .23 * wind + .06 * wave);
            color += foam * (.13 * smoothstep(.75, .94, wind) + .6 * specCore * glints) * distFade;
        } else {
            // Sand bars, deep channels and ribbons of reflected light on the reef.
            float reef = surfaceNoise(wp * .21 + .12 * wave);
            float sand = surfaceNoise(wp * .073 + .32 * reef);
            float shelf = smoothstep(.0, .96, depth + .48 * (.76 - reef) + .42 * (.5 - sand));
            color = mix(shallow, deep, shelf) * (.72 + .35 * sand + .19 * reef + .022 * wave);
            float caustic = surfaceNoise(wp * .94 + .53 * reef + .11 * wave);
            float glimmer = surfaceNoise(wp * vec2(.68, 3.1) + caustic * .24 + vec2(.11, .26) * t);
            color += foam * (.072 * (1.0 - smoothstep(.0, .058, abs(caustic - .47))) * (1.0 - shelf)
                + .14 * smoothstep(.81, .97, glimmer)) * distFade;
            color = mix(color, skyColor, pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0) * 0.32);
            float specSheen = pow(max(dot(n, halfVec), 0.0), 18.0) * 0.22;
            color += uSunColor * glints * (specCore + specSheen) * (1.0 - depth * 0.45);
        }
    }
    gl_FragColor = vec4(color, 1.0);
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
const SHORE_VERT = `varying vec2 vGolfUv; varying vec3 vGolfWorld;
#include <fog_pars_vertex>
void main() {
    vGolfUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vGolfWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;
const SHORE_FRAG = `uniform vec3 shallow; uniform vec3 foam; uniform float golfTime; uniform float golfMotion; uniform float golfWaterMotion;
varying vec2 vGolfUv; varying vec3 vGolfWorld;
#include <fog_pars_fragment>
void main() {
    float t = golfTime * golfMotion * golfWaterMotion, u = vGolfUv.x;
    float wPhase = sin(vGolfWorld.x * 1.4 - vGolfWorld.z * 1.1 + t * 0.9) * 0.4 + sin(vGolfWorld.x * 2.9 + vGolfWorld.z * 2.3 - t * 1.2) * 0.6;
    float edge = 0.16 + 0.05 * sin(t * 1.4 + vGolfWorld.x * 2.1 + vGolfWorld.z * 1.7 + wPhase);
    float band = 1.0 - smoothstep(edge, edge + 0.075, u);
    float ring1 = 1.0 - smoothstep(0.0, 0.035, abs(u - (0.45 + 0.08 * sin(t * 0.8 + vGolfWorld.x * 0.7 + wPhase * 0.5))));
    float ring2 = 1.0 - smoothstep(0.0, 0.028, abs(u - (0.72 + 0.06 * cos(t * 0.65 + vGolfWorld.z * 0.8 - wPhase * 0.4))));
    float amount = clamp(band + ring1 * 0.55 + ring2 * 0.3, 0.0, 1.0);
    gl_FragColor = vec4(mix(shallow * 1.06, foam, amount), (1.0 - smoothstep(0.55, 1.0, u)) * mix(0.55, 0.95, amount));
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

// Open water disc plus the course's shore strip. Lava has glowing channels and the ice look
// has a cold current under floating ice. radius is the disc radius in
// metres (60 for the small P2 islands); the shallow-to-deep gradient scales with it.
export function createWater(look, cfg, state, radius = 60, island = null) {
    const reach = Math.max(1, radius / 60);
    const group = new THREE.Group();
    group.name = 'aurago-water';
    const water = look.water;
    if (!water || water.mode === 'void') return { group, attachShore() {}, setLook() {}, setTier() {}, dispose() { group.removeFromParent(); } };
    const center = [Number(island?.center?.[0]) || 0, Number(island?.center?.[1]) || 0];
    const half = [Math.max(1, Number(island?.half?.[0]) || 4.8 * reach), Math.max(1, Number(island?.half?.[1]) || 4.8 * reach)];
    const power = Math.max(1.5, Math.min(8, Number(island?.power) || 3));
    const sunDir = new THREE.Vector3().fromArray(look.sun?.direction || [0, 1, 0]).normalize();
    const sunColor = new THREE.Color(look.sun?.color ?? 0xffffff);
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        shallow: { value: new THREE.Color(water.shallow) }, deep: { value: new THREE.Color(water.deep) }, foam: { value: new THREE.Color(water.foam) },
        skyColor: { value: new THREE.Color(look.sky.horizon) }, inner: { value: 4.8 * reach }, outer: { value: 24 * reach }, glints: { value: cfg.glints ? 1 : 0 },
        uLava: { value: water.mode === 'lava' ? 1 : 0 }, uIce: { value: water.mode === 'ice' ? 1 : 0 },
        golfWaterMotion: { value: cfg.waterMotion ? 1 : 0 },
        uIslandCenter: { value: new THREE.Vector2(center[0], center[1]) },
        uIslandHalf: { value: new THREE.Vector2(half[0], half[1]) },
        uIslandPower: { value: power },
        uSunDir: { value: sunDir },
        uSunColor: { value: sunColor },
        uHasIsland: { value: island?.half ? 1 : 0 }
    }]);
    uniforms.golfTime = state.golfTime;
    uniforms.golfMotion = state.golfMotion;
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader: OPEN_VERT, fragmentShader: OPEN_FRAG, fog: true });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 72).rotateX(-Math.PI / 2), material);
    disc.name = 'water-open'; disc.position.set(center[0], water.level, center[1]); disc.renderOrder = -1;
    group.add(disc);
    const shores = [];
    return {
        group,
        attachShore(node) {
            const shore = new THREE.ShaderMaterial({ uniforms, vertexShader: SHORE_VERT, fragmentShader: SHORE_FRAG, transparent: true, depthWrite: false, fog: true });
            node.material?.dispose?.(); node.material = shore; node.renderOrder = 1; node.castShadow = false; node.receiveShadow = false;
            shores.push(shore);
        },
        setTier(next) { uniforms.glints.value = next.glints ? 1 : 0; uniforms.golfWaterMotion.value = next.waterMotion ? 1 : 0; },
        // The same water under another look (weather and time of day); the glints follow the light.
        setLook(next) {
            if (!next.water || next.water.mode === 'void') return;
            uniforms.shallow.value.set(next.water.shallow); uniforms.deep.value.set(next.water.deep); uniforms.foam.value.set(next.water.foam);
            uniforms.uLava.value = next.water.mode === 'lava' ? 1 : 0; uniforms.uIce.value = next.water.mode === 'ice' ? 1 : 0;
            uniforms.skyColor.value.set(next.sky.horizon);
            uniforms.uSunDir.value.fromArray(next.sun.direction).normalize();
            uniforms.uSunColor.value.set(next.sun.color).multiplyScalar(Math.min(1, next.sun.intensity / 2.2));
            disc.position.y = next.water.level;
        },
        dispose() { group.removeFromParent(); disc.geometry.dispose(); material.dispose(); for (const shore of shores) shore.dispose(); }
    };
}

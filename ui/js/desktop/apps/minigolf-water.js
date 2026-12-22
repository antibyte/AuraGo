import * as THREE from 'three';
import { createNoiseTexture } from './minigolf-noise.js';

const OPEN_VERT = `varying vec3 vGolfWorld;
#include <fog_pars_vertex>
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vGolfWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}`;
const OPEN_FRAG = `uniform vec3 shallow; uniform vec3 deep; uniform vec3 foam; uniform vec3 skyColor; uniform vec3 zenithColor; uniform float inner; uniform float outer; uniform float glints; uniform float uLava; uniform float uIce;
uniform float golfTime; uniform float golfMotion; uniform float golfWaterMotion; uniform sampler2D uNoise;
uniform vec2 uIslandCenter; uniform vec2 uIslandHalf; uniform float uIslandPower; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uHasIsland;
varying vec3 vGolfWorld;
#include <fog_pars_fragment>
// Two rotations, so the repeats of the noise layers never line up with each other or the screen.
const mat2 TURN_A = mat2(0.80, 0.60, -0.60, 0.80);
const mat2 TURN_B = mat2(0.28, -0.96, 0.96, 0.28);
// Slope of one scrolling wave layer in world space.
vec2 waveSlope(mat2 turn, vec2 p, float size, vec2 drift) {
    vec2 g = texture2D(uNoise, turn * p / size + drift).rg * 2.0 - 1.0;
    return g * turn;
}
// Metres from the shoreline of the island (or from the inner disc without one).
float shoreDistance(vec2 p) {
    if (uHasIsland < 0.5) return length(p) - inner;
    vec2 rel = max(vec2(1e-5), abs(p - uIslandCenter) / uIslandHalf);
    float isleD = pow(pow(rel.x, uIslandPower) + pow(rel.y, uIslandPower), 1.0 / uIslandPower);
    return (isleD - 1.0) * min(uIslandHalf.x, uIslandHalf.y);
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
// Near the shore the plates break up and the melt shows through.
vec3 caldera(vec2 p, float t, float depth, float shore) {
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
    vec3 color = mix(basalt, current, hot * hot) * mix(.97, .24, depth) + deep * .26;
    // Fine cracks in the cooled plates, creeping with the crust and glowing by the rock.
    float crack = 1.0 - smoothstep(.0, .11, texture2D(uNoise, p / 7.3 + drift * .22 + vec2(folds, chips) * .11).a);
    float heat = 1.0 - smoothstep(.1, 2.8, shore + (chips - .5) * 1.6);
    float breathe = .82 + .18 * sin(t * 1.3 + folds * 9.0);
    color += shallow * crack * (.03 * smoothstep(.45, .8, folds) + .9 * heat) * (1.0 - hot) * (1.0 - depth * .8) * breathe;
    color += mix(shallow, foam, .55) * heat * heat * (.2 + .8 * crack) * .75 * breathe;
    return color;
}
void main() {
    float t = golfTime * golfMotion * golfWaterMotion;
    vec2 wp = vGolfWorld.xz;
    float shore = shoreDistance(wp);
    float reach = max(1.0, inner / 4.8);
    vec3 toEye = cameraPosition - vGolfWorld;
    float eyeDist = length(toEye);
    vec3 view = toEye / eyeDist;
    vec3 color;
    if (uLava > 0.5) {
        float depth = uHasIsland > 0.5 ? smoothstep(0.0, 11.0 * reach, shore) : smoothstep(inner, outer, length(wp));
        color = caldera(wp, t, depth, shore);
    } else {
        float far = smoothstep(18.0, 62.0, eyeDist);
        vec4 broad = texture2D(uNoise, TURN_A * wp / 23.0 + t * vec2(.006, .004));
        // Three wave trains of different length crossing each other.
        vec2 slope = waveSlope(TURN_A, wp, 9.0, t * vec2(.019, .011)) * .55
            + waveSlope(TURN_B, wp, 3.7, t * vec2(-.034, .021)) * .45;
        slope += waveSlope(mat2(1.0, 0.0, 0.0, 1.0), wp + broad.rg * 1.4, 1.55, t * vec2(.047, -.063)) * .3 * glints;
        slope *= 1.0 - .7 * far;
        float wobble = (broad.b - .5) * 5.0 + slope.x * .25;
        float d = shore + wobble;
        float shelf = smoothstep(.5, 7.5 * reach, d);
        float deeper = smoothstep(5.0 * reach, 17.0 * reach, d);
        // Sand shelf, the coloured lagoon and the open water beyond it.
        vec3 body = mix(shallow, mix(shallow, deep, .5) * .96, shelf);
        body = mix(body, deep, deeper);
        body = mix(body, mix(shallow, foam, .3), (1.0 - smoothstep(-.2, 1.7, d)) * .75);
        body *= .88 + .24 * broad.b;
        float ice = 0.0, iceRim = 0.0, iceCrack = 0.0;
        if (uIce > 0.5) {
            // Wide, thin sheets of young ice on calm water, mostly gathered along the shore.
            float sheet = texture2D(uNoise, TURN_B * wp / 37.0).b * .78 + texture2D(uNoise, TURN_A * wp / 12.5).b * .22
                + .2 * (1.0 - smoothstep(0.0, 5.5 * reach, shore));
            ice = smoothstep(.6, .7, sheet) * (1.0 - far * .7);
            iceRim = ice * (1.0 - smoothstep(.66, .8, sheet));
            iceCrack = ice * (1.0 - smoothstep(.0, .035, texture2D(uNoise, TURN_A * wp / 19.0).a));
            slope *= 1.0 - .85 * ice;
        }
        vec3 n = normalize(vec3(-slope.x * .3, 1.0, -slope.y * .3));
        // Wave faces turned to the sun are lighter than the lee side.
        float lit = dot(slope, normalize(uSunDir.xz + vec2(1e-4)));
        body *= 1.0 - lit * .17;
        // Soft web of light on the bottom of the shallows.
        float bottom = (1.0 - smoothstep(.4, 5.5 * reach, d)) * (1.0 - far);
        if (bottom > 0.001) {
            // Warped by a second field, so the cells are uneven and never read as a grid.
            vec2 bend = (texture2D(uNoise, TURN_B * wp / 7.7 + t * vec2(.004, -.006)).rg - .5) * 2.1 + slope * .3;
            float web = 1.0 - smoothstep(.0, .34, texture2D(uNoise, TURN_A * (wp + bend) / 6.9 + t * vec2(.009, .006)).a);
            float cross2 = 1.0 - smoothstep(.0, .4, texture2D(uNoise, TURN_B * (wp + bend * .7) / 4.6 - t * vec2(.008, .01)).a);
            float light = web * web * .45 + web * cross2 * .75;
            float patchy = smoothstep(.3, .68, broad.b);
            body += mix(shallow, foam, .5) * light * bottom * patchy * (.24 + .12 * glints) * (1.0 - ice) * (1.0 - .65 * uIce);
        }
        color = body;
        // Sky mirrored in the waves, stronger towards the horizon.
        float facing = clamp(dot(n, view), 0.0, 1.0);
        vec3 bounce = reflect(-view, n);
        vec3 sky = mix(skyColor, zenithColor, smoothstep(.15, .9, bounce.y));
        float fresnel = .04 + .7 * pow(1.0 - facing, 3.0);
        color = mix(color, sky, clamp(fresnel, 0.0, .6));
        float ripple = smoothstep(.12, .75, dot(slope, normalize(view.xz + vec2(1e-4))));
        color = mix(color, skyColor, ripple * .16 * (1.0 - far));
        if (uIce > 0.5) {
            color = mix(color, mix(shallow, foam, .6), ice * .24);
            color = mix(color, foam, iceRim * .09 + iceCrack * .1);
        }
        vec3 halfVec = normalize(uSunDir + view);
        float spec = max(dot(n, halfVec), 0.0);
        color += uSunColor * (pow(spec, 140.0) * .55 + pow(spec, 24.0) * .1) * (.35 + .65 * glints);
        if (glints > 0.5) {
            // Sun glitter: single points that twinkle, gathered in the lane towards the sun.
            float toward = dot(normalize(-view.xz + vec2(1e-4)), normalize(uSunDir.xz + vec2(1e-4)));
            float lane = .22 + .78 * smoothstep(.35, 1.0, toward);
            float cell = .3 * exp2(floor(log2(max(1.0, eyeDist / 16.0))));
            vec2 q = wp / cell + slope * .4;
            vec2 id = floor(q);
            float pick = grain(id);
            vec2 spot = fract(q) - (.2 + .6 * vec2(grain(id + 31.0), grain(id + 57.0)));
            float twinkle = max(0.0, sin(t * (1.6 + 2.4 * pick) + pick * 90.0));
            float point = 1.0 - smoothstep(.03, .17, length(spot));
            float spark = point * twinkle * twinkle * twinkle * step(1.0 - .2 * lane, grain(id + 93.0));
            color += uSunColor * spark * 2.4 * lane * (1.0 - smoothstep(30.0, 60.0, eyeDist)) * (1.0 - ice);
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
const SHORE_FRAG = `uniform vec3 shallow; uniform vec3 foam; uniform float golfTime; uniform float golfMotion; uniform float golfWaterMotion; uniform sampler2D uNoise;
varying vec2 vGolfUv; varying vec3 vGolfWorld;
#include <fog_pars_fragment>
void main() {
    float t = golfTime * golfMotion * golfWaterMotion, u = vGolfUv.x;
    vec2 wp = vGolfWorld.xz;
    float slow = texture2D(uNoise, wp / 6.7 + t * vec2(.008, -.006)).b;
    float fine = texture2D(uNoise, wp / 2.1 - t * vec2(.017, .012)).b;
    float cells = texture2D(uNoise, wp / 3.4 + vec2(fine * .12, t * .006)).a;
    float surge = sin(t * 1.1 + slow * 14.0 + wp.x * .6 - wp.y * .45);
    // The wash: solid at the rock, breaking into lace with an uneven outer edge.
    float edge = .2 + (slow - .5) * .34 + (fine - .5) * .3 + .055 * surge;
    float band = 1.0 - smoothstep(edge - .025, edge + .035, u);
    float holes = smoothstep(.1, .34, cells) * smoothstep(edge - .15, edge, u);
    band *= 1.0 - holes * .7;
    float lace = (1.0 - smoothstep(.02, .14, cells)) * (1.0 - smoothstep(edge, edge + .2, u)) * smoothstep(.36, .62, fine);
    // A second, faint line that runs out from the shore and fades.
    float run = fract(t * .13 + slow * .9);
    float swashAt = mix(.24, .86, run) + (fine - .5) * .24;
    float swash = (1.0 - smoothstep(.0, .045, abs(u - swashAt))) * smoothstep(.0, .2, run) * (1.0 - run) * smoothstep(.34, .6, slow + fine - .5);
    float amount = clamp(band + lace * .55 + swash * .9, 0.0, 1.0);
    float wet = 1.0 - smoothstep(.25, .95, u);
    gl_FragColor = vec4(mix(shallow * 1.12, foam, amount), clamp(mix(wet * .42, .97, amount), 0.0, 1.0));
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

// The sky as the water mirrors it. A world with a warm horizon tints it, or its water turns to mud.
function mirrored(look, band) {
    const color = new THREE.Color(look.sky[band]);
    return look.water.mirror === undefined ? color : color.multiply(new THREE.Color(look.water.mirror));
}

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
        skyColor: { value: mirrored(look, 'horizon') }, zenithColor: { value: mirrored(look, 'zenith') }, inner: { value: 4.8 * reach }, outer: { value: 24 * reach }, glints: { value: cfg.glints ? 1 : 0 },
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
    // Added after the merge, which would clone the texture.
    const noise = createNoiseTexture();
    uniforms.uNoise = { value: noise };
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
            uniforms.skyColor.value.copy(mirrored(next, 'horizon')); uniforms.zenithColor.value.copy(mirrored(next, 'zenith'));
            uniforms.uSunDir.value.fromArray(next.sun.direction).normalize();
            uniforms.uSunColor.value.set(next.sun.color).multiplyScalar(Math.min(1, next.sun.intensity / 2.2));
            disc.position.y = next.water.level;
        },
        dispose() { group.removeFromParent(); disc.geometry.dispose(); material.dispose(); noise.dispose(); for (const shore of shores) shore.dispose(); }
    };
}

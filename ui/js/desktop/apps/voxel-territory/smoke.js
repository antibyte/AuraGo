import * as T from 'three';
import { random } from './maps.js';

// Bake periodic value noise once. Each window owns its GPU copy. Folding
// four octaves into one channel keeps the cost of a full-screen cloud low.
const size = 48;
let noise;
function turbulence() {
    if (noise) return noise;
    const rand = random(73421);
    noise = new Uint8Array(size ** 3);
    const mix = (a, b, t) => a + (b - a) * t;
    for (const [n, weight] of [
        [3, 125],
        [6, 70],
        [12, 39],
        [24, 21],
    ]) {
        const grid = Float32Array.from({ length: n ** 3 }, rand);
        const taps = Array.from({ length: size }, (_, i) => {
            const u = (i * n) / size,
                k = Math.floor(u),
                f = u - k;
            return [k, (k + 1) % n, f * f * (3 - 2 * f)];
        });
        let at = 0;
        for (const [z, zz, fz] of taps)
            for (const [y, yy, fy] of taps) {
                const a = (z * n + y) * n,
                    b = (z * n + yy) * n;
                const c = (zz * n + y) * n,
                    d = (zz * n + yy) * n;
                for (const [x, xx, fx] of taps) {
                    const front = mix(mix(grid[a + x], grid[a + xx], fx), mix(grid[b + x], grid[b + xx], fx), fy);
                    const back = mix(mix(grid[c + x], grid[c + xx], fx), mix(grid[d + x], grid[d + xx], fx), fy);
                    noise[at++] += Math.round(weight * mix(front, back, fz));
                }
            }
    }
    return noise;
}

// Back-to-front optical integration in a single draw per cloud. Scene
// depth clips each sample independently, including in the lower presets
// without a depth texture. Repartition the visible length at the near plane
// so entering the cloud never crosses a stack of visible billboards.
const vertexShader = `
    varying vec3 localPoint, seed;
    varying float thickness, distanceToEye;
    void main() {
        vec3 center = modelViewMatrix[3].xyz;
        float radius = length(modelMatrix[0].xyz);
        float extent = 1.18;
        float back = -center.z + radius * extent;
        float front = max(0.045, -center.z - radius * extent);
        thickness = max(0., back - front) / float(STEPS);
        float depth = back - (float(gl_InstanceID) + .5) * thickness;
        vec3 offset = vec3(position.xy * extent, (-depth - center.z) / radius);
        localPoint = offset * mat3(viewMatrix);
        seed = modelMatrix[3].xyz * .073;
        vec3 point = center + offset * radius;
        distanceToEye = -point.z;
        gl_Position = projectionMatrix * vec4(point, 1.);
    }
`;

const fragmentShader = `
    uniform highp sampler3D field;
    uniform vec3 sunlight, haze;
    uniform float clock, fogDensity, strength;
    varying vec3 localPoint, seed;
    varying float thickness, distanceToEye;
    void main() {
        vec3 p = localPoint;
        float r = length(p);
        if (r >= 1.18) discard;
        float lift = smoothstep(-.45, .92, p.y);
        vec3 flow = vec3(.047, -.12, .036) * clock;
        vec3 q = seed + p * vec3(.82,.68,.82) + flow + vec3(-.19,0.,.084)*lift;
        float roll = texture(field, q).r;
        vec3 eddy = q.zxy * 1.98 + seed.yzx + vec3(.73,-.49,.33) * (roll - .5);
        float curl = texture(field, eddy).r;
        float wisp = texture(field, q.yzx * 4.76 + vec3(.46,-.28,.63) * curl).r;
        float billow = (roll - .5) * 1.58 + (curl - .5) * 1.16 + (wisp - .5) * .63;
        float edge = smoothstep(.21, .74, r);
        vec2 warp = (vec2(roll,curl)-.5)*lift*edge;
        vec2 axis = p.xz - vec2(.29,.10)*lift - .83*warp;
        float profile = length(vec3(axis * (1.17 - .29 * lift), p.y * .93 + .81*warp.y));
        float shape = smoothstep(-.18, .32, .78 - profile + billow * (.57 + .69 * edge));
        shape *= mix(1., .13 + .87 * smoothstep(.18,.67,curl+(wisp-.5)*.63), edge);
        // The last wisps break up along the turbulent folds, not at a moving rim.
        float thinning = mix(.38 + 1.24 * curl, 1., strength);
        float density = shape * (1. - smoothstep(.68, 1.18, r)) * strength * thinning;
        if (density < .002) discard;
        // A second sample towards the sky shades pockets under the curls.
        float shadow = texture(field, q + vec3(.078, .125, -.043)).r;
        float light = clamp(.37 + p.y * .38 + p.x * .16 + (roll-shadow) * 1.47
            + (curl-.5) * .68 + (wisp-.5) * .34 + (1.-density) * .21, .03, 1.);
        vec3 color = mix(vec3(.067, .077, .084) + haze * .046, sunlight, light * light + .08);
        float fog = fogDensity * distanceToEye;
        color = mix(haze, color, exp(-fog*fog));
        float opacity = 1. - exp(-thickness * density * (1.65 + curl * 1.7));
        gl_FragColor = vec4(color, opacity);
        #include <colorspace_fragment>
    }
`;

export function turbulenceTexture() {
    const field = new T.Data3DTexture(turbulence(), size, size, size);
    field.format = T.RedFormat;
    field.minFilter = field.magFilter = T.LinearFilter;
    field.wrapS = field.wrapT = field.wrapR = T.RepeatWrapping;
    field.needsUpdate = true;
    return field;
}

export function smokeScreens(scene, site, ultra, field = turbulenceTexture()) {
    const plane = new T.PlaneGeometry(2, 2);
    const geometry = new T.InstancedBufferGeometry();
    geometry.setIndex(plane.index);
    geometry.setAttribute('position', plane.attributes.position);
    geometry.instanceCount = ultra ? 22 : 14;
    const light = new T.Color(site.sun).lerp(new T.Color(0xe4e9ec), 0.73);
    light.multiplyScalar(site.mood === 'night' ? 0.58 : 0.95);
    const material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        // Alpha carries the remaining visibility of opaque scenery through
        // the HDR pipeline. Otherwise its shadows show through dense smoke.
        ...(ultra && {
            blending: T.CustomBlending,
            blendSrc: T.SrcAlphaFactor,
            blendDst: T.OneMinusSrcAlphaFactor,
            blendSrcAlpha: T.ZeroFactor,
            blendDstAlpha: T.OneMinusSrcAlphaFactor,
        }),
        defines: { STEPS: geometry.instanceCount },
        uniforms: {
            field: { value: field },
            sunlight: { value: light },
            haze: { value: new T.Color(site.fog) },
            fogDensity: { value: scene.fog?.density ?? 0.016 },
            clock: { value: 0 },
            strength: { value: 1 },
        },
        vertexShader,
        fragmentShader,
    });
    material.addEventListener('dispose', () => field.dispose());
    const meshes = [];
    function allocate() {
        const mesh = new T.Mesh(geometry, material);
        mesh.name = 'smoke-screen';
        // Adjacent draws share the shader and turbulence texture, not the age.
        mesh.onBeforeRender = () => {
            material.uniforms.strength.value = mesh.userData.density;
            material.uniformsNeedUpdate = true;
        };
        mesh.renderOrder = 20;
        scene.add(mesh);
        meshes.push(mesh);
        return mesh;
    }
    // Register the shared resources with the scene's existing disposal pass.
    allocate().visible = false;
    return (clouds, time, reduced) => {
        material.uniforms.clock.value = reduced ? 0 : time;
        let active = 0;
        for (const puff of clouds) {
            if (time >= puff.until || puff.radius <= 0) continue;
            const mesh = meshes[active++] || allocate();
            mesh.position.set(puff.x, puff.y, puff.z);
            mesh.scale.setScalar(puff.radius);
            mesh.userData.density = puff.density ?? 1;
            mesh.visible = true;
        }
        while (active < meshes.length) meshes[active++].visible = false;
    };
}

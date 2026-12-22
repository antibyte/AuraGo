// Ocean aquarium: the rendered reef plates, lit live and placed by depth.
import * as THREE from 'three';
import { WATER_GLSL } from './water-common.js';

async function bitmap(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

function colourTexture(image, anisotropy) {
    const t = new THREE.Texture(image);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.anisotropy = anisotropy;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
}

function dataTexture(image) {
    const t = new THREE.Texture(image);
    t.colorSpace = THREE.NoColorSpace;
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.generateMipmaps = false;
    t.minFilter = THREE.NearestFilter;
    t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
}

const VERTEX = /* glsl */`
uniform vec4 uScreenRect;
uniform float uAspect;
out vec2 vImage;
void main() {
    vImage = mix(uScreenRect.xy, uScreenRect.zw, position.xy);
    gl_Position = vec4(vImage.x / uAspect, vImage.y, 0.0, 1.0);
}
`;

const FRAGMENT = /* glsl */`
uniform sampler2D uAmbientMap, uSunMap, uDataMap;
uniform vec4 uRect;                 // plate rectangle in its own image coordinates
uniform vec3 uPlace;                // screen = plate * z + xy
uniform vec3 uCamRight, uCamUp, uCamForward, uCamPos;
uniform float uTan, uPixel, uSand, uDepthA, uDepthB, uLogRange, uNear;
uniform vec2 uParallax;             // camera shift in metres
in vec2 vImage;
out vec4 outColor;
${WATER_GLSL}

vec2 decode(ivec2 p, ivec2 size) {
    vec3 t = texelFetch(uDataMap, clamp(p, ivec2(0), size - 1), 0).rgb * 255.0;
    float d16 = floor(t.r + 0.5) * 256.0 + floor(t.g + 0.5);
    return vec2(uNear * exp(d16 / 65535.0 * uLogRange), t.b / 255.0);
}

// depth (metres along the camera axis) and sway weight; interpolated by hand so that the packed bytes are
// never filtered and no depth is invented at silhouettes
vec2 plateData(vec2 uv) {
    ivec2 size = textureSize(uDataMap, 0);
    vec2 p = uv * vec2(size) - 0.5;
    ivec2 i = ivec2(floor(p));
    vec2 q = p - vec2(i);
    vec2 a = decode(i, size), b = decode(i + ivec2(1, 0), size);
    vec2 c = decode(i + ivec2(0, 1), size), d = decode(i + ivec2(1, 1), size);
    float lo = min(min(a.x, b.x), min(c.x, d.x)), hi = max(max(a.x, b.x), max(c.x, d.x));
    vec2 m = mix(mix(a, b, q.x), mix(c, d, q.x), q.y);
    if (hi - lo > lo * 0.06) m.x = q.y < 0.5 ? (q.x < 0.5 ? a.x : b.x) : (q.x < 0.5 ? c.x : d.x);
    return m;
}

vec2 plateUv(vec2 image) {
    vec2 p = (image - uPlace.xy) / uPlace.z;
    return vec2((p.x - uRect.x) / (uRect.z - uRect.x), (uRect.w - p.y) / (uRect.w - uRect.y));
}

// soft corals and anemones: two slow waves plus a phase from the position, in image units (v)
vec2 swayAt(vec2 p) {
    float t = uTime * (1.0 + 0.35 * uEnergy);
    float phase = p.x * 7.3 + p.y * 4.1;
    float a = sin(t * 0.83 + phase) + 0.55 * sin(t * 1.37 + phase * 1.9 + 1.7);
    float b = sin(t * 0.61 + phase * 0.7 + 2.3) + 0.5 * sin(t * 1.11 - p.y * 11.0);
    return vec2(a, b * 0.45) * 0.0056 * (1.0 + 0.3 * uEnergy);
}

vec3 caustics(vec3 p, vec3 dpx, vec3 dpy, float pixel) {
    float depth = max(uSurfaceY - p.y, 0.0);
    vec2 slant = uSunDir.xz / uSunDir.y;
    vec2 q = (p.xz + slant * depth) / uCausticTile;
    // footprint from the surface itself, limited so that silhouettes do not blur the net
    float limit = pixel * 3.5;
    dpx *= min(1.0, limit / max(length(dpx), 1e-6));
    dpy *= min(1.0, limit / max(length(dpy), 1e-6));
    vec2 qx = (dpx.xz - slant * dpx.y) / uCausticTile * 0.7;
    vec2 qy = (dpy.xz - slant * dpy.y) / uCausticTile * 0.7;
    // the net is never the same size everywhere: a slow warp stretches and squeezes the cells
    q += 0.045 * vec2(sin(q.y * 5.1 + uTime * 0.11) + 0.6 * sin(q.x * 8.7 - uTime * 0.07 + 1.3),
        sin(q.x * 4.3 - uTime * 0.09 + 2.1) + 0.6 * sin(q.y * 9.4 + uTime * 0.08));
    // two families of waves cross: the wide net and thinner threads that run at an angle to it
    mat2 turn = mat2(0.8253, 0.5646, -0.5646, 0.8253) * 1.83;
    vec3 net = textureGrad(uCaustics, q, qx, qy).rgb * 0.60
        + textureGrad(uCaustics, turn * q + vec2(0.13, 0.71), turn * qx, turn * qy).rgb * 0.40;
    // a second, broader generation of the net gives the slow large scale brightening
    vec3 broad = textureGrad(uCaustics, q.yx * 0.37 + vec2(0.31, 0.57), qx.yx * 2.4, qy.yx * 2.4).rgb;
    net *= mix(vec3(1.0), clamp(broad, 0.0, 2.0), 0.28);
    float contrast = uCausticGain * exp(-max(length(p) - 6.0, 0.0) * 0.055) * smoothstep(0.0, 1.2, depth);
    net = max(vec3(0.0), 1.0 + (net - 1.0) * contrast);
    // soft ceiling: folded lines on steep coral faces must not burn out
    return min(net, vec3(1.0) + 3.2 * (vec3(1.0) - exp(-max(net - 1.0, 0.0) / 3.2)));
}

void main() {
    vec2 uv = plateUv(vImage);
    float z = plateData(uv).x;
    // window effect: nearer things move more when the pointer moves
    vec2 image = vImage + uParallax / (uTan * z);
    uv = plateUv(image);
    vec2 data = plateData(uv);
    vec2 sway = swayAt((image - uPlace.xy) / uPlace.z);
    if (data.y > 0.0) {
        float w = plateData(plateUv(image - sway * data.y * uPlace.z)).y;
        image -= sway * min(w, data.y * 1.4 + 0.08) * uPlace.z;
        uv = plateUv(image);
        data = plateData(uv);
    }
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    z = data.x;
    vec2 gx = dFdx(plateUv(vImage)), gy = dFdy(plateUv(vImage));
    vec4 amb = textureGrad(uAmbientMap, uv, gx * 0.72, gy * 0.72);
    float alpha = amb.a;
    // the top and the inner side of a plate must never show as a straight edge
    alpha *= smoothstep(0.0, 0.012, uv.y);
    if (alpha < 0.02) discard;
    vec3 sun = textureGrad(uSunMap, uv, gx * 0.72, gy * 0.72).rgb;

    vec3 ray = uCamForward + uCamRight * (vImage.x * uTan) + uCamUp * (vImage.y * uTan);
    vec3 P = uCamPos + ray * z;
    float pixel = z * uPixel;
    // The sand is seen at a grazing angle: its ripples hide each other and the depth jumps in steps. The net
    // is therefore projected onto the smooth sand plane wherever the pixel lies close to it.
    float flatZ = ray.y < -0.02 ? (-1.72 - uCamPos.y) / ray.y : z;
    float onSand = uSand * (1.0 - smoothstep(0.06, 0.16, abs(flatZ - z) / z));
    vec3 Q = uCamPos + ray * mix(z, flatZ, onSand);
    vec3 net = caustics(Q, dFdx(Q), dFdy(Q), pixel);
    // the colour fringe belongs to the flat sand; on steep faces it would be stretched into rainbows
    net = mix(vec3(net.g), net, mix(0.12, 0.6, onSand));
    // coral faces that lie along the sun direction stretch one line into a long stripe: lower ceiling there
    vec3 capped = min(net, vec3(1.0) + 1.9 * (vec3(1.0) - exp(-max(net - 1.0, 0.0) / 1.5)));
    net = mix(mix(capped, vec3(1.0), 0.6 * min(data.y * 2.0, 1.0)), net, onSand);
    vec3 albedoLight = amb.rgb;
    // bright flat sand catches the net most clearly
    float sand = uSand * smoothstep(0.20, 0.50, dot(amb.rgb, vec3(0.3, 0.6, 0.1))) * smoothstep(-0.9, -1.45, P.y);
    vec3 ambientLight = uAmbientLight * mix(1.0, 0.54, sand) * mix(vec3(1.0), vec3(0.74, 1.02, 1.20), sand);
    vec3 sunLight = uSunLight * mix(1.12, 1.0, sand) * mix(vec3(1.0), vec3(1.0, 1.02, 1.06), sand);
    vec3 focus = pow(net, vec3(1.62 + 0.10 * sand));
    // a share of the soft light follows the net too, so it stays visible on coral faces turned from the sun
    vec3 lit = albedoLight * ambientLight * (1.0 + 0.30 * (net - 1.0)) + sun * sunLight * focus;
    // light scattered from the net onto everything that faces up, also where the baked sun is in shadow
    lit += amb.rgb * vec3(0.05, 0.16, 0.20) * max(net.g - 1.0, 0.0) * 1.0;

    if (sand > 0.0) {
        // single grains that catch the sun
        vec2 cell = floor(P.xz / 0.017);
        float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        float h2 = fract(h * 91.17);
        float twinkle = pow(max(sin(uTime * (0.7 + h2 * 1.6) + h2 * 40.0), 0.0), 24.0);
        lit += vec3(0.9, 1.0, 1.05) * step(0.982, h) * twinkle * sand * max(net.g - 0.8, 0.0)
            * exp(-pixel * 140.0) * 2.2;
    }

    vec3 color = applyWater(lit, P);
    // the far reef sinks into the open water instead of standing there as a dark band
    vec3 dir = normalize(P);
    color = mix(color, openBody(dir), 1.0 - exp(-pow(max(z - 7.5, 0.0) * 0.100, 1.5)));
    color *= 1.0 + 0.22 * uSweep.y * exp(-pow((vImage.x - uSweep.x) * 1.7, 2.0));

    outColor = vec4(color, alpha);
    float viewZ = -z;
    float ndc = (uDepthA * viewZ + uDepthB) / -viewZ;
    gl_FragDepth = clamp(ndc * 0.5 + 0.5, 0.0, 1.0);
}
`;

/** Loads the three plates. Call layout(view) before the first draw and after every resize. */
export async function createPlates({ renderer, manifest, base, versionedURL, water, view, signal }) {
    const anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const corner = new THREE.BufferGeometry();
    corner.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    corner.setIndex([0, 1, 2, 0, 2, 3]);
    const group = new THREE.Group();
    const plates = [];
    const textures = [];
    // far to near
    const order = ['seabed', 'reef-left', 'reef-right'];
    const list = order.map(id => manifest.plates.find(p => p.id === id)).filter(Boolean);
    const images = await Promise.all(list.map(p => Promise.all(
        [p.ambient, p.sun, p.data].map(name => bitmap(versionedURL(base + name), signal)))));
    list.forEach(function (entry, i) {
        const maps = [colourTexture(images[i][0], anisotropy), colourTexture(images[i][1], anisotropy), dataTexture(images[i][2])];
        textures.push(...maps);
        const uniforms = Object.assign({
            uAmbientMap: { value: maps[0] },
            uSunMap: { value: maps[1] },
            uDataMap: { value: maps[2] },
            uRect: { value: new THREE.Vector4(...entry.rect) },
            uPlace: { value: new THREE.Vector3(0, 0, 1) },
            uScreenRect: { value: new THREE.Vector4() },
            uSand: { value: entry.id === 'seabed' ? 1 : 0 },
            uNear: { value: manifest.depth.near },
            uLogRange: { value: Math.log(manifest.depth.far / manifest.depth.near) }
        }, view.uniforms, water);
        const material = new THREE.ShaderMaterial({
            glslVersion: THREE.GLSL3,
            uniforms,
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            transparent: true,
            depthWrite: true,
            depthTest: true,
            side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(corner, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 10 + i;
        group.add(mesh);
        plates.push({ entry, uniforms, material });
    });

    return {
        group,
        /**
         * Anchoring: left and right plates keep their outer edge on the window edge (the inner edge never
         * passes u = +-0.1), the seabed stays centred and grows with very wide windows.
         */
        layout(current) {
            const aspect = current.aspect;
            const scale = current.reefScale;
            const over = 0.016;
            for (const plate of plates) {
                const [u0, v0, u1, v1] = plate.entry.rect;
                let s = 1, du = 0, dv = 0;
                if (plate.entry.anchor === 'left' || plate.entry.anchor === 'right') {
                    s = scale;
                    dv = v0 * (1 - s);
                    if (plate.entry.anchor === 'left') du = Math.min(-aspect - over - u0 * s, 0.1 - u1 * s);
                    else du = Math.max(aspect + over - u1 * s, -0.1 - u0 * s);
                } else {
                    s = Math.max(1, (aspect + over) * 2 / (u1 - u0));
                    dv = v0 * (1 - s);
                }
                plate.uniforms.uPlace.value.set(du, dv, s);
                const margin = 0.02;
                plate.uniforms.uScreenRect.value.set(
                    Math.max(-aspect - margin, u0 * s + du - margin), Math.max(-1.02, v0 * s + dv - margin),
                    Math.min(aspect + margin, u1 * s + du + margin), Math.min(1.02, v1 * s + dv + margin));
                const ref = plate.entry.anemone || [(u0 + u1) / 2, (v0 + v1) / 2];
                // du/dv are exact for the anemone (naive "plate u + du" stays right there when plates shrink)
                current.anchors[plate.entry.id] = {
                    du: ref[0] * (s - 1) + du, dv: ref[1] * (s - 1) + dv, scale: s, offsetU: du, offsetV: dv
                };
            }
        },
        dispose() {
            for (const plate of plates) plate.material.dispose();
            for (const texture of textures) {
                texture.dispose();
                if (texture.image && texture.image.close) texture.image.close();
            }
            corner.dispose();
        }
    };
}

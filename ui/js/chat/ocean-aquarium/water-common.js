// Ocean aquarium: the one place that decides how light and water look. Reef plates, animals, bubbles and
// the background all use these uniforms and GLSL functions, so everything sinks into the same blue.
//
// World: metres, Y up, camera at the origin looking along -Z (pitched up), water surface at uSurfaceY.
// All colours are linear, scene referred; tone mapping happens once at the end of the frame.

export const CAUSTIC_TILE = 4.5;

function normalised(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * Creates the shared uniform objects. Every material references these very objects (never copies them),
 * so one write per frame reaches all shaders. `uCaustics` starts as a neutral 1x1 map (mean brightness 1);
 * the water module replaces its value with the live map.
 */
export function createWaterUniforms(THREE, manifest) {
    const neutral = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    neutral.needsUpdate = true;
    const sun = normalised(manifest.sun.direction);
    const shaft = normalised(manifest.sun.shaftDirection);
    return {
        uTime: { value: 0 },
        uSurfaceY: { value: manifest.surfaceY },
        uSunDir: { value: new THREE.Vector3(sun[0], sun[1], sun[2]) },
        uShaftDir: { value: new THREE.Vector3(shaft[0], shaft[1], shaft[2]) },
        uSunLight: { value: new THREE.Vector3(1.05, 1.10, 1.05) },
        uAmbientLight: { value: new THREE.Vector3(0.558, 0.792, 0.90) },
        uAbsorb: { value: new THREE.Vector3(0.170, 0.090, 0.073) },
        uFogDensity: { value: 0.10 },
        uWaterDeep: { value: new THREE.Vector3(0.0028, 0.092, 0.275) },
        uWaterTop: { value: new THREE.Vector3(0.022, 0.340, 0.720) },
        uCaustics: { value: neutral },
        uCausticTile: { value: CAUSTIC_TILE },
        uCausticGain: { value: 1 },
        // 0 calm .. 1 agent works (eased by the scene), and the soft light sweep of a finished answer
        uEnergy: { value: 0 },
        uSweep: { value: new THREE.Vector2(-10, 0) }
    };
}

export const WATER_UNIFORMS_GLSL = /* glsl */`
uniform float uTime, uSurfaceY, uFogDensity, uCausticTile, uCausticGain, uEnergy;
uniform vec2 uSweep;
uniform vec3 uSunDir, uShaftDir, uSunLight, uAmbientLight, uAbsorb, uWaterDeep, uWaterTop;
uniform sampler2D uCaustics;
`;

export const WATER_GLSL = WATER_UNIFORMS_GLSL + /* glsl */`
// Colour of endless water along a normalised world space view ray. Background and fog use the same
// function, so distant things vanish without a seam.
vec3 waterBody(vec3 dir) {
    float up = clamp((dir.y - 0.082) / 0.453, 0.0, 1.0);
    float az = atan(dir.x, -dir.z);
    float glow = pow(up, 1.4) * (0.22 + 0.78 * exp(-(az * az) / 0.55));
    vec3 c = mix(uWaterDeep, uWaterTop, glow);
    float down = clamp((0.06 - dir.y) / 0.5, 0.0, 1.0);
    return c * (1.0 - 0.35 * down);
}

// Open water as the backdrop shows it: the body colour, the lit volume below the sun and the luminous blue of
// the calm middle. Whatever is far enough away ends in exactly this colour.
vec3 openBody(vec3 dir) {
    float az = atan(dir.x, -dir.z);
    float up = smoothstep(-0.06, 0.55, dir.y);
    vec3 c = waterBody(dir);
    c += vec3(0.004, 0.050, 0.085) * up * up * exp(-az * az / 0.16);
    c += vec3(0.000, 0.022, 0.052) * exp(-pow((dir.y - 0.17) / 0.17, 2.0)) * exp(-az * az / 0.55);
    return c;
}

// Light net at a world position, mean brightness 1, follows the sun direction of the baked shadows.
// 'soft' adds mip bias (0 = sharp). Contrast fades with distance and with the depth below the surface.
vec3 causticsAt(vec3 p, float soft) {
    float depth = max(uSurfaceY - p.y, 0.0);
    vec2 q = (p.xz + uSunDir.xz / uSunDir.y * depth) / uCausticTile;
    vec3 net = texture(uCaustics, q, soft).rgb;
    float dist = length(p);
    float contrast = uCausticGain * exp(-max(dist - 6.0, 0.0) * 0.055) * smoothstep(0.0, 1.2, depth);
    return max(vec3(0.0), 1.0 + (net - 1.0) * contrast);
}

// Everything between the thing and the camera: absorption takes red first, scattered light adds blue.
vec3 applyWater(vec3 lit, vec3 p) {
    float dist = length(p);
    vec3 through = exp(-uAbsorb * max(dist - 1.5, 0.0));
    // the first metres stay clear: the reef stands right behind the glass
    float fog = 1.0 - exp(-uFogDensity * max(dist - 1.7, 0.0));
    return lit * through + waterBody(p / max(dist, 1e-4)) * fog;
}
`;

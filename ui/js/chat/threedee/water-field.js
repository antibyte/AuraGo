// GPU height field of the ThreeDee water: the terms of heightAt() in threedee-shader.js, evaluated once per
// frame into an RGBA16F target (height, slope x, slope z, ring energy). heightAt stays the truth for the game;
// every term here mirrors it, the read-back test compares the two.
//
// Layout: grid coordinates (x, z) of the surface. `cols` x `rows` are the cells of the drawn water mesh, every
// mesh vertex is the texel (column * sub, row * sub).

import * as THREE from 'three';

const TAU = Math.PI * 2;
const MAX_IMPULSES = 48;
const MAX_RIPPLES = 6;
const MAX_ROBOTS = 4;
const LETTERS = 8;
const IMPULSE_LIFETIME = 3.6;
const IMPULSE_FADE_CUTOFF = 0.005;
const RIPPLE_LIFETIME = 2.8;

const VERTEX = `
void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const HEIGHT_FRAGMENT = `
precision highp float;
precision highp int;

uniform vec4 uArea;                 // half width, half depth, step x, step z
uniform vec3 uBase;                 // phases of the three base waves
uniform float uSwell;
uniform float uRingScale;
uniform float uMouseRound;
uniform vec4 uImpulses[${MAX_IMPULSES}];       // x, z, radius, fade * strength
uniform int uImpulseCount;
uniform vec4 uRipples[${MAX_RIPPLES}];         // x, z, age, strength
uniform int uRippleCount;
uniform vec4 uRobots[${MAX_ROBOTS}];           // x, z, wave influence, unused
uniform int uRobotCount;
uniform sampler2D uTextData;        // r mask alpha, g letter index
uniform float uLetterLift[${LETTERS}];
uniform float uTextWeight;
uniform vec4 uMouse;                // x, z, weight, pressed
uniform vec2 uModePhase;            // mouse ring, vortex swirl
uniform float uVortex;

float softClip(float v, float limit) { return tanh(v / limit) * limit; }

void main() {
    ivec2 texel = ivec2(gl_FragCoord.xy);
    float x = -uArea.x + float(texel.x) * uArea.z;
    float z = -uArea.y + float(texel.y) * uArea.w;

    float height = sin(x * 0.46 + uBase.x) * 0.22 + sin(z * 0.68 - uBase.y) * 0.18
        + sin((x + z) * 0.32 + uBase.z) * 0.12;
    float energy = 0.0;
    float rings = 0.0;

    for (int i = 0; i < ${MAX_IMPULSES}; i++) {
        if (i >= uImpulseCount) break;
        vec4 impulse = uImpulses[i];
        float d = length(vec2(x, z) - impulse.xy) - impulse.z;
        rings += softClip(sin(d * 3.65) * exp(-abs(d) * 0.78) * impulse.w, 0.72);
        energy += exp(-d * d * 3.2) * impulse.w;
    }
    height = (height + rings * uRingScale) * uSwell;

    if (uTextWeight > 0.001) {
        vec2 data = texelFetch(uTextData, texel, 0).rg;
        if (data.r > 0.02) {
            int letter = int(data.g * 255.0 + 0.5);
            height += smoothstep(0.04, 0.6, data.r) * uLetterLift[letter];
        }
    }

    if (uMouse.z > 0.001) {
        vec2 d = vec2(x, z) - uMouse.xy;
        float distSq = dot(d, d);
        float dist = sqrt(distSq);
        float push = exp(-distSq / (uMouse.w > 0.5 ? 3.4 : 2.5)) * (uMouse.w > 0.5 ? 1.15 : 0.7);
        float ring = sin(dist * 5.2 - uModePhase.x) * exp(-dist * 0.72) * 0.26;
        // without the pointed tip in the middle
        ring *= mix(1.0, 1.0 - exp(-distSq * 0.45), uMouseRound);
        height += (push + ring) * uMouse.z;
    }

    if (uVortex > 0.001) {
        float distSq = x * x + z * z;
        float dist = sqrt(distSq);
        float angle = distSq > 0.0 ? atan(z, x) : 0.0;
        float swirl = sin(dist * 1.6 - angle * 2.0 - uModePhase.y) * 0.36;
        float funnel = -0.9 * exp(-distSq / 1.4) + 0.45 * exp(-((dist - 3.2) * (dist - 3.2)) / 2.5);
        height += (swirl + funnel) * uVortex;
    }

    for (int i = 0; i < ${MAX_ROBOTS}; i++) {
        if (i >= uRobotCount) break;
        vec2 d = vec2(x, z) - uRobots[i].xy;
        float distSq = dot(d, d);
        if (distSq <= 6.25) height += -0.2 * exp(-distSq / 0.72) * uRobots[i].z;
    }

    float wake = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i >= uRippleCount) break;
        vec4 ripple = uRipples[i];
        vec2 d = vec2(x, z) - ripple.xy;
        float distSq = dot(d, d);
        if (distSq > 3.24) continue;
        float delta = sqrt(distSq) - (0.18 + ripple.z * 1.25);
        float ridge = exp(-(delta * delta) / 0.72);
        float trail = exp(-((delta + 0.66) * (delta + 0.66)) / (0.72 * 1.8));
        float release = 1.0 - smoothstep(0.58, 1.0, ripple.z / ${RIPPLE_LIFETIME.toFixed(2)});
        float fade = smoothstep(0.0, 0.18, ripple.z) * release * release;
        wake += (ridge - trail * 0.32) * fade * ripple.w;
        energy += exp(-delta * delta * 9.0) * fade * ripple.w * 4.0 * (1.0 - smoothstep(2.0, 3.24, distSq));
    }
    height += softClip(wake, 0.18);

    gl_FragColor = vec4(height, 0.0, 0.0, min(energy, 2.0));
}`;

const SLOPE_FRAGMENT = `
precision highp float;
uniform sampler2D uHeights;
uniform vec2 uStep;
void main() {
    ivec2 size = textureSize(uHeights, 0);
    ivec2 t = ivec2(gl_FragCoord.xy);
    ivec2 lo = max(t - 1, ivec2(0));
    ivec2 hi = min(t + 1, size - 1);
    vec4 centre = texelFetch(uHeights, t, 0);
    float dx = (texelFetch(uHeights, ivec2(hi.x, t.y), 0).r - texelFetch(uHeights, ivec2(lo.x, t.y), 0).r)
        / (float(hi.x - lo.x) * uStep.x);
    float dz = (texelFetch(uHeights, ivec2(t.x, hi.y), 0).r - texelFetch(uHeights, ivec2(t.x, lo.y), 0).r)
        / (float(hi.y - lo.y) * uStep.y);
    gl_FragColor = vec4(centre.r, dx, dz, centre.a);
}`;

// Height of the drawn water at grid (x, z), on the same triangles as the mesh (PlaneGeometry split).
export const WATER_HEIGHT_GLSL = `
uniform sampler2D waterFieldMap;
uniform vec4 waterFieldInfo;        // half width, half depth, cols, rows
uniform float waterFieldSub;
float waterFieldHeight(vec2 p) {
    vec2 cell = clamp((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * waterFieldInfo.zw, vec2(0.0), waterFieldInfo.zw);
    vec2 base = min(floor(cell), waterFieldInfo.zw - 1.0);
    vec2 f = cell - base;
    int sub = int(waterFieldSub);
    ivec2 t = ivec2(base) * sub;
    float h10 = texelFetch(waterFieldMap, t + ivec2(sub, 0), 0).r;
    float h01 = texelFetch(waterFieldMap, t + ivec2(0, sub), 0).r;
    // the corner off the diagonal: the near one for the first triangle, the far one for the second
    bool far = f.x + f.y > 1.0;
    float corner = texelFetch(waterFieldMap, t + (far ? ivec2(sub, sub) : ivec2(0)), 0).r;
    vec2 g = far ? 1.0 - f : f;
    return corner + ((far ? h01 : h10) - corner) * g.x + ((far ? h10 : h01) - corner) * g.y;
}
`;

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, v) {
    const x = clamp((v - a) / (b - a), 0, 1);
    return x * x * (3 - 2 * x);
}

function dataTexture(data, width, height, format, mipmaps) {
    const texture = new THREE.DataTexture(data, width, height, format, THREE.UnsignedByteType);
    texture.unpackAlignment = 1;
    texture.magFilter = mipmaps ? THREE.LinearFilter : THREE.NearestFilter;
    texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
    texture.generateMipmaps = !!mipmaps;
    if (mipmaps) texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
}

export function createWaterField(renderer, grid, tier) {
    const extensions = renderer.extensions;
    const gpu = extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float');
    // the CPU upload keeps the coarse grid: it pays heightAt for every vertex
    const detail = gpu && !(tier >= 2) ? 2 : 1;
    const cols = grid.cols * detail;
    const rows = grid.rows * detail;
    const sub = gpu ? 2 : 1;
    const width = cols * sub + 1;
    const height = rows * sub + 1;
    const stepX = grid.width / (width - 1);
    const stepZ = grid.depth / (height - 1);

    const emptyText = dataTexture(new Uint8Array(width * height * 2), width, height, THREE.RGFormat);
    const emptyGlow = dataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat);
    let textData = null;
    let glowMap = null;
    let textSource = null;
    let textWidth = 0;
    let textDepth = 0;

    const impulseData = [];
    const rippleData = [];
    const robotData = [];
    for (let i = 0; i < MAX_IMPULSES; i++) impulseData.push(new THREE.Vector4());
    for (let i = 0; i < MAX_RIPPLES; i++) rippleData.push(new THREE.Vector4());
    for (let i = 0; i < MAX_ROBOTS; i++) robotData.push(new THREE.Vector4());

    const input = {
        uArea: { value: new THREE.Vector4(grid.width / 2, grid.depth / 2, stepX, stepZ) },
        uBase: { value: new THREE.Vector3() },
        uSwell: { value: 0.5 },
        uRingScale: { value: 1 },
        uMouseRound: { value: 0 },
        uImpulses: { value: impulseData },
        uImpulseCount: { value: 0 },
        uRipples: { value: rippleData },
        uRippleCount: { value: 0 },
        uRobots: { value: robotData },
        uRobotCount: { value: 0 },
        uTextData: { value: emptyText },
        uLetterLift: { value: new Float32Array(LETTERS) },
        uTextWeight: { value: 0 },
        uMouse: { value: new THREE.Vector4() },
        uModePhase: { value: new THREE.Vector2() },
        uVortex: { value: 0 }
    };

    // shared with the surface materials
    const uniforms = {
        waterFieldMap: { value: null },
        waterFieldInfo: { value: new THREE.Vector4(grid.width / 2, grid.depth / 2, cols, rows) },
        waterFieldSub: { value: sub },
        waterBase: input.uBase,
        waterSwell: input.uSwell,
        waterTime: { value: 0 },
        waterTextGlow: { value: emptyGlow },
        waterTextArea: { value: new THREE.Vector4(11.2, 24, -2.6, 0) },   // width, depth, centre z, weight
        waterJets: { value: [new THREE.Vector4(), new THREE.Vector4()] },  // x, z, strength, red
        waterModes: { value: new THREE.Vector4() },                       // text, mouse, colour, vortex
        waterMouse: input.uMouse
    };

    let heightTarget = null;
    let fieldTarget = null;
    let heightMaterial = null;
    let slopeMaterial = null;
    let quad = null;
    let triangle = null;
    let ortho = null;
    let cpuValues = null;
    let cpuData = null;
    let cpuTexture = null;

    if (gpu) {
        const options = {
            type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
            minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
        };
        heightTarget = new THREE.WebGLRenderTarget(width, height, options);
        fieldTarget = new THREE.WebGLRenderTarget(width, height, {
            ...options, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
        });
        heightMaterial = new THREE.ShaderMaterial({
            uniforms: input, vertexShader: VERTEX, fragmentShader: HEIGHT_FRAGMENT, depthTest: false, depthWrite: false
        });
        slopeMaterial = new THREE.ShaderMaterial({
            uniforms: { uHeights: { value: heightTarget.texture }, uStep: { value: new THREE.Vector2(stepX, stepZ) } },
            vertexShader: VERTEX, fragmentShader: SLOPE_FRAGMENT, depthTest: false, depthWrite: false
        });
        triangle = new THREE.BufferGeometry();
        triangle.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
        quad = new THREE.Mesh(triangle, heightMaterial);
        quad.frustumCulled = false;
        ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        uniforms.waterFieldMap.value = fieldTarget.texture;
    } else {
        cpuValues = new Float32Array(width * height * 2);
        cpuData = new Uint16Array(width * height * 4);
        cpuTexture = new THREE.DataTexture(cpuData, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
        cpuTexture.minFilter = cpuTexture.magFilter = THREE.LinearFilter;
        cpuTexture.needsUpdate = true;
        uniforms.waterFieldMap.value = cpuTexture;
    }

    let disposed = false;

    // The text mask sampled once at every texel with the sampling function of the CPU side.
    function buildText(frame) {
        const mask = frame.textMask;
        textSource = mask.data;
        textWidth = frame.textArea ? frame.textArea.width : 0;
        textDepth = frame.textArea ? frame.textArea.depth : 0;
        if (textData) textData.dispose();
        if (glowMap) glowMap.dispose();
        const data = new Uint8Array(width * height * 2);
        for (let row = 0; row < height; row++) {
            const z = -grid.depth / 2 + row * stepZ;
            for (let col = 0; col < width; col++) {
                const sample = frame.textSample(-grid.width / 2 + col * stepX, z);
                const i = (row * width + col) * 2;
                data[i] = Math.round(sample.alpha * 255);
                data[i + 1] = clamp(sample.letterIndex, 0, LETTERS - 1);
            }
        }
        textData = dataTexture(data, width, height, THREE.RGFormat);
        // the glow follows the sharp letters, also when the height mask is a softened copy
        const glow = frame.glowMask || mask;
        const alpha = new Uint8Array(glow.width * glow.height);
        for (let i = 0; i < alpha.length; i++) alpha[i] = glow.data[i * 4 + 3];
        glowMap = dataTexture(alpha, glow.width, glow.height, THREE.RedFormat, true);
        input.uTextData.value = textData;
        uniforms.waterTextGlow.value = glowMap;
    }

    function gather(frame) {
        const t = frame.time || 0;
        input.uBase.value.set((t * 0.72) % TAU, (t * 0.58) % TAU, (t * 0.42) % TAU);
        input.uSwell.value = frame.swell === undefined ? 0.5 : frame.swell;
        uniforms.waterTime.value = t;

        let count = 0;
        const impulses = frame.impulses;
        if (impulses) {
            for (let i = 0; i < impulses.length && count < MAX_IMPULSES; i++) {
                const impulse = impulses[i];
                const age = t - impulse.start;
                if (age < 0 || age > IMPULSE_LIFETIME) continue;
                const fade = Math.pow(1 - age / IMPULSE_LIFETIME, 1.4);
                if (fade < IMPULSE_FADE_CUTOFF) continue;
                const strength = Math.tanh(impulse.strength / 1.08) * 1.08;
                impulseData[count++].set(impulse.x, impulse.z, age * 3.05, fade * strength);
            }
        }
        input.uImpulseCount.value = count;

        count = 0;
        const ripples = frame.ripples;
        if (ripples) {
            for (let i = 0; i < ripples.length && count < MAX_RIPPLES; i++) {
                const ripple = ripples[i];
                const age = t - ripple.start;
                if (age < 0 || age > RIPPLE_LIFETIME) continue;
                rippleData[count++].set(ripple.x, ripple.z, age, ripple.strength);
            }
        }
        input.uRippleCount.value = count;

        count = 0;
        const jets = uniforms.waterJets.value;
        jets[0].z = jets[1].z = 0;
        const bots = frame.bots;
        if (bots) {
            for (let i = 0; i < bots.length && count < MAX_ROBOTS; i++) {
                const state = bots[i] && bots[i].state;
                if (!state) continue;
                const x = state.px || state.x;
                const z = state.pz || state.z;
                const lift = Math.max(0, state.flightLift || 0);
                const influence = frame.waveInfluence ? frame.waveInfluence(lift) : 1 - smooth(0.18, 1.35, lift) * 0.86;
                robotData[count].set(x, z, influence, 0);
                if (count < 2 && bots[i].loaded !== false) {
                    jets[count].set(x, z, clamp((influence - 0.14) / 0.86, 0, 1), bots[i].id === 'red' ? 1 : 0);
                }
                count++;
            }
        }
        input.uRobotCount.value = count;

        const weights = frame.weights;
        const mouse = frame.mouse;
        const text = weights ? Math.max(0, weights.text) : 0;
        const vortex = weights ? Math.max(0, weights.vortex) : 0;
        const mouseWeight = weights && mouse && mouse.active ? Math.max(0, weights.mouse) : 0;
        uniforms.waterModes.value.set(text, mouseWeight, weights ? Math.max(0, weights.colour) : 0, vortex);
        // heightAt: rings * ringScale, and * stormScale while the storm mode (the one without a weight of its own) runs
        const storm = weights ? clamp(1 - text - Math.max(0, weights.mouse) - Math.max(0, weights.colour) - vortex, 0, 1) : 0;
        const ringScale = frame.ringScale === undefined ? 1 : frame.ringScale;
        const stormScale = frame.stormScale === undefined ? 1 : frame.stormScale;
        input.uRingScale.value = ringScale + (stormScale - ringScale) * storm;
        input.uMouseRound.value = frame.mouseRound ? 1 : 0;
        input.uVortex.value = vortex;
        input.uMouse.value.set(mouse ? mouse.x : 0, mouse ? mouse.z : 0, mouseWeight, mouse && mouse.down ? 1 : 0);
        input.uModePhase.value.set((t * 8.4) % TAU, (t * 5.5) % TAU);

        input.uTextWeight.value = 0;
        uniforms.waterTextArea.value.w = 0;
        if (text <= 0.001 || !frame.textMask || !frame.textSample) return;
        const area = frame.textArea;
        if (textSource !== frame.textMask.data || (area && (area.width !== textWidth || area.depth !== textDepth))) {
            buildText(frame);
        }
        input.uTextWeight.value = text;
        if (area) uniforms.waterTextArea.value.set(area.width, area.depth, area.centreZ, text);
        else uniforms.waterTextArea.value.w = text;
        const lift = input.uLetterLift.value;
        const relief = frame.textRelief === undefined ? 0.07 : frame.textRelief;
        const letters = frame.letters;
        for (let i = 0; i < LETTERS; i++) {
            if (!letters || i >= letters.length) { lift[i] = 0; continue; }
            const elapsed = Math.max(0, (frame.textElapsed || 0) - letters[i].delay);
            const rise = smooth(0, 1.4, elapsed);
            const overshoot = Math.sin(clamp(elapsed / 1.45, 0, 1) * Math.PI) * Math.exp(-elapsed * 0.9) * 0.34;
            const settle = 0.9 + Math.sin(t * 0.9 + i * 0.7) * 0.08;
            lift[i] = (rise * relief + overshoot * 0.2) * settle * text;
        }
    }

    function baseHeight(x, z) {
        const base = input.uBase.value;
        return (Math.sin(x * 0.46 + base.x) * 0.22 + Math.sin(z * 0.68 - base.y) * 0.18
            + Math.sin((x + z) * 0.32 + base.z) * 0.12) * input.uSwell.value;
    }

    function updateCPU(frame) {
        const count = input.uImpulseCount.value;
        for (let row = 0; row < height; row++) {
            const z = -grid.depth / 2 + row * stepZ;
            for (let col = 0; col < width; col++) {
                const x = -grid.width / 2 + col * stepX;
                const i = row * width + col;
                cpuValues[i * 2] = frame.heightAt ? frame.heightAt(x, z) : baseHeight(x, z);
                let energy = 0;
                for (let k = 0; k < count; k++) {
                    const dx = x - impulseData[k].x;
                    const dz = z - impulseData[k].y;
                    const d = Math.sqrt(dx * dx + dz * dz) - impulseData[k].z;
                    if (d < 1.5 && d > -1.5) energy += Math.exp(-d * d * 3.2) * impulseData[k].w;
                }
                cpuValues[i * 2 + 1] = Math.min(energy, 2);
            }
        }
        const half = THREE.DataUtils.toHalfFloat;
        for (let row = 0; row < height; row++) {
            const up = Math.max(0, row - 1);
            const down = Math.min(height - 1, row + 1);
            for (let col = 0; col < width; col++) {
                const left = Math.max(0, col - 1);
                const right = Math.min(width - 1, col + 1);
                const i = row * width + col;
                cpuData[i * 4] = half(cpuValues[i * 2]);
                cpuData[i * 4 + 1] = half((cpuValues[(row * width + right) * 2] - cpuValues[(row * width + left) * 2])
                    / ((right - left) * stepX));
                cpuData[i * 4 + 2] = half((cpuValues[(down * width + col) * 2] - cpuValues[(up * width + col) * 2])
                    / ((down - up) * stepZ));
                cpuData[i * 4 + 3] = half(cpuValues[i * 2 + 1]);
            }
        }
        cpuTexture.needsUpdate = true;
    }

    // frame: { time, impulses, ripples, bots, swell, waveInfluence, weights, mouse, textMask, glowMask, textSample,
    //          letters, textElapsed, textRelief, textArea, ringScale, stormScale, mouseRound, heightAt (CPU upload only) }
    function update(frame) {
        if (disposed || !frame) return;
        gather(frame);
        if (!gpu) {
            updateCPU(frame);
            return;
        }
        const previous = renderer.getRenderTarget();
        quad.material = heightMaterial;
        renderer.setRenderTarget(heightTarget);
        renderer.render(quad, ortho);
        quad.material = slopeMaterial;
        renderer.setRenderTarget(fieldTarget);
        renderer.render(quad, ortho);
        renderer.setRenderTarget(previous);
    }

    // Starts to build the pass shaders in the background, one promise for each.
    function compile() {
        if (disposed || !gpu) return [];
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(heightTarget);
        const jobs = [heightMaterial, slopeMaterial].map(function (material) {
            quad.material = material;
            return renderer.compileAsync(quad, ortho);
        });
        renderer.setRenderTarget(previous);
        return jobs;
    }

    // For tests only (allocates): the field as floats, four per texel.
    function readback() {
        if (disposed) return null;
        const raw = gpu ? new Uint16Array(width * height * 4) : cpuData;
        if (gpu) renderer.readRenderTargetPixels(fieldTarget, 0, 0, width, height, raw);
        const data = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i++) data[i] = THREE.DataUtils.fromHalfFloat(raw[i]);
        return { data, width, height, sub, cols, rows };
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        for (const item of [heightTarget, fieldTarget, heightMaterial, slopeMaterial, triangle, cpuTexture,
            textData, glowMap, emptyText, emptyGlow]) if (item) item.dispose();
    }

    return {
        get texture() { return disposed ? null : uniforms.waterFieldMap.value; },
        uniforms, cols, rows, sub, width: grid.width, depth: grid.depth, mode: gpu ? 'gpu' : 'cpu',
        update, compile, readback, dispose
    };
}

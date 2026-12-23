// Water look of the ThreeDee stage. One MeshStandardMaterial, rewritten in onBeforeCompile: three keeps doing the
// scene lights (impact flashes give glints) and the robot shadows, the colour itself is composed here from the
// planar reflection, the water body, the grid, foam and the mode effects. Values above 1.0 only on flares.
//
// `mesh` lies on the GPU height field, `skirt` carries the same look on to the horizon.

import * as THREE from 'three';
import { WATER_HEIGHT_GLSL } from './water-field.js';

const GRID_CENTRE_Z = -5.3;
const WATER_Y = -2.55;
const TINT_COLS = 49;
const TINT_ROWS = 29;
// distances of the skirt rings from the edge of the simulated field
const SKIRT_SIDE = [0.15, 0.35, 0.65, 1.1, 1.8, 2.7, 4, 6, 9, 14, 21, 32, 50, 80, 130, 220, 400, 700, 1000];
const SKIRT_FRONT = [0.15, 0.35, 0.65, 1.1, 1.8, 2.7, 4, 6, 9, 16, 30];

// Slopes of three trains of sharp-crested swell and the weather (xy, gust), long soft patches that hide repetition.
const SWELL_GLSL = `
vec2 swellTrain(vec2 p, vec2 dir, float length_, float speed, float steep, float warp) {
    float k = 6.2831853 / length_;
    float a = dot(p, dir) * k - waterTime * speed + warp;
    return dir * exp(1.8 * (sin(a) - 1.0)) * cos(a) * 1.8 * steep;
}
vec3 waterSwellAt(vec2 p) {
    vec4 weather = textureLod(waterRipples, p * 0.061 + waterDrift[1].zw, 1.0);
    float warp = weather.a * 7.0;
    return vec3(swellTrain(p, vec2(0.309, 0.951), 2.30, 1.5, 0.082, warp)
        + swellTrain(p, vec2(-0.574, 0.819), 1.45, 1.9, 0.048, -warp * 1.3)
        + swellTrain(p, vec2(0.819, 0.574), 3.40, 1.2, 0.058, warp * 0.7), weather.b);
}
`;

const VERTEX_PARS = `
${WATER_HEIGHT_GLSL}
uniform sampler2D waterRipples;
uniform vec4 waterDrift[2];
uniform float waterTime;
#ifndef WATER_SKIRT
varying vec3 vSwell;
#endif
uniform mat4 waterMirrorMatrix;
varying vec4 vMirror;
${SWELL_GLSL}
uniform vec3 waterBase;
uniform float waterSwell;
varying vec2 vGrid;
varying vec3 vWaterWorld;
varying vec4 vWaterClip;
#ifdef WATER_SKIRT
varying vec3 vSkirt;            // slope x, slope z, ring energy
#endif
float waterHeight;
vec2 waterSlope;

void waterSurface(vec2 p) {
#ifdef WATER_SKIRT
    vec2 q = clamp(p, -waterFieldInfo.xy, waterFieldInfo.xy);
    float outside = length(p - q);
    float fade = 1.0 - smoothstep(6.0, 34.0, outside);
    float blend = smoothstep(0.0, 2.5, outside);
    vec3 phase = vec3(p.x * 0.46 + waterBase.x, p.y * 0.68 - waterBase.y, (p.x + p.y) * 0.32 + waterBase.z);
    float base = (sin(phase.x) * 0.22 + sin(phase.y) * 0.18 + sin(phase.z) * 0.12) * waterSwell * fade;
    vec2 baseSlope = vec2(cos(phase.x) * 0.1012 + cos(phase.z) * 0.0384,
        cos(phase.y) * 0.1224 + cos(phase.z) * 0.0384) * waterSwell * fade;
    vec2 size = vec2(textureSize(waterFieldMap, 0));
    vec4 edge = textureLod(waterFieldMap, ((q + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (size - 1.0) + 0.5) / size, 0.0);
    waterHeight = mix(waterFieldHeight(q), base, blend);
    waterSlope = mix(edge.gb, baseSlope, blend);
    vSkirt = vec3(waterSlope, edge.a * (1.0 - blend));
#else
    ivec2 cell = ivec2(floor((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * waterFieldInfo.zw + 0.5));
    vec4 field = texelFetch(waterFieldMap, cell * int(waterFieldSub), 0);
    waterHeight = field.r;
    waterSlope = field.gb;
    vSwell = waterSwellAt(p);
#endif
}
`;

const FRAGMENT_PARS = `
uniform sampler2D waterFieldMap;
uniform vec4 waterFieldInfo;
uniform vec4 waterModes;            // text, mouse, colour, vortex
uniform vec4 waterMouse;
uniform vec4 waterJets[2];          // x, z, strength, red
uniform float waterTime, waterFlicker;
uniform sampler2D waterRipples;     // rg slope, b height, a noise (tiles)
uniform vec4 waterDrift[2];         // scroll offsets of the three ripple layers and the gusts
uniform sampler2D waterTextGlow;
uniform vec4 waterTextArea;         // width, depth, centre z, weight
uniform sampler2D waterTintMap;
uniform sampler2D waterMirror, waterMirrorDepth;
uniform mat4 waterMirrorInverse;
varying vec4 vMirror;
uniform float waterMirrorOn;
varying vec2 vGrid;
varying vec3 vWaterWorld;
varying vec4 vWaterClip;
#ifdef WATER_SKIRT
varying vec3 vSkirt;
${SWELL_GLSL}
#else
varying vec3 vSwell;
#endif

vec3 waterN;                        // world normal of this pixel
vec2 waterRipple;                   // fine slopes alone
vec2 waterSwellSlope;
vec2 waterBroad;                    // the slopes that may move the mirror picture
float waterSteep;
vec2 waterLie;                      // slope of the drawn surface
float waterEnergy;
float waterHeightHere;

const mat2 RIPPLE_A = mat2(0.940, 0.342, -0.342, 0.940);
const mat2 RIPPLE_B = mat2(-0.500, 0.866, -0.866, -0.500);
const mat2 RIPPLE_C = mat2(0.309, -0.951, 0.951, 0.309);

// slopes in world axes of one rotated and scrolling layer of the ripple tile
vec2 rippleLayer(mat2 turn, vec2 p, float size, vec2 drift) {
    vec2 s = texture2D(waterRipples, turn * p / size + drift).rg * 2.0 - 1.0;
    return s * turn;
}

void waterNormalSetup() {
    vec2 p = vGrid;
#ifdef WATER_SKIRT
    vec2 slope = vSkirt.xy;
    waterEnergy = vSkirt.z;
#else
    vec2 size = vec2(textureSize(waterFieldMap, 0));
    vec4 field = texture2D(waterFieldMap, ((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (size - 1.0) + 0.5) / size);
    vec2 slope = field.gb;
    waterEnergy = field.a;
#endif
    waterLie = slope;
    waterHeightHere = vWaterWorld.y - (${WATER_Y.toFixed(2)});
    // steep faces show no fine grain: it only reads as specks there
    waterSteep = dot(slope, slope);
    float grain = 1.0 / (1.0 + 2.5 * waterSteep);
#ifdef WATER_SKIRT
    vec3 swell = waterSwellAt(p);
#else
    vec3 swell = vSwell;
#endif
    float wind = (0.45 + 1.1 * smoothstep(0.3, 0.72, swell.z)) * grain;
    // the swell fades out before its shortest wave gets close to a pixel
    waterSwellSlope = swell.xy * (1.0 - smoothstep(0.12, 0.40, fwidth(p.y)));
    vec2 broad = rippleLayer(RIPPLE_A, p, 8.3, waterDrift[0].xy) * 0.085 * grain
        + rippleLayer(RIPPLE_B, p, 3.1, waterDrift[0].zw) * 0.052 * wind;
    vec2 r = broad + rippleLayer(RIPPLE_C, p, 1.13, waterDrift[1].xy) * 0.028 * wind + waterSwellSlope;
    waterBroad = slope + waterSwellSlope + broad;
    // rings ruffle the surface, jets blow it up
    float churn = waterEnergy * 0.5;
    for (int i = 0; i < 2; i++) {
        vec2 d = p - waterJets[i].xy;
        churn += exp(-dot(d, d) * 2.6) * waterJets[i].z;
    }
    if (churn > 0.03) {
        vec2 s = textureLod(waterRipples, RIPPLE_A * p / 1.1 + waterDrift[1].xy * 7.0, 1.0).rg * 2.0 - 1.0;
        r += s * RIPPLE_A * 0.055 * min(churn, 1.0) * grain;
    }
    waterRipple = r;
    // steep faces are lit as if a little flatter
    slope = slope / (1.0 + 0.25 * waterSteep) + r;
    waterN = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 view = normalize(cameraPosition - vWaterWorld);
    // fine waves may not turn a pixel away from the eye
    waterN = normalize(waterN + view * max(0.0, 0.045 - dot(waterN, view)) * 1.5);
}

// 1 where the mirror camera sees something close to the water: a robot, a mine, not the sky or the far ranges.
float mirrorNear(vec2 uv) {
    float depth = textureLod(waterMirrorDepth, uv, 0.0).x;
    if (depth >= 0.99999) return 0.0;
    vec4 hit = waterMirrorInverse * vec4(uv, depth, 1.0);
    return 1.0 - smoothstep(12.0, 30.0, distance(vWaterWorld, hit.xyz / hit.w));
}

// What the mirror shows along the reflected ray; \`near\` goes to 1 where that is something close by.
vec3 mirrorColour(vec3 view, out float near) {
    near = 0.0;
    vec3 fallback = vec3(0.0034, 0.0100, 0.0300);
    if (waterMirrorOn < 0.5) return fallback;
    vec2 flat0 = vMirror.xy / vMirror.w;
    float dist = distance(cameraPosition, vWaterWorld);
    float closeBy = 1.0 - smoothstep(12.0, 26.0, dist);
    // waves throw the picture mostly up and down; far water is calm again, so that the horizon closes like a mirror
    float calm = (1.0 - smoothstep(14.0, 90.0, dist)) * (1.0 - 0.55 * closeBy);
    vec2 uv = flat0 + clamp(waterBroad * vec2(0.055, 0.34) * calm, vec2(-0.012, -0.070), vec2(0.012, 0.070));
    // the picture of close things breaks into horizontal ribbons: slices pushed sideways, dark water between
    float phase = vWaterWorld.z * 15.0 + waterSwellSlope.x * 14.0 + sin(vWaterWorld.x * 2.3) * 1.4 - waterTime * 2.2;
    float sharp = closeBy * (1.0 - smoothstep(0.7, 2.0, fwidth(phase)));
    uv.x += sin(phase) * 0.0045 * sharp;
    float ribbon = 1.0 - 0.72 * sharp * smoothstep(0.15, 0.85, sin(phase * 0.63 + 1.7));
    float lod = clamp(0.5 + log2(1.0 + dist * 0.12), 0.0, 3.5);
    vec3 colour = textureLod(waterMirror, uv, lod).rgb;
    if (closeBy > 0.0) near = mirrorNear(uv);
    // rays that leave the mirrored picture see the open sky, without a smeared last row
    float outside = max(smoothstep(0.955, 1.0, uv.y), 1.0 - smoothstep(0.0, 0.045, uv.y));
    colour = mix(colour, fallback, outside);
    // bright far things are compressed, so that the crystals do not turn the sea into a lamp; glows that write
    // no depth (flames) are held back harder
    float peak = max(colour.r, max(colour.g, colour.b));
    colour /= 1.0 + (1.1 - 0.75 * near) * peak + (1.0 - near) * 2.0 * max(0.0, peak - 0.35) * closeBy;
    return min(colour * ribbon, vec3(6.0));
}

float gridAxis(float coord, out float halo) {
    float width = max(fwidth(coord), 1e-4);
    float px = abs(fract(coord - 0.5) - 0.5) / width;
    float visible = 1.0 - smoothstep(0.11, 0.36, width);
    float soft = max(0.0, 1.0 - px * px * 0.05);
    halo = soft * soft * visible;
    return clamp(1.12 - px, 0.0, 1.0) * visible;
}

vec3 waterShade(vec3 lightSpecular, vec3 lightDiffuse, float shadow) {
    vec2 p = vGrid;
    vec3 view = normalize(cameraPosition - vWaterWorld);
    float dist = distance(cameraPosition, vWaterWorld);
    float ndv = clamp(dot(waterN, view), 0.0, 1.0);
    float across = vWaterClip.x / vWaterClip.w;
    // the middle stays calm: chat text stands there
    float side = smoothstep(0.16, 0.74, abs(across));
    float violet = smoothstep(-2.6, 3.4, vWaterWorld.x);

    float near;
    vec3 mirror = mirrorColour(view, near);
    float fresnel = 0.035 + 0.965 * pow(1.0 - ndv, 4.2);
    // things close by keep a readable reflection also where the eye looks steeply down
    fresnel = max(fresnel, 0.56 * near);

    // deep body with light scattered in the crests
    vec3 deep = vec3(0.0010, 0.0036, 0.0105);
    vec3 scatter = mix(vec3(0.0000, 0.0150, 0.0240), vec3(0.0085, 0.0045, 0.0300), violet);
    float crest = smoothstep(-0.12, 0.34, waterHeightHere);
    float facing = clamp(dot(waterRipple, view.xz) * -3.5 + 0.45, 0.0, 1.0);
    vec3 body = deep + scatter * crest * (0.25 + 0.75 * facing);
    body *= 0.45 + 0.55 * shadow;
    // the bright crystals would turn the sea into a lamp: the far mirror is held back, near things are not
    vec3 colour = mix(body, mirror * (0.72 + 0.28 * shadow) * vec3(0.90, 0.97, 1.06) * mix(0.62, 1.2, near), fresnel);
    // thin cold light on the faces of the small waves, so that the dark water keeps its drawing
    float edge = smoothstep(0.030, 0.105, -waterRipple.y + waterRipple.x * 0.35);
    float soft = 1.0 - smoothstep(9.0, 34.0, dist);
    colour += mix(vec3(0.0040, 0.0300, 0.0520), vec3(0.0210, 0.0110, 0.0660), violet) * edge * edge
        * soft * (0.55 + 0.75 * crest) * (0.7 + 0.5 * side) / (1.0 + 2.0 * waterSteep);

    // glitter of the two crystal ranges
    if (side > 0.0 && dist < 70.0) {
        vec3 ray = reflect(-view, waterN);
        vec3 off = ray - vec3(across < 0.0 ? -0.565 : 0.565, 0.150, -0.811);
        float sparkle = (1.0 - smoothstep(18.0, 70.0, dist)) / (1.0 + 8.0 * waterSteep);
        colour += (across < 0.0 ? vec3(0.03, 0.55, 0.60) : vec3(0.34, 0.12, 0.70))
            * exp(-dot(off, off * vec3(40.0, 420.0, 20.0))) * sparkle * side;
    }

    // flashes and jets glint on the small waves; compressed, or the glints draw contour lines around the lamp
    colour += lightSpecular * 0.22 / (1.0 + 1.6 * max(lightSpecular.r, max(lightSpecular.g, lightSpecular.b))) + lightDiffuse;

    // mode colours lie in the water and take over the grid
    vec4 tint = vec4(0.0);
    if (waterModes.z + waterModes.w > 0.001) {
        vec2 tintSize = vec2(${TINT_COLS}.0, ${TINT_ROWS}.0);
        vec2 uv = ((p + waterFieldInfo.xy) / (2.0 * waterFieldInfo.xy) * (tintSize - 1.0) + 0.5) / tintSize;
        tint = textureLod(waterTintMap, uv, 0.0);
        colour = mix(colour, colour * 0.5 + tint.rgb * (0.016 + 0.040 * side) * (0.45 + 0.55 * facing), tint.a);
    }

    // grid lines on the surface, bent a little by the fine waves
    vec2 coord = p * 2.0 + waterRipple * 0.16 + waterSwellSlope * 1.5;
    float haloX, haloZ;
    float lineX = gridAxis(coord.x, haloX);
    float lineZ = gridAxis(coord.y, haloZ);
    float line = max(lineX, lineZ * 0.85);
    float halo = max(haloX, haloZ * 0.8);
    vec3 gridColour = mix(vec3(0.010, 0.500, 0.720), vec3(0.330, 0.110, 0.860), violet);
    gridColour = mix(gridColour, tint.rgb, tint.a * 0.9);
    gridColour = mix(gridColour, vec3(1.0, 0.03, 0.09), waterFlicker);
    // the lines glint unevenly, like something lying in moving water
    float glint = textureLod(waterRipples, p * 0.23 + waterDrift[1].zw * 3.0, 1.0).a;
    // waves and passing rings light the lines, but never far above their calm brightness
    float ring = min(waterEnergy, 1.0) * exp(-max(dist - 8.0, 0.0) * 0.08);
    float lift = min((0.80 + 0.35 * crest) * (1.0 + 0.40 * ring), 1.30);
    float strength = (0.065 + 0.45 * side) * lift * (0.45 + 1.1 * glint * glint)
        * mix(0.55, 1.0, smoothstep(3.5, 9.5, dist)) * exp(-max(dist - 5.0, 0.0) * 0.085)
        * (1.0 + 0.9 * tint.a + 0.8 * waterFlicker);
    float grid = (line * 0.82 + halo * 0.07) * strength * (0.5 + 0.5 * shadow);
    colour += gridColour * grid;
    colour += gridColour * ring * 0.0045;

    // a soft pale crest where several rings meet, on the tops alone: rings can lift the energy over a whole
    // stretch of sea, and noise patches there read as camouflage
    float foam = smoothstep(1.4, 2.6, waterEnergy) * smoothstep(0.05, 0.22, waterHeightHere) * 0.14;
    // jets: the light of the nozzle on the water, its broken streak towards the eye and the white dent
    for (int i = 0; i < 2; i++) {
        float power = waterJets[i].z;
        vec2 d = p - waterJets[i].xy;
        if (power <= 0.0 || abs(d.x) > 1.0 || d.y < -0.9 || d.y > 2.8) continue;
        vec3 jet = mix(vec3(0.02, 0.50, 0.78), vec3(1.10, 0.28, 0.030), waterJets[i].w);
        float r2 = dot(d, d);
        float rough = waterRipple.x * 3.0 - waterRipple.y * 9.0;
        float boil = max(0.0, 1.0 - r2 * 9.0) * clamp(0.6 + rough, 0.0, 1.0);
        float run = d.y > 0.0 ? d.y * d.y * 0.45 : d.y * d.y * 6.0;
        float streak = exp(-d.x * d.x * 13.0 - run) * smoothstep(-0.35, 0.75, 0.2 + rough);
        foam = max(foam, boil * power * 0.6);
        colour += jet * (streak * 0.36 + max(0.0, 1.0 - r2) * 0.05 + boil * 0.28) * power;
    }
    colour = mix(colour, vec3(0.17, 0.33, 0.46) * (0.55 + 0.45 * shadow), clamp(foam, 0.0, 1.0) * 0.6);

    if (waterMouse.z > 0.001) {
        vec2 d = p - waterMouse.xy;
        colour += vec3(0.02, 0.20, 0.34) * exp(-dot(d, d) * 1.4) * waterMouse.z * (0.35 + 0.65 * line);
    }

    // the AURA GO letters: a block of water that stands up, lit on its edges. No derivative and no implicit mip
    // level inside the branch, or D3D runs it for every pixel of every mode.
    vec2 footprint = fwidth(p) / waterTextArea.xy;
    if (waterTextArea.w > 0.001) {
        // partly pinned to the calm level, so that passing waves bend the word without tearing it
        float level = ${(WATER_Y + 0.11).toFixed(2)};
        vec3 ray = vWaterWorld - cameraPosition;
        vec3 pinned = cameraPosition + ray * ((level - cameraPosition.y) / min(ray.y, -0.01));
        // only a little: on a high crest the eye would otherwise see far rows of the word smeared into a bar
        vec2 slip = pinned.xz - vec2(0.0, ${GRID_CENTRE_Z.toFixed(2)}) - p;
        vec2 q = p + clamp(slip * 0.7, vec2(-0.25, -0.40), vec2(0.25, 0.40));
        vec2 uv = vec2(q.x / waterTextArea.x + 0.5, (q.y - waterTextArea.z) / waterTextArea.y + 0.5);
        if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
            // mask texels per pixel pick the level, the same number is the width of the anti-aliased edge
            vec2 size = vec2(textureSize(waterTextGlow, 0));
            float texels = max(footprint.x * size.x, footprint.y * size.y);
            float level0 = clamp(log2(max(texels, 1.0)) - 0.5, 0.0, 3.0);
            float a = textureLod(waterTextGlow, uv, level0).r;
            float w = clamp(texels * 0.09, 0.02, 0.22);   // 2w stays under 0.5: no rim where the mask is empty
            float fill = smoothstep(0.5 - w, 0.5 + w, a);
            // towards the far left, in the units of the letters
            vec2 away = vec2(-0.030, -0.115) * (waterTextArea.x / 9.0) / waterTextArea.xy;
            float farSide = textureLod(waterTextGlow, uv + away, level0).r;
            float nearSide = textureLod(waterTextGlow, uv - away, level0).r;
            float lit = fill * (1.0 - smoothstep(0.35, 0.65, farSide));
            float shaded = fill * (1.0 - smoothstep(0.35, 0.65, nearSide));
            // the front wall below the near edges makes the block
            float wall = (1.0 - fill) * smoothstep(0.35, 0.65, textureLod(waterTextGlow, uv + away * 1.9, level0).r);
            float rim = 1.0 - smoothstep(w * 0.6, w * 2.0, abs(a - 0.5));
            float aura = textureLod(waterTextGlow, uv, 4.5).r;
            vec3 glow = mix(vec3(0.012, 0.50, 0.70), vec3(0.28, 0.17, 0.86), smoothstep(0.34, 0.70, uv.x));
            float swim = 0.8 + 0.4 * facing;
            vec3 face = glow * (0.100 + 0.070 * smoothstep(-0.5, 0.5, -waterRipple.y * 9.0)) + colour * 0.25;
            face += glow * (lit * 0.45 * swim) + vec3(0.05, 0.09, 0.11) * lit;
            face *= 1.0 - 0.45 * shaded;
            vec3 letters = mix(colour, glow * 0.022 + colour * 0.3, wall);
            letters = mix(letters, face, fill) + glow * (rim * 0.40 * swim + aura * aura * 0.035 * (1.0 - fill));
            colour = mix(colour, letters, waterTextArea.w);
        }
    }

    // far away everything sinks into the haze of the horizon
    vec3 haze = vec3(0.0075, 0.0235, 0.0520) + mix(vec3(0.0, 0.0055, 0.0055), vec3(0.0038, 0.0005, 0.0083), violet);
    return mix(colour, haze, smoothstep(45.0, 420.0, dist));
}
`;

// Instead of three's light loop (a fifth of the frame on integrated graphics): only the point lights matter here,
// the sharp glint of an impact or a jet on the small waves and a little of its colour in the water.
const LIGHTS = `
vec3 waterGlint = vec3(0.0);
vec3 waterWash = vec3(0.0);
#if NUM_POINT_LIGHTS > 0
    vec3 waterEye = normalize(vViewPosition);
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
        if ( pointLights[ i ].color.r + pointLights[ i ].color.g + pointLights[ i ].color.b > 0.001 ) {
            vec3 toLight = pointLights[ i ].position + vViewPosition;
            float range = length( toLight );
            vec3 l = toLight / range;
            vec3 radiance = pointLights[ i ].color * getDistanceAttenuation( range, pointLights[ i ].distance, pointLights[ i ].decay );
            waterGlint += radiance * pow( saturate( dot( normal, normalize( l + waterEye ) ) ), 90.0 );
            waterWash += radiance * saturate( dot( normal, l ) );
        }
    }
    #pragma unroll_loop_end
#endif
`;

// The robots' shadow as a soft patch under each of them: the filtered shadow map lookup cost over a
// millisecond on integrated graphics and hardly shows on a dark mirror.
const OUTPUT = `
vec2 waterToA = vGrid - waterJets[ 0 ].xy - vec2( 0.25, -0.1 ), waterToB = vGrid - waterJets[ 1 ].xy - vec2( 0.25, -0.1 );
float waterLit = 1.0 - 0.45 * ( max( 0.0, 1.0 - dot( waterToA, waterToA ) * 1.6 ) + max( 0.0, 1.0 - dot( waterToB, waterToB ) * 1.6 ) );
vec3 outgoingLight = waterShade( waterGlint, waterWash * vec3( 0.0008, 0.0020, 0.0042 ), waterLit );
#include <opaque_fragment>
`;

// Tiling ripple map: slopes of a periodic height field of many small waves with sharpened crests, the height
// itself and an independent smooth noise. Seeded, so every start looks the same.
function createRippleTexture() {
    const size = 256;
    let seed = 0x7a31;
    const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        return (seed >>> 0) / 4294967296;
    };
    const height = new Float32Array(size * size);
    const noise = new Float32Array(size * size);
    const cosX = new Float32Array(size);
    const sinX = new Float32Array(size);
    const cosY = new Float32Array(size);
    const sinY = new Float32Array(size);
    function addWaves(target, count, low, high, falloff, sharp) {
        for (let n = 0; n < count; n++) {
            const k = low * Math.pow(high / low, random());
            const angle = random() * Math.PI * 2;
            const kx = Math.round(Math.cos(angle) * k);
            const ky = Math.round(Math.sin(angle) * k);
            if (!kx && !ky) continue;
            const amp = Math.pow(Math.hypot(kx, ky), -falloff);
            const shift = random() * Math.PI * 2;
            for (let i = 0; i < size; i++) {
                const a = Math.PI * 2 * i / size;
                cosX[i] = Math.cos(a * kx);
                sinX[i] = Math.sin(a * kx);
                cosY[i] = Math.cos(a * ky + shift);
                sinY[i] = Math.sin(a * ky + shift);
            }
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const s = sinX[x] * cosY[y] + cosX[x] * sinY[y];
                    // 1 - |sin| has narrow crests and wide troughs
                    target[y * size + x] += amp * (sharp ? 1 - Math.sqrt(s * s * 0.96 + 0.04) * 1.35 : s);
                }
            }
        }
    }
    addWaves(height, 26, 3, 11, 1.35, true);
    addWaves(height, 40, 11, 34, 1.55, false);
    addWaves(noise, 48, 3, 18, 0.9, false);

    const slopeX = new Float32Array(size * size);
    const slopeY = new Float32Array(size * size);
    let power = 0;
    let low = Infinity;
    let high = -Infinity;
    let noiseLow = Infinity;
    let noiseHigh = -Infinity;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = y * size + x;
            slopeX[i] = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size];
            slopeY[i] = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
            power += slopeX[i] * slopeX[i] + slopeY[i] * slopeY[i];
            low = Math.min(low, height[i]);
            high = Math.max(high, height[i]);
            noiseLow = Math.min(noiseLow, noise[i]);
            noiseHigh = Math.max(noiseHigh, noise[i]);
        }
    }
    const scale = 0.42 / Math.sqrt(power / (size * size * 2));
    const data = new Uint8Array(size * size * 4);
    const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let i = 0; i < size * size; i++) {
        data[i * 4] = byte(slopeX[i] * scale * 0.5 + 0.5);
        data[i * 4 + 1] = byte(slopeY[i] * scale * 0.5 + 0.5);
        data[i * 4 + 2] = byte((height[i] - low) / (high - low));
        data[i * 4 + 3] = byte((noise[i] - noiseLow) / (noiseHigh - noiseLow));
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 2;
    texture.needsUpdate = true;
    return texture;
}

// Grid of the simulated field: the same vertices and the same diagonal as renderedWaterHeight uses.
function createSurfaceGeometry(xs, zs, keep) {
    const positions = new Float32Array(xs.length * zs.length * 3);
    for (let row = 0; row < zs.length; row++) {
        for (let col = 0; col < xs.length; col++) {
            const i = (row * xs.length + col) * 3;
            positions[i] = xs[col];
            positions[i + 2] = zs[row];
        }
    }
    const index = [];
    // near rows first, so that the depth test drops the hidden backs of the waves before they are shaded
    for (let row = zs.length - 2; row >= 0; row--) {
        for (let col = 0; col < xs.length - 1; col++) {
            if (keep && !keep(col, row)) continue;
            const a = row * xs.length + col;
            const b = a + xs.length;
            index.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const normals = new Float32Array(positions.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(index);
    return geometry;
}

export function createWater(grid, field) {
    const halfW = grid.width / 2;
    const halfD = grid.depth / 2;
    const cols = field.cols;
    const rows = field.rows;
    const xs = [];
    const zs = [];
    for (let i = 0; i <= cols; i++) xs.push(-halfW + grid.width * i / cols);
    for (let i = 0; i <= rows; i++) zs.push(-halfD + grid.depth * i / rows);
    const outerX = [...SKIRT_SIDE.map(d => -halfW - d).reverse(), ...xs, ...SKIRT_SIDE.map(d => halfW + d)];
    const outerZ = [...SKIRT_SIDE.map(d => -halfD - d).reverse(), ...zs, ...SKIRT_FRONT.map(d => halfD + d)];
    const geometry = createSurfaceGeometry(xs, zs);
    const skirtGeometry = createSurfaceGeometry(outerX, outerZ, (col, row) => col < SKIRT_SIDE.length
        || col >= SKIRT_SIDE.length + cols || row < SKIRT_SIDE.length || row >= SKIRT_SIDE.length + rows);

    const ripples = createRippleTexture();
    const tintData = new Uint16Array(TINT_COLS * TINT_ROWS * 4);
    const tintMap = new THREE.DataTexture(tintData, TINT_COLS, TINT_ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
    tintMap.magFilter = tintMap.minFilter = THREE.LinearFilter;
    tintMap.needsUpdate = true;
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    const inverse = new THREE.Matrix4();
    let mirrorMatrix = null;

    const uniforms = Object.assign({}, field.uniforms, {
        waterRipples: { value: ripples },
        waterDrift: { value: [new THREE.Vector4(), new THREE.Vector4()] },
        waterFlicker: { value: 0 },
        waterTintMap: { value: tintMap },
        waterMirror: { value: blank },
        waterMirrorDepth: { value: blank },
        waterMirrorMatrix: { value: new THREE.Matrix4() },
        waterMirrorInverse: { value: inverse },
        waterMirrorOn: { value: 0 }
    });

    function createMaterial(skirt) {
        // the base is only there for the lights, shadows and output chunks of the scene
        const material = new THREE.MeshStandardMaterial();
        material.fog = false;
        material.defines = skirt ? { STANDARD: '', WATER_SKIRT: '' } : { STANDARD: '' };
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = VERTEX_PARS + shader.vertexShader
                .replace('#include <beginnormal_vertex>', 'waterSurface(position.xz);\n'
                    + 'vec3 objectNormal = normalize(vec3(-waterSlope.x, 1.0, -waterSlope.y));')
                .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, waterHeight, position.z);\n'
                    + 'vGrid = position.xz;\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n'
                    + 'vMirror = waterMirrorMatrix * vec4(vWaterWorld, 1.0);')
                .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWaterClip = gl_Position;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n'
                    + FRAGMENT_PARS)
                .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'
                    + 'waterNormalSetup();\nnormal = normalize((viewMatrix * vec4(waterN, 0.0)).xyz);')
                .replace('#include <opaque_fragment>', '');
            // from the light setup to the end of three's colour there is only our own code
            const from = shader.fragmentShader.indexOf('#include <lights_physical_fragment>');
            const to = shader.fragmentShader.indexOf('#include <tonemapping_fragment>');
            shader.fragmentShader = shader.fragmentShader.slice(0, from) + LIGHTS + OUTPUT
                + shader.fragmentShader.slice(to);
        };
        material.customProgramCacheKey = () => (skirt ? 'threedee-water-skirt' : 'threedee-water');
        return material;
    }

    const material = createMaterial(false);
    const skirtMaterial = createMaterial(true);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'threedee-water';
    const skirt = new THREE.Mesh(skirtGeometry, skirtMaterial);
    skirt.name = 'threedee-water-skirt';
    for (const part of [mesh, skirt]) {
        part.position.set(0, WATER_Y, GRID_CENTRE_Z);
        part.frustumCulled = false;
        // drawn first among the opaque things: robots and crystals are cheap, water pixels are not
        part.renderOrder = 1;
    }
    mesh.onBeforeRender = update;

    // the scrolling of the ripple layers, computed here so that long sessions keep their precision
    function update() {
        const t = field.uniforms.waterTime.value;
        const [first, second] = uniforms.waterDrift.value;
        first.set((t * 0.011) % 1, (t * 0.017) % 1, (t * -0.029) % 1, (t * 0.022) % 1);
        second.set((t * 0.041) % 1, (t * -0.053) % 1, (t * 0.0045) % 1, (t * 0.0031) % 1);
        if (mirrorMatrix) inverse.copy(mirrorMatrix).invert();
    }

    let disposed = false;
    return {
        mesh,
        skirt,
        uniforms,
        // data: TINT_COLS x TINT_ROWS RGBA floats over the grid (row = z, column = x), rgb linear colour and a
        // weight; null switches the tint off
        setTint(data) {
            if (disposed) return;
            const half = THREE.DataUtils.toHalfFloat;
            for (let i = 0; i < tintData.length; i++) tintData[i] = data ? half(data[i]) : 0;
            tintMap.needsUpdate = true;
        },
        tintCols: TINT_COLS,
        tintRows: TINT_ROWS,
        // red flicker of the grid, 0..1
        setFlicker(amount) {
            uniforms.waterFlicker.value = amount > 0 ? Math.min(1, amount) : 0;
        },
        setReflection(texture, matrix, depth) {
            mirrorMatrix = matrix || null;
            uniforms.waterMirrorOn.value = texture && matrix && depth ? 1 : 0;
            uniforms.waterMirror.value = texture || blank;
            uniforms.waterMirrorDepth.value = depth || blank;
            if (matrix) uniforms.waterMirrorMatrix.value = matrix;
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            if (mesh.parent) mesh.parent.remove(mesh);
            if (skirt.parent) skirt.parent.remove(skirt);
            for (const item of [geometry, skirtGeometry, material, skirtMaterial, ripples, tintMap, blank]) item.dispose();
        }
    };
}

// Puts something that lies on the water (oil slicks) onto the displaced surface. The geometry is in grid
// coordinates (a child of the old surface mesh); its own y stays as the lift above the water.
export function applyWaterDisplacement(material, field) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        if (before) before.call(material, shader, renderer);
        shader.uniforms.waterFieldMap = field.uniforms.waterFieldMap;
        shader.uniforms.waterFieldInfo = field.uniforms.waterFieldInfo;
        shader.uniforms.waterFieldSub = field.uniforms.waterFieldSub;
        let vertex = shader.vertexShader;
        if (vertex.includes('#include <begin_vertex>')) {
            vertex = vertex.replace('#include <begin_vertex>',
                '#include <begin_vertex>\ntransformed.y += waterFieldHeight(position.xz);');
        } else {
            vertex = vertex.replace(/\bposition\b/g, 'liftedPosition').replace(/void\s+main\s*\(\s*\)\s*\{/,
                'void main() {\nliftedPosition = position;\nliftedPosition.y += waterFieldHeight(position.xz);');
            vertex = 'vec3 liftedPosition;\n' + vertex;
        }
        shader.vertexShader = WATER_HEIGHT_GLSL + vertex;
    };
    material.customProgramCacheKey = () => 'threedee-on-water';
    material.needsUpdate = true;
}

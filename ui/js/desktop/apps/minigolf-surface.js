// Procedural surface detail for the course GLBs. The kit meshes carry vertex colours and no textures,
// so the grain lives in the shader: world space, albedo, roughness and normal only. Every layer fades
// with its size on screen, so nothing shimmers from the overview camera.
import * as THREE from 'three';
import { bakeRailField } from './minigolf-contact.js';

const NOISE = `
float sfHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float sfNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sfHash(i), sfHash(i + vec2(1.0, 0.0)), f.x), mix(sfHash(i + vec2(0.0, 1.0)), sfHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Signed noise (-0.5..0.5) that dies out before its cells get smaller than about two pixels.
float sfDetail(vec2 p) {
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    return (sfNoise(p) - 0.5) * (1.0 - smoothstep(0.35, 0.95, footprint));
}
// Anti-aliased line at every whole number of x, width in the same unit.
float sfLine(float x, float width) {
    float d = abs(fract(x + 0.5) - 0.5), w = fwidth(x);
    return (1.0 - smoothstep(width - w, width + w, d)) * (1.0 - smoothstep(0.2, 0.6, w));
}
// Distance to the nearest cell border of a jittered grid: cracks, pebbles and basalt joints.
float sfCells(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float first = 8.0, second = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y));
        float d = length(o + vec2(sfHash(i + o), sfHash(i + o + 17.3)) - f);
        if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    return second - first;
}
float sfCrack(vec2 p, float width) {
    float w = max(fwidth(p.x), fwidth(p.y));
    return (1.0 - smoothstep(width, width + w * 1.5, sfCells(p))) * (1.0 - smoothstep(0.15, 0.5, w));
}
vec3 sfBump(vec3 position, vec3 normal, float height, float facing) {
    vec3 sx = dFdx(position), sy = dFdy(position), r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * facing;
    return normalize(abs(det) * normal - sign(det) * (dFdx(height) * r1 + dFdy(height) * r2));
}
`;

// Each body reads p (world), n (world normal), lane (along, across) and writes diffuseColor,
// sfH (height in metres), sfR (roughness offset) and sfGlint (added light).
const TURF = `
float stripe = smoothstep(-0.2, 0.2, sin(lane.x * 5.4));
diffuseColor.rgb *= 0.86 + 0.23 * stripe;
float patchy = sfNoise(p.xz * 1.7) - 0.5;
float tuft = sfDetail(p.xz * 13.0);
// Fibres lean with the mowing direction, so neighbouring stripes catch the light differently.
float blade = sfDetail(vec2((lane.x + (stripe - 0.5) * lane.y * 0.6) * 24.0, lane.y * 75.0));
float fibre = sfDetail(p.xz * 58.0);
diffuseColor.rgb *= 1.0 + patchy * 0.16 + tuft * 0.16 + blade * 0.42 + fibre * 0.3;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.18, 0.6), clamp(tuft + blade, 0.0, 1.0) * 0.35);
sfH = tuft * 0.006 + blade * 0.004 + fibre * 0.003;
sfR = 0.05 - stripe * 0.08;
float tee = 1.0 - smoothstep(0.12, 0.55, length((p.xz - golfTee.xz) * vec2(1.0, 0.75)) + (sfNoise(p.xz * 9.0) - 0.5) * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 0.98, 0.72), tee * 0.55);
sfH -= tee * tuft * 0.004;
`;

const LANE = {
    pirate: TURF,
    temple: TURF,
    mars: TURF + `
// Fine dust blown into long streaks, along the same wind as the dunes outside.
vec2 wind = vec2(0.9, 0.44);
vec2 drift = vec2(dot(p.xz, wind), dot(p.xz, vec2(-wind.y, wind.x)));
drift.y += (sfNoise(drift * 0.9) - 0.5) * 0.45;
float dust = sfNoise(drift * vec2(1.3, 8.0)) * 0.55 + sfNoise(drift * vec2(3.0, 21.0) + 7.0) * 0.45;
dust = smoothstep(0.45, 0.9, dust);
// Mostly grain: separate specks gathered into drifts, over a very faint veil.
float grit = clamp(sfDetail(p.xz * 46.0) * 2.4, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.32, 0.2), dust * (0.04 + grit * 0.3));
`,
    volcano: TURF + `
// Sparse grains of pumice on the turf; a few of them still glow.
vec2 q = p.xz * 7.0, cell = floor(q);
float pick = sfHash(cell + 5.0);
float d = length(fract(q) - 0.5 - (vec2(sfHash(cell), sfHash(cell + 3.0)) - 0.5) * 0.6);
float size = 0.07 + sfHash(cell + 1.0) * 0.07 + step(0.93, pick) * 0.02, aa = max(fwidth(q.x), fwidth(q.y));
float speck = step(0.74, pick) * (1.0 - smoothstep(size - aa, size + aa, d)) * (1.0 - smoothstep(0.2, 0.5, aa));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.13, 0.05), speck * 0.75);
sfGlint += vec3(1.7, 0.45, 0.04) * speck * step(0.93, pick) * (0.7 + 0.3 * sin(golfTime * 2.0 + pick * 90.0));
`,
    frost: `
float cloudy = sfNoise(p.xz * 1.3) * 0.65 + sfNoise(p.xz * 3.7) * 0.35;
diffuseColor.rgb *= 0.86 + 0.26 * cloudy;
vec2 warped = p.xz + vec2(sfNoise(p.xz * 2.1), sfNoise(p.xz * 2.1 + 9.0)) * 0.5;
// A few long cracks only: a dense net would read as water over the lane.
float crack = sfCrack(warped * 0.85, 0.014) * smoothstep(0.45, 0.7, sfNoise(p.xz * 0.8 + 3.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.62, 0.76), 0.2);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.95, 1.0), crack * 0.6);
float needles = sfDetail(mat2(0.8, 0.6, -0.6, 0.8) * p.xz * vec2(52.0, 14.0)) + sfDetail(mat2(0.5, -0.87, 0.87, 0.5) * p.xz * vec2(48.0, 13.0));
diffuseColor.rgb *= 1.0 + needles * 0.2;
float rime = smoothstep(0.64, 0.95, sfNoise(p.xz * 7.0 + 11.0)) * (0.6 + sfDetail(p.xz * 34.0) * 1.4);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.97), clamp(rime, 0.0, 1.0) * 0.45);
sfH = rime * 0.004 - crack * 0.004;
sfR = -0.55 + rime * 0.45;
`,
    moon: `
// Hexagonal deck plates with recessed seams.
vec2 h = p.xz * 2.4, cell = vec2(1.0, 1.7320508);
vec2 a = mod(h, cell) - cell * 0.5, b = mod(h - cell * 0.5, cell) - cell * 0.5;
vec2 g = dot(a, a) < dot(b, b) ? a : b;
float edge = 0.5 - max(abs(g.x), dot(abs(g), vec2(0.5, 0.8660254)));
float w = fwidth(h.x) + fwidth(h.y);
float seam = (1.0 - smoothstep(0.018, 0.018 + w, edge)) * (1.0 - smoothstep(0.2, 0.6, w));
float plate = sfHash(floor((h - g) * 2.0 + 0.5));
diffuseColor.rgb *= 0.9 + 0.2 * plate + sfDetail(p.xz * 40.0) * 0.22;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, seam);
diffuseColor.rgb += vec3(0.05, 0.2, 0.32) * (1.0 - smoothstep(0.02, 0.07 + w, abs(edge - 0.07))) * (1.0 - smoothstep(0.1, 0.4, w)) * 0.18;
sfH = -seam * 0.006;
sfR = -0.28 + plate * 0.14;
`
};

const PARTS = {
    'floor-sand': `
float wave = sin(dot(p.xz, vec2(0.83, 0.55)) * 24.0 + sfNoise(p.xz * 2.4) * 7.0);
float ripple = wave * (1.0 - smoothstep(0.5, 1.5, fwidth(dot(p.xz, vec2(20.0, 13.0)))));
float grain = sfDetail(p.xz * 62.0), clump = sfDetail(p.xz * 17.0);
diffuseColor.rgb *= 1.0 + ripple * 0.1 + grain * 0.45 + clump * 0.22 + (sfNoise(p.xz * 2.0) - 0.5) * 0.18;
sfH = ripple * 0.006 + grain * 0.003 + clump * 0.003;
sfR = 0.06;
`,
    'floor-metal': `
float brush = sfDetail(vec2(lane.x * 2.5, lane.y * 85.0));
float broad = sfNoise(vec2(lane.x * 0.8, lane.y * 9.0)) - 0.5;
diffuseColor.rgb *= 1.0 + brush * 0.45 + broad * 0.22;
float joint = sfLine(lane.x * 1.25, 0.012);
diffuseColor.rgb *= 1.0 - joint * 0.55;
sfH = brush * 0.0015 - joint * 0.004;
sfR = -0.5 + brush * 0.3 + broad * 0.2;
`,
    'floor-deck': `
float board = floor(lane.x * 4.5), tone = sfHash(vec2(board, 3.0));
float grain = sfDetail(vec2(lane.x * 70.0, lane.y * 5.0 + tone * 30.0));
float joint = sfLine(lane.x * 4.5, 0.035);
diffuseColor.rgb *= 0.84 + tone * 0.3 + grain * 0.4;
diffuseColor.rgb *= 1.0 - joint * 0.6;
sfH = grain * 0.002 - joint * 0.006;
sfR = -0.06;
`,
    'floor-slab': `
float joint = max(sfLine(lane.x * 1.5, 0.014), sfLine(lane.y * 1.5 + 0.5, 0.014));
float speck = sfDetail(p.xz * 33.0);
diffuseColor.rgb *= 0.9 + sfNoise(p.xz * 3.0) * 0.2 + speck * 0.35;
diffuseColor.rgb *= 1.0 - joint * 0.5;
sfH = speck * 0.003 - joint * 0.006;
`,
    // Polished liner under the metal ring, fading into the dark of the cup.
    'floor-cup': `
float depth = clamp((golfCup.y - p.y) / 0.2, 0.0, 1.0);
float wall = 1.0 - smoothstep(0.55, 0.85, abs(n.y));
diffuseColor.rgb = mix(vec3(0.004), mix(vec3(0.42, 0.45, 0.48), vec3(0.004), sqrt(depth)), wall);
diffuseColor.rgb *= 1.0 + sfDetail(vec2(atan(p.z - golfCup.z, p.x - golfCup.x) * 30.0, p.y * 6.0)) * 0.5 * wall;
sfR = -0.45 * wall;
`
};

// Rails: u runs along the rail (from the grain attribute), v across the visible face.
const RAIL_HEAD = `
float top = smoothstep(0.55, 0.85, n.y);
vec2 dir = normalize(vSfGrain + vec2(1e-5, 0.0));
float u = dot(p.xz, dir), v = mix(p.y, dot(p.xz, vec2(-dir.y, dir.x)), top);
`;
const WOOD = `
float plank = floor(u * 1.35 + 0.37), tone = sfHash(vec2(plank, 1.0));
float bend = sfNoise(vec2(u * 2.2 + tone * 9.0, v * 7.0)) * 2.4;
float ring = sin((v * 95.0 + bend * 6.0) + tone * 20.0) * (1.0 - smoothstep(0.6, 1.8, fwidth(v * 95.0)));
float grain = sfDetail(vec2(u * 7.0 + tone * 31.0, v * 70.0));
float joint = sfLine(u * 1.35 + 0.37, 0.011);
diffuseColor.rgb *= 0.82 + tone * 0.32 + ring * 0.1 + grain * 0.5;
diffuseColor.rgb *= 1.0 - joint * 0.65;
float wear = top * smoothstep(0.3, 0.75, sfNoise(vec2(u * 3.0, v * 14.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.55, 1.45, 1.25) + vec3(0.03), top * 0.45 + wear * 0.35);
sfH = grain * 0.003 + ring * 0.0008 - joint * 0.007;
sfR = -0.12 * top;
`;
const RAIL = {
    pirate: WOOD,
    temple: `
float course = u * 2.0 + floor(p.y * 7.0) * 0.5;
float tone = sfHash(vec2(floor(course), floor(p.y * 7.0)));
float joint = max(sfLine(course, 0.025), sfLine(p.y * 7.0 + 0.5, 0.07) * (1.0 - top));
float pit = sfDetail(vec2(u, v) * 30.0), mottle = sfNoise(vec2(u, v) * 9.0) - 0.5;
float carve = sfLine(u * 8.0, 0.09) * (1.0 - top) * step(0.5, tone) * smoothstep(0.02, 0.06, p.y) * (1.0 - smoothstep(0.16, 0.2, p.y));
diffuseColor.rgb *= 0.84 + tone * 0.28 + pit * 0.45 + mottle * 0.3;
diffuseColor.rgb *= 1.0 - max(joint * 0.6, carve * 0.4);
// Weathered grey stone under the moss.
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.98, 1.0, 1.03), 0.38);
float moss = smoothstep(0.6, 0.84, sfNoise(p.xz * 3.1 + 2.0) + pit * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.19, 0.04), moss * (0.3 + top * 0.45));
diffuseColor.rgb *= 1.0 + top * 0.25;
sfH = pit * 0.006 + mottle * 0.004 - joint * 0.008 - carve * 0.005;
sfR = 0.05;
`,
    volcano: `
vec2 q = vec2(u * 5.0, v * 9.0);
float joint = sfCrack(q, 0.05);
float pit = sfDetail(vec2(u, v) * 34.0);
diffuseColor.rgb *= 0.86 + sfNoise(q * 0.9) * 0.34 + pit * 0.5 + top * 0.22;
diffuseColor.rgb *= 1.0 - joint * 0.6;
sfGlint += vec3(0.9, 0.2, 0.02) * joint * smoothstep(0.62, 0.85, sfNoise(vec2(u, v) * 2.3)) * (1.0 - top) * 0.55;
sfH = pit * 0.005 - joint * 0.008;
`,
    frost: `
float streak = sfNoise(vec2(u * 3.0, v * 16.0)) - 0.5;
diffuseColor.rgb *= 0.92 + streak * 0.3 + sfDetail(vec2(u, v) * 26.0) * 0.2;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.84, 1.0), sfCrack(vec2(u * 3.0, v * 7.0), 0.03) * (1.0 - top) * 0.6);
float snow = smoothstep(0.35, 0.65, top + (sfNoise(p.xz * 11.0) - 0.5) * 0.9 * step(0.17, p.y) - (1.0 - step(0.2, p.y)) * (1.0 - top));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.97), snow);
sfH = snow * (sfDetail(p.xz * 22.0) * 0.008 + 0.002);
sfR = mix(-0.35, 0.1, snow);
sfGlint += vec3(1.0) * snow * step(0.985, sfHash(floor(p.xz * 45.0) + floor(dot(normalize(vViewPosition), vec3(9.0, 13.0, 0.0))))) * (1.0 - smoothstep(0.5, 1.4, fwidth(p.x * 45.0))) * 0.5;
`,
    moon: `
float panel = sfLine(u * 0.85, 0.008);
float inset = sfLine(v * 9.0 + 0.5, 0.04) * (1.0 - top);
float fleck = sfDetail(vec2(u, v) * 45.0);
diffuseColor.rgb *= 0.92 + sfHash(vec2(floor(u * 0.85), 5.0)) * 0.16 + fleck * 0.16 + top * 0.12;
diffuseColor.rgb *= 1.0 - max(panel * 0.6, inset * 0.3);
sfH = -panel * 0.006 - inset * 0.003;
sfR = -0.2;
`
};
RAIL.mars = RAIL.moon + `
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.17, 0.07), smoothstep(0.5, 0.85, sfNoise(p.xz * 4.0) + (1.0 - smoothstep(0.0, 0.14, p.y)) * 0.35) * 0.35);
`;

// Island ground: upward faces between the water and the top of the lawn; props stay clean.
const GROUND = {
    pirate: `
float wave = sin(dot(p.xz, vec2(0.62, 0.78)) * 11.0 + sfNoise(p.xz * 0.9) * 9.0);
float ripple = wave * (1.0 - smoothstep(0.5, 1.6, fwidth(dot(p.xz, vec2(7.0, 8.6)))));
float grain = sfDetail(p.xz * 48.0), clump = sfDetail(mat2(0.8, -0.6, 0.6, 0.8) * p.xz * 11.0), drift = sfNoise(p.xz * 0.75) - 0.5;
float shell = smoothstep(0.4, 0.5, sfDetail(mat2(0.8, 0.6, -0.6, 0.8) * p.xz * 8.5 + 31.0));
diffuseColor.rgb *= 1.0 + drift * 0.2 + ripple * 0.065 + grain * 0.34 + clump * 0.18;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + 0.06, shell);
sfH = ripple * 0.012 + grain * 0.004 + clump * 0.008 + shell * 0.01;
sfR = 0.05;
`,
    temple: `
float big = sfNoise(p.xz * 0.9), mid = sfNoise(p.xz * 3.3 + 8.0);
float moss = smoothstep(0.36, 0.74, big * 0.6 + mid * 0.4);
float soil = smoothstep(0.55, 0.85, sfNoise(p.xz * 1.6 + 21.0));
float leaf = sfDetail(p.xz * 14.0), fine = sfDetail(p.xz * 42.0);
// Deep moss and warm soil, a little darker than the felt, so the lane stands out against the forest floor.
float ground_l = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = max(mix(vec3(ground_l), diffuseColor.rgb, 1.12), 0.0);
diffuseColor.rgb *= mix(vec3(0.84, 0.92, 0.82), vec3(0.96, 1.24, 0.7), moss) * 0.98;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(ground_l) * vec3(1.42, 0.98, 0.6), soil * 0.38);
diffuseColor.rgb *= 1.0 + leaf * 0.32 + fine * 0.22;
sfH = leaf * 0.012 + fine * 0.004 + moss * 0.007;
`,
    moon: `
float dune = sfNoise(p.xz * 0.6) - 0.5, grit = sfDetail(p.xz * 26.0), fine = sfDetail(p.xz * 60.0);
float pits = sfCells(p.xz * 2.3);
vec2 cell = floor(p.xz * 1.9);
float d = length(fract(p.xz * 1.9) - 0.5 - (vec2(sfHash(cell), sfHash(cell + 9.0)) - 0.5) * 0.3) / (0.1 + sfHash(cell + 2.0) * 0.14);
float crater = (smoothstep(0.7, 1.0, d) - smoothstep(1.0, 1.45, d)) - (1.0 - smoothstep(0.3, 1.0, d)) * 0.75;
crater *= step(0.86, sfHash(cell + 4.0)) * (1.0 - smoothstep(0.08, 0.25, fwidth(p.x * 1.9)));
diffuseColor.rgb *= 1.0 + dune * 0.3 + grit * 0.4 + fine * 0.25 + crater * 0.2 - (1.0 - smoothstep(0.0, 0.25, pits)) * 0.05;
sfH = grit * 0.009 + fine * 0.003 + crater * 0.022;
sfR = 0.08;
`,
    volcano: `
float ash = sfNoise(p.xz * 1.1) - 0.5, grit = sfDetail(p.xz * 22.0), fine = sfDetail(p.xz * 55.0);
float crack = sfCrack(p.xz * 1.35 + sfNoise(p.xz * 2.0) * 0.5, 0.035);
diffuseColor.rgb *= 1.0 + ash * 0.42 + grit * 0.5 + fine * 0.25;
diffuseColor.rgb *= 1.0 - crack * 0.45;
float heat = smoothstep(0.55, 0.8, sfNoise(p.xz * 0.55 + 13.0));
float ember = smoothstep(0.3, 0.45, sfDetail(p.xz * 8.0 + 3.0)) * heat;
sfGlint += vec3(1.0, 0.24, 0.02) * (crack * heat * 0.5 + ember * (0.8 + 0.4 * sin(golfTime * 2.0 + sfHash(floor(p.xz * 8.0)) * 20.0)));
sfH = grit * 0.01 + fine * 0.003 - crack * 0.012;
`,
    frost: `
float drift = sfNoise(p.xz * 0.8), mid = sfNoise(p.xz * 2.7 + 5.0), grain = sfDetail(p.xz * 30.0);
diffuseColor.rgb *= mix(vec3(0.8, 0.86, 0.98), vec3(1.05, 1.04, 1.02), drift);
diffuseColor.rgb *= 0.95 + mid * 0.1 + grain * 0.14;
sfH = drift * 0.05 + mid * 0.018 + grain * 0.006;
sfR = -0.1;
float sparkle = step(0.972, sfHash(floor(p.xz * 30.0) + floor(dot(normalize(vViewPosition), vec3(17.0, 23.0, 0.0)))));
sparkle *= (1.0 - smoothstep(0.1, 0.42, length(fract(p.xz * 30.0) - 0.5))) * (1.0 - smoothstep(0.7, 1.6, fwidth(p.x * 30.0)));
sfGlint += vec3(1.1, 1.25, 1.5) * sparkle;
`,
    mars: `
float dune = sin(dot(p.xz, vec2(0.9, 0.44)) * 7.0 + sfNoise(p.xz * 0.7) * 9.0) * (1.0 - smoothstep(0.6, 1.8, fwidth(dot(p.xz, vec2(6.3, 3.1)))));
float drift = sfNoise(p.xz * 0.65) - 0.5, grit = sfDetail(p.xz * 34.0);
vec2 q = p.xz * 4.6, cell = floor(q);
float d = length(fract(q) - 0.5 - (vec2(sfHash(cell), sfHash(cell + 3.0)) - 0.5) * 0.4) / (0.1 + sfHash(cell + 1.0) * 0.16);
float stone = step(0.7, sfHash(cell + 7.0)) * (1.0 - smoothstep(0.75, 1.0, d)) * (1.0 - smoothstep(0.15, 0.45, fwidth(q.x)));
diffuseColor.rgb *= 1.0 + drift * 0.3 + dune * 0.07 + grit * 0.4;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.5 + sfHash(cell + 11.0) * 0.55), stone);
sfH = dune * 0.012 + grit * 0.006 + stone * 0.03;
sfR = 0.06;
`
};

const groundBody = world => `
float ground = smoothstep(0.62, 0.86, n.y) * smoothstep(-1.05, -0.8, p.y) * (1.0 - smoothstep(0.14, 0.24, p.y));
vec3 base = diffuseColor.rgb;
${GROUND[world]}
diffuseColor.rgb = mix(base, diffuseColor.rgb, ground);
sfH *= ground; sfR *= ground; sfGlint *= ground;
`;

function bodyOf(part, world) {
    if (part === 'floor-felt') return LANE[world];
    if (part === 'rail-trim') return RAIL_HEAD + RAIL[world];
    if (part === 'scenery-matte') return groundBody(world);
    return PARTS[part];
}

// Soft contact shading along the rails (from the baked rail field) and around the cup.
const CONTACT = `
vec2 field = texture2D(golfRails, (p.xz - golfRailBox.xy) * golfRailBox.zw).rg;
float below = field.g - p.y;
float frame = 1.0 - smoothstep(0.0, 0.3, field.r);
frame *= frame * smoothstep(0.02, 0.08, below) * (1.0 - smoothstep(0.4, 0.6, below));
float hole = (1.0 - smoothstep(0.34, 0.6, length(p.xz - golfCup.xz))) * (1.0 - smoothstep(0.03, 0.1, abs(p.y - golfCup.y)));
float shade = max(frame, hole * 0.55) * golfContact * smoothstep(0.5, 0.8, n.y);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.38, 0.5), shade);
sfGlint *= 1.0 - shade;
`;

function injectSurface(shader, body, rail, contact) {
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
varying vec3 vSfPos;
varying vec3 vSfNormal;
${rail ? 'attribute vec2 golfGrain;\nvarying vec2 vSfGrain;' : 'attribute vec2 golfLane;\nvarying vec2 vSfLane;'}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vSfPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vSfNormal = mat3(modelMatrix) * objectNormal;
${rail ? 'vSfGrain = golfGrain;' : 'vSfLane = golfLane;'}`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform vec3 golfTee;
uniform vec3 golfCup;
uniform float golfTime;
${contact ? 'uniform sampler2D golfRails;\nuniform vec4 golfRailBox;\nuniform float golfContact;' : ''}
varying vec3 vSfPos;
varying vec3 vSfNormal;
${rail ? 'varying vec2 vSfGrain;' : 'varying vec2 vSfLane;'}
float sfH = 0.0, sfR = 0.0;
vec3 sfGlint = vec3(0.0);
${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
    vec3 p = vSfPos, n = normalize(vSfNormal);
    ${rail ? '' : 'vec2 lane = vSfLane;'}
    ${body}
    ${contact ? CONTACT : ''}
}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sfR, 0.12, 1.0);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = sfBump(-vViewPosition, normal, sfH, faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sfGlint;');
}

// Arc length along the course path and the signed distance beside it, per vertex: mowing stripes and
// brush marks follow the lane through its bends.
function addLaneCoordinates(mesh, path) {
    const position = mesh.geometry.getAttribute('position');
    const lane = new Float32Array(position.count * 2), point = new THREE.Vector3();
    const points = path?.length > 1 ? path : [[0, 0, 0], [1, 0, 0]];
    for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        let best = Infinity, walked = 0;
        for (let s = 1; s < points.length; s++) {
            const a = points[s - 1], b = points[s], dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
            if (length < 1e-6) continue;
            const raw = ((point.x - a[0]) * dx + (point.z - a[2]) * dz) / (length * length);
            // The first and last segments run on, so the end pads keep their stripes.
            const t = Math.max(s === 1 ? -Infinity : 0, Math.min(s === points.length - 1 ? Infinity : 1, raw));
            const ox = point.x - a[0] - dx * t, oz = point.z - a[2] - dz * t, distance = ox * ox + oz * oz + (point.y - a[1] - (b[1] - a[1]) * t) ** 2;
            if (distance < best) { best = distance; lane[i * 2] = walked + t * length; lane[i * 2 + 1] = (dx * oz - dz * ox) / length; }
            walked += length;
        }
    }
    mesh.geometry.setAttribute('golfLane', new THREE.BufferAttribute(lane, 2));
}

// The longest horizontal edge of a rail triangle points along the rail.
function addRailGrain(mesh) {
    if (mesh.geometry.index) {
        const indexed = mesh.geometry;
        mesh.geometry = indexed.toNonIndexed();
        indexed.dispose();
    }
    const position = mesh.geometry.getAttribute('position');
    const grain = new Float32Array(position.count * 2);
    const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 2 < position.count; i += 3) {
        for (let c = 0; c < 3; c++) corner[c].fromBufferAttribute(position, i + c).applyMatrix4(mesh.matrixWorld);
        let x = 1, z = 0, longest = 0;
        for (let c = 0; c < 3; c++) {
            const a = corner[c], b = corner[(c + 1) % 3], length = Math.hypot(b.x - a.x, b.z - a.z);
            if (length > longest) { longest = length; x = (b.x - a.x) / length; z = (b.z - a.z) / length; }
        }
        // One sign per direction, so neighbouring triangles share the same coordinate.
        if (x < -1e-4 || (Math.abs(x) <= 1e-4 && z < 0)) { x = -x; z = -z; }
        for (let c = 0; c < 3; c++) { grain[(i + c) * 2] = x; grain[(i + c) * 2 + 1] = z; }
    }
    mesh.geometry.setAttribute('golfGrain', new THREE.BufferAttribute(grain, 2));
}

const DRESSED = new Set(['floor-felt', 'floor-sand', 'floor-metal', 'floor-deck', 'floor-slab', 'floor-cup', 'rail-trim', 'scenery-matte']);
const PLAIN = new Set(['matte', 'satin', 'metal']);

export function createSurfaces(state) {
    // Without rails the field reads as "nothing near".
    const open = new THREE.DataTexture(new Uint16Array([THREE.DataUtils.toHalfFloat(1), 0]), 1, 1, THREE.RGFormat, THREE.HalfFloatType);
    open.needsUpdate = true;
    const uniforms = { golfTee: { value: new THREE.Vector3() }, golfCup: { value: new THREE.Vector3() }, golfTime: state.golfTime,
        golfRails: { value: open }, golfRailBox: { value: new THREE.Vector4() }, golfContact: { value: .4 } };
    let field = null;
    const hooked = new Set();
    let detail = true;
    // The low tier compiles the untouched material; a tier change recompiles.
    function hook(material, key, compile, extra = uniforms) {
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, extra);
            compile(shader, detail);
        };
        material.customProgramCacheKey = () => `auragolf-${key}-${detail ? 'd' : 'f'}`;
        material.addEventListener('dispose', () => hooked.delete(material));
        hooked.add(material);
    }
    return {
        hook,
        setTier(tier) {
            const next = tier !== 'low';
            // The high tier also has the occlusion pass, so the painted shade is lighter there.
            uniforms.golfContact.value = tier === 'high' ? .55 : .8;
            if (next === detail) return;
            detail = next;
            for (const material of hooked) material.needsUpdate = true;
        },
        // Call after the course materials are patched and before the first frame of the course.
        dress(root, world, course) {
            if (course.tee) uniforms.golfTee.value.fromArray(course.tee);
            if (course.cup) uniforms.golfCup.value.fromArray(course.cup);
            const variants = new Map();
            root.updateMatrixWorld(true);
            const rails = [];
            root.traverse(node => {
                if (node.isMesh && !node.userData?.aurago_hidden && (node.name.startsWith('rail-') || node.parent?.name.startsWith('rail-'))) rails.push(node);
            });
            field?.texture.dispose();
            field = bakeRailField(rails);
            uniforms.golfRails.value = field?.texture || open;
            uniforms.golfRailBox.value.fromArray(field?.box || [0, 0, 0, 0]);
            root.traverse(node => {
                if (!node.isMesh || node.userData?.aurago_hidden) return;
                const part = DRESSED.has(node.name) ? node.name : node.parent?.name;
                if (!DRESSED.has(part) || !PLAIN.has(node.material?.userData?.aurago_kind)) return;
                const rail = part === 'rail-trim';
                if (rail) addRailGrain(node); else addLaneCoordinates(node, course.path);
                const id = `${part}:${node.material.uuid}`;
                if (!variants.has(id)) {
                    const material = node.material.clone(), body = bodyOf(part, world);
                    hook(material, `surface-${part}-${world}`, (shader, on) => { if (on && body) injectSurface(shader, body, rail, !rail && part !== 'floor-cup'); });
                    variants.set(id, material);
                }
                node.material = variants.get(id);
            });
        },
        dispose() { field?.texture.dispose(); field = null; open.dispose(); }
    };
}

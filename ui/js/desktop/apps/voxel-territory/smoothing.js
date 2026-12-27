// One display-space pass shared by WebGPU and WebGL 2.
export const smoothing = `
    let stepUV: vec2f = vec2f(1.0) / size;
    let dx: vec2f = vec2f(stepUV.x, 0.0);
    let dy: vec2f = vec2f(0.0, stepUV.y);
    let c: vec3f = readAt(uv);
    let l: vec3f = readAt(uv - 1.2 * dx);
    let r: vec3f = readAt(uv + 1.2 * dx);
    let t: vec3f = readAt(uv - 1.2 * dy);
    let b: vec3f = readAt(uv + 1.2 * dy);
    let lo: vec3f = min(c, min(min(l, r), min(t, b)));
    let hi: vec3f = max(c, max(max(l, r), max(t, b)));
    let contrast: f32 = length(hi - lo);
    var result: vec3f = c;
    if (contrast > 0.048) {
        // Project both footprints onto the same colour axis, even at equal brightness.
        let gx: vec3f = r - l;
        let gy: vec3f = b - t;
        let signal: vec3f = mix(gx, gy, step(dot(gx, gx), dot(gy, gy)));
        let axis: vec3f = signal / max(0.0001, length(signal));
        let tl: vec3f = readAt(uv - 2.5 * (dx + dy));
        let tr: vec3f = readAt(uv + 2.5 * (dx - dy));
        let bl: vec3f = readAt(uv - 2.5 * (dx - dy));
        let br: vec3f = readAt(uv + 2.5 * (dx + dy));
        let outer: vec2f = vec2f(dot(axis, (tr - tl) + (br - bl)), dot(axis, (bl - tl) + (br - tr)));
        let g: vec2f = vec2f(dot(axis, gx), dot(axis, gy)) + 0.5 * outer;
        let mag: f32 = length(g);
        let tangent: vec2f = vec2f(-g.y, g.x) * stepUV / max(mag, 0.0001);

        // Only follow a longer contour when both scales agree. Keep thin strokes local.
        let continuity: f32 = smoothstep(0.48, 1.65, dot(g, outer) / max(mag * contrast, 0.001));
        let span: vec2f = tangent * mix(0.56, clamp(size.y / 900.0, 0.83, 1.14), continuity);
        let fine: vec3f = readAt(uv - 0.7 * tangent) + readAt(uv + 0.7 * tangent);
        let mid: vec3f = readAt(uv - 1.55 * span) + readAt(uv + 1.55 * span);
        let wide: vec3f = readAt(uv - 3.04 * span) + readAt(uv + 3.04 * span);
        let candidate: vec3f = fine * 0.23 + mid * 0.16 + wide * 0.11;
        let strength: f32 = smoothstep(0.048, 0.205, contrast) * smoothstep(0.45, 1.70, mag / contrast)
            * mix(0.23, 1.0, continuity);
        result = mix(c, clamp(candidate, lo, hi), strength);
    }
`;

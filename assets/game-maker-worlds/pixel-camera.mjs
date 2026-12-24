// Orthographic, four-sample software rasterizer for offline sprite production.
// The depth buffer covers the entire model, including independently rigged parts.
import { Vector3 } from 'three';

export function pose(meshes) {
    const point = new Vector3();
    return meshes.map(mesh => {
        const { position } = mesh.geometry.attributes;
        const vertices = new Float32Array(3 * position.count);
        for (let i = 0; i < position.count; i++) {
            mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).toArray(vertices, 3 * i);
        }
        return vertices;
    });
}

const clamp = (x, max) => Math.max(0, Math.min(max, x));
const shadeSteps = 6;
export function materials(meshes) {
    // All GLBs use solid, linear vertex colours. Keep a compact ramp per
    // authored colour, with violet shadows, a warm key and a cold rim.
    const palette = [[0, 0, 0], [17, 18, 38]];
    const ramps = new Map(), bases = [];
    function ramp(rgb) {
        const key = rgb.join(',');
        if (ramps.has(key)) return ramps.get(key);
        let nearest, distance = Infinity;
        for (const [other, index] of bases) {
            const d = (rgb[0]-other[0])**2 + (rgb[1]-other[1])**2 + (rgb[2]-other[2])**2;
            if (d < distance) { nearest = index; distance = d; }
        }
        if (distance < 450 || palette.length + shadeSteps > 256) {
            ramps.set(key, nearest);
            return nearest;
        }
        const base = palette.length;
        bases.push([rgb, base]);
        ramps.set(key, base);
        const light = rgb[0] * .28 + rgb[1] * .58 + rgb[2] * .14;
        for (let j = 0; j < shadeSteps; ++j) {
            const gain = [.43, .64, .83, 1, 1.18, 1.35][j];
            const tint = [[6, 5, 23], [3, 5, 16], [0, 3, 9], [3, 3, 5], [12, 9, 4], [28, 33, 39]][j];
            palette.push(rgb.map((v, k) => Math.round(clamp((light + (v - light) * 1.22) * gain + tint[k], 255))));
        }
        return base;
    }
    const parts = meshes.map(mesh => {
        const { color } = mesh.geometry.attributes;
        const indices = mesh.geometry.index.array;
        const colors = new Uint8Array(indices.length / 3);
        for (let k = 0; k < indices.length; k += 3) {
            const i = indices[k];
            colors[k / 3] = ramp([color.getX(i), color.getY(i), color.getZ(i)]
                .map(v => Math.round(255 * v ** (1 / 2.2))));
        }
        return { indices, colors, screen: new Float32Array(color.count * 3) };
    });
    return { parts, palette };
}

export function projection(yaw, pitch, scale, vertical) {
    const s = Math.sin(yaw), c = Math.cos(yaw), p = Math.sin(pitch), q = Math.cos(pitch);
    // +Z is forward. Screen angles increase clockwise in all three views.
    return [s * scale, c * scale, -c * p * scale, -vertical, s * p * scale,
        -c * q * scale, p * scale, s * q * scale];
}

export function measure(points, m, bounds) {
    let [x0, y0, x1, y1] = bounds;
    for (const vertices of points) {
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
            const u = x * m[0] + z * m[1], v = x * m[2] + y * m[3] + z * m[4];
            x0 = Math.min(x0, u); x1 = Math.max(x1, u);
            y0 = Math.min(y0, v); y1 = Math.max(y1, v);
        }
    }
    return [x0, y0, x1, y1];
}

export function rasterizer(width, height, ox, oy, parts, brush) {
    const w = width * 2, h = height * 2;
    const depth = new Float32Array(w * h), color = new Uint8Array(w * h);
    function surface({ indices, colors, screen: v }, vertices, m) {
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
            v[i] = 2 * (ox + x * m[0] + z * m[1]) - .5;
            v[i + 1] = 2 * (oy + x * m[2] + y * m[3] + z * m[4]) - .5;
            v[i + 2] = 2 * (x * m[5] + y * m[6] + z * m[7]);
        }
        for (let i = 0; i < indices.length; i += 3) {
            const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
            const x0 = v[a], y0 = v[a + 1], z0 = v[a + 2];
            const x1 = v[b], y1 = v[b + 1], x2 = v[c], y2 = v[c + 1];
            const xmin = Math.max(0, Math.ceil(Math.min(x0, x1, x2)));
            const xmax = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
            if (xmin > xmax) continue;
            const ymin = Math.max(0, Math.ceil(Math.min(y0, y1, y2)));
            const ymax = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
            if (ymin > ymax) continue;
            const u = x1 - x0, t = y1 - y0, f = x2 - x0, g = y2 - y0;
            const area = u * g - f * t;
            if (Math.abs(area) < 1e-6) continue;
            const dz1 = v[b + 2] - z0, dz2 = v[c + 2] - z0;
            const dx = (dz1 * g - dz2 * t) / area, dy = (dz2 * u - dz1 * f) / area;
            const brightness = (.46 * dx + .75 * dy + .46) / Math.sqrt(1 + dx * dx + dy * dy);
            const shade = colors[i / 3] + clamp(Math.round(1.7 + 3.2 * brightness), shadeSteps - 1);
            for (let y = ymin; y <= ymax; y++) {
                for (let x = xmin; x <= xmax; x++) {
                    const p = ((x - x0) * g - (y - y0) * f) / area;
                    if (p < 0 || p > 1) continue;
                    const q = ((y - y0) * u - (x - x0) * t) / area;
                    if (q < 0 || p + q > 1) continue;
                    const k = y * w + x, z = z0 + p * dz1 + q * dz2;
                    if (z > depth[k]) { depth[k] = z; color[k] = shade; }
                }
            }
        }
    }
    return (pose, m, visible, outline) => {
        depth.fill(-Infinity);
        color.fill(0);
        for (const i of visible) surface(parts[i], pose[i], m);
        const pixels = Buffer.alloc(width * height);
        // Keep full pixels on the silhouette. Majority sampling avoids sparkles
        // on small faces and ropes without blurred or translucent outlines.
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            const k = 2 * (y * w + x), j = y * width + x;
            const a = color[k], b = color[k + 1], c = color[k + w], d = color[k + w + 1];
            if (!(a || b || c || d)) continue;
            const value = a && (a === b || a === c || a === d) ? a :
                b && (b === c || b === d) ? b : c && c === d ? c : a || d || b || c;
            if (brush) {
                // Invert the isometric projection at the closest covered sample.
                const scale = 32 * Math.SQRT2;
                const u = (x + .5 - ox) / scale, v = (y + .5 - oy) / scale;
                const z = Math.max(depth[k], depth[k+1], depth[k+w], depth[k+w+1]) / (2 * scale);
                const t = (v + Math.SQRT2 * z) / (.5 + Math.sqrt(1.5));
                const elevation = Math.SQRT2 * (.5 * t - v);
                pixels[j] = brush(value, (u*m[0]-t*m[1])/scale, elevation, (u*m[1]+t*m[0])/scale);
            } else pixels[j] = value;
            if (outline) {
                if (x && !pixels[j - 1]) pixels[j - 1] = 1;
                if (y && !pixels[j - width]) pixels[j - width] = 1;
                if (x + 1 < width) pixels[j + 1] = 1;
                if (y + 1 < height) pixels[j + width] = 1;
            }
        }
        return pixels;
    };
}

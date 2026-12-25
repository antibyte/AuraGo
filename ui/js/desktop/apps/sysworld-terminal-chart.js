// The sea chart of the information terminals, painted from the island's own height field (island/height.bin and
// terrain.json): depth bands and soundings lines in the water, tinted and shaded relief ashore, a bronze coastline.
// Pure: paint() returns RGBA bytes; the caller puts them on a canvas.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    // water by depth in metres: [depth, r, g, b]
    const SEA = [[-40, 5, 26, 33], [-12, 8, 37, 45], [-6, 12, 52, 60], [-2.5, 19, 72, 78], [0, 36, 102, 101]];
    // land by height in metres
    const LAND = [[0, 112, 126, 104], [1.5, 82, 116, 94], [10, 90, 124, 98], [26, 122, 140, 110], [55, 163, 160, 134], [110, 204, 196, 172], [150, 232, 226, 208]];
    const SOUNDINGS = [-2.5, -6, -12], CONTOUR = 7;

    function tint(table, value, out) {
        let i = 1;
        while (i < table.length - 1 && value > table[i][0]) i++;
        const a = table[i - 1], b = table[i], t = Math.min(1, Math.max(0, (value - a[0]) / (b[0] - a[0])));
        out[0] = a[1] + (b[1] - a[1]) * t; out[1] = a[2] + (b[2] - a[2]) * t; out[2] = a[3] + (b[3] - a[3]) * t;
    }

    // Height in metres at a world point (bilinear, clamped to the field).
    function sampler(heights, meta) {
        const n = meta.heightGrid, scale = (meta.high - meta.low) / 65535, cell = meta.size / n;
        const ox = meta.centre[0] - meta.size / 2, oz = meta.centre[1] - meta.size / 2;
        return (x, z) => {
            const px = Math.min(n - 1.001, Math.max(0, (x - ox) / cell - .5)), pz = Math.min(n - 1.001, Math.max(0, (z - oz) / cell - .5));
            const i = px | 0, j = pz | 0, u = px - i, v = pz - j, k = j * n + i;
            const h = (heights[k] * (1 - u) + heights[k + 1] * u) * (1 - v) + (heights[k + n] * (1 - u) + heights[k + n + 1] * u) * v;
            return meta.low + h * scale;
        };
    }

    // view: the world rectangle {x, z, w, h} (left, top, size) the picture of width x height pixels shows.
    function paint(heights, meta, view, width, height) {
        const at = sampler(heights, meta), field = new Float32Array((width + 1) * (height + 1)), row = width + 1;
        const sx = view.w / width, sz = view.h / height;
        for (let j = 0; j <= height; j++) for (let i = 0; i <= width; i++) field[j * row + i] = at(view.x + i * sx, view.z + j * sz);
        const pixels = new Uint8ClampedArray(width * height * 4), c = [0, 0, 0];
        for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
            const k = j * row + i, h = field[k], right = field[k + 1], down = field[k + row];
            const land = h > 0;
            tint(land ? LAND : SEA, h, c);
            let r = c[0], g = c[1], b = c[2];
            if (land) {
                // light from the north-west: slopes towards it brighten, the others fall into shade
                const slope = ((h - right) / sx + (h - down) / sz) * .5;
                const light = Math.min(1.22, Math.max(.68, 1 - slope * .3));
                r *= light; g *= light; b *= light;
                if (h > CONTOUR / 2 && (Math.floor(h / CONTOUR) !== Math.floor(right / CONTOUR) || Math.floor(h / CONTOUR) !== Math.floor(down / CONTOUR))) {
                    r += (236 - r) * .2; g += (222 - g) * .2; b += (190 - b) * .2;
                }
            } else {
                for (const d of SOUNDINGS) {
                    if ((h > d) !== (right > d) || (h > d) !== (down > d)) { r += 16; g += 30; b += 30; break; }
                }
                // a soft surf line off the shore
                if (h > -.7) { r += 14; g += 24; b += 20; }
            }
            if (land !== right > 0 || land !== down > 0) { r = 214; g = 174; b = 112; }
            const p = (j * width + i) * 4;
            pixels[p] = r; pixels[p + 1] = g; pixels[p + 2] = b; pixels[p + 3] = 255;
        }
        return pixels;
    }

    // The two views of the map page in world metres: the whole bay with the four islands, and the city.
    const VIEWS = Object.freeze({
        sea: Object.freeze({ x: -238, z: -122, w: 510, h: 384 }),
        city: Object.freeze({ x: -116, z: -104, w: 232, h: 204 }),
    });

    NS.terminalChart = { paint, sampler, VIEWS };
})();

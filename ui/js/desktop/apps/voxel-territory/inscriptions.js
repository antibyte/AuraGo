import * as T from 'three';
import { stainedGlass } from './stained-glass.js';
import { paintings } from './paintings.js';
import { random } from './maps.js';
import { posterBay, overlaps, subtract, RUBBLE, TREE, DECOR } from './erosion.js';

// Painted place names belong to the setting and stay in the local language.
const districts = [
    ['HAFENAMT', 'QUAI N° 4', 'DOUANE'],
    ['SALINES', 'CAFÉ DU SUD', 'DÉPÔT'],
    ['OBSERVATOIRE', 'TÉLÉGRAPHE', 'HÔTEL'],
    ['WASSERMÜHLE', 'GASTHOF', 'POSTAMT'],
    ['WERK 7', 'GIESSEREI', 'LAGER II'],
    ['BERGBAHN', 'ZOLLAMT', 'BAHNHOF'],
    ['BERGWACHT', 'WERKSTATT', 'TANKLAGER'],
];
function enamel(index) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 3 * 112;
    const g = c.getContext('2d'),
        rnd = random(4300 + index);
    const colors = ['#153842', '#742d20', '#163d32'];
    for (let i = 0; i < 3; i++) {
        g.save();
        g.translate(0, i * 112);
        g.fillStyle = colors[i];
        g.beginPath();
        g.roundRect(2, 2, 508, 108, 13);
        g.fill();
        g.clip();
        g.strokeStyle = '#e2bb79';
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(9, 9, 494, 94, 8);
        g.stroke();
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = i === 1 ? 'bold 57px Georgia, serif' : 'bold 62px Arial, sans-serif';
        g.fillStyle = '#ffedbd';
        g.fillText(districts[index][i], 256, 60, 428);
        const glaze = g.createLinearGradient(0, 0, 0, 112);
        for (const [p, col] of [
            [0, '#0009'],
            [0.11, '#ffffff3c'],
            [0.39, '#ffffff08'],
            [0.84, '#1c130915'],
            [1, '#0c0907aa'],
        ])
            glaze.addColorStop(p, col);
        g.fillStyle = glaze;
        g.fillRect(0, 0, 512, 112);
        for (const x of [22, 490])
            for (const y of [23, 89]) {
                g.fillStyle = '#392416';
                g.beginPath();
                g.arc(x, y, 6, 0, Math.PI * 2);
                g.fill();
                g.fillStyle = '#b69262';
                g.fillRect(x - 3, y - 4, 6, 5);
                g.fillStyle = '#37160e70';
                g.fillRect(x - 2, y + 5, 4, 13);
            }
        // Rust freckles gather around the rolled rim, with occasional scratches.
        for (let k = 0; k < 700; k++) {
            const x = rnd() * 512,
                y = k % 2 ? rnd() * 112 : k % 4 ? 112 - rnd() * 12 : rnd() * 12;
            g.fillStyle = k % 3 ? '#622a14a3' : '#eec98470';
            g.fillRect(x, y, 1 + rnd() * 3, k % 51 ? 0.6 + rnd() * 3 : 10 + rnd() * 13);
        }
        g.restore();
    }
    return new T.CanvasTexture(c);
}

// Keep the original rectangle for UVs. A missing piece cuts through the paper
// or plate with the underlying wall, leaving its surviving print undistorted.
function sheets(scene, texture, cols, rows, metal, coat, luminous = false) {
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    const material = new T.MeshStandardMaterial({
        map: texture,
        alphaTest: 0.5,
        roughness: metal ? 0.49 : 0.97,
        metalness: metal ? 0.16 : 0,
    });
    if (luminous) {
        material.emissiveMap = texture;
        material.emissive.setRGB(1.48, 1.48, 1.48);
    }
    coat(material);
    const mesh = new T.Mesh(new T.BufferGeometry(), material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    const faces = [];
    function add(id, axis, side, x, y, z, width, height) {
        const dx = axis ? 0.003 : width / 2,
            dz = axis ? width / 2 : 0.003;
        const box = [x - dx, y - height / 2, z - dz, x + dx, y + height / 2, z + dz];
        faces.push({ id, axis, side, box, pieces: [box] });
    }
    function refresh() {
        const xyz = [],
            uv = [],
            indices = [];
        for (const { id, axis, side, box, pieces } of faces) {
            const u = axis ? 2 : 0,
                reverse = axis ? side > 0 : side < 0;
            for (const b of pieces) {
                const start = xyz.length / 3;
                for (const [right, top] of [
                    [0, 0],
                    [1, 0],
                    [1, 1],
                    [0, 1],
                ]) {
                    const h = b[u + (reverse ? !right : right) * 3],
                        y = b[1 + top * 3];
                    const fx = (h - box[u]) / (box[u + 3] - box[u]),
                        fy = (y - box[1]) / (box[4] - box[1]);
                    const depth = (b[2 - u] + b[5 - u]) * 0.5;
                    xyz.push(axis ? depth : h, y, axis ? h : depth);
                    uv.push(
                        ((id % cols) + 0.005 + 0.99 * (reverse ? 1 - fx : fx)) / cols,
                        1 - (Math.floor(id / cols) + 0.005 + 0.99 * (1 - fy)) / rows,
                    );
                }
                for (const k of [0, 1, 2, 0, 2, 3]) indices.push(start + k);
            }
        }
        mesh.geometry.dispose();
        const geom = (mesh.geometry = new T.BufferGeometry());
        geom.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
        geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        geom.setIndex(indices);
        geom.computeVertexNormals();
    }
    function sync(log, offset) {
        let changed = false;
        for (let j = offset; j < log.length; j++)
            for (const f of faces) {
                const kind = log[j][7];
                if (kind === RUBBLE || kind === TREE || kind === DECOR || !overlaps(f.box, log[j])) continue;
                f.pieces = subtract(f.pieces, log[j]);
                changed = true;
            }
        if (changed) refresh();
    }
    return { add, refresh, sync, map: texture };
}

// Paste inside the glazing. Keep a single batch for all four editions,
// with separate faces so the inside and outside share damage and soot.
export function newspaperSheets(w, scene, image, coat) {
    const news = sheets(scene, new T.Texture(image), 2, 2, false, coat);
    for (const { axis, wall, mid, normal, y, half, paper } of w.facadeGlass.values()) {
        if (!paper) continue;
        const x = axis ? mid : wall.x + normal * 0.255;
        const z = axis ? wall.z + normal * 0.255 : mid;
        for (const face of [-1, 1]) {
            news.add(paper.id, !axis, face, x, y - half * 0.37, z, 1.126, half * 1.26 - 0.02);
            if (paper.full)
                news.add((paper.id + 1) % 4, !axis, face, x, y + half * 0.63, z, 1.126, half * 0.74 - 0.02);
        }
    }
    news.refresh();
    return news;
}

export function inscriptions(w, scene, image, coat, newspapers) {
    const news = newspapers && w.facadeGlass ? newspaperSheets(w, scene, newspapers, coat) : null;
    const posters = sheets(scene, new T.Texture(image), 3, 2, false, coat);
    const signs = sheets(scene, enamel(w.index), 1, 3, true, coat);
    const gallery = sheets(scene, paintings(), 3, 2, false, coat);
    const glass = w.cathedral && sheets(scene, stainedGlass(), 3, 1, false, coat, true);
    if (glass) {
        for (const p of w.cathedral.windows)
            for (const face of [-1, 1])
                glass.add(
                    p.id,
                    p.axis,
                    face,
                    p.x + (p.axis ? face * 0.225 : 0),
                    p.y,
                    p.z + (p.axis ? 0 : face * 0.225),
                    p.w,
                    p.h,
                );
        glass.refresh();
        // The ray-traced level lets sunlight through them.
        scene.userData.leaded = { map: glass.map, windows: w.cathedral.windows };
    }
    for (const room of w.rooms)
        for (const p of room.prints)
            (p.painting ? gallery : posters).add(p.id, p.axis, p.face, p.x, p.y, p.z, p.w, p.h);
    let design = [0, 2, 4, 5, 1, 3, 1][w.index];
    for (const [i, [x, z, width, depth]] of w.site.blocks.entries()) {
        if (i === w.site.cathedral) continue;
        if (w.homes.includes(i)) {
            for (const side of [-1, 1]) {
                posters.add(
                    design++ % 6,
                    0,
                    side,
                    x - (width + 3) * 0.25,
                    1.58,
                    z + side * (depth / 2 + 0.224),
                    1.25,
                    1.4,
                );
                design++;
            }
            continue;
        }
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const length = axis ? depth : width,
                    d = (axis ? width : depth) * 0.5;
                if (posterBay(w, i, axis, side)) {
                    const u = -length / 2 + Math.min(2.22, length / (2 * Math.floor(length / 3.15)) + 0.38);
                    const offset = side * (d + 0.223);
                    posters.add(
                        design++ % 6,
                        axis,
                        side,
                        x + (axis ? offset : u),
                        1.83,
                        z + (axis ? u : offset),
                        1.36,
                        1.52,
                    );
                }
                // Hang matching enamel plates over the two entrances facing the street.
                if (side !== ((axis ? x : z) < 0 ? 1 : -1) || (w.index < 3 && (axis + i) % 3 === 1)) continue;
                const offset = side * (d + 0.42);
                signs.add(i % 3, axis, side, x + (axis ? offset : 0), 2.89, z + (axis ? 0 : offset), 2.16, 0.47);
            }
    }
    posters.refresh();
    signs.refresh();
    gallery.refresh();
    return (log, offset) => {
        posters.sync(log, offset);
        signs.sync(log, offset);
        gallery.sync(log, offset);
        news?.sync(log, offset);
        glass?.sync(log, offset);
    };
}

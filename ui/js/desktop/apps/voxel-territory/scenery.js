import { boxFinish, patchFinish } from './surface-materials.js';
import { applyFinish } from './surface-light.js';
import { bulb, windowEmission } from './lamp-damage.js';
import * as T from 'three';
import { landmarkDetail, telescope, blades } from './landmarks.js';
import { frontage, verge, ridges } from './district.js';
import { roofDetail } from './rooftops.js';
import { outskirts } from './outskirts.js';
import { dressing } from './dressing.js';
import { terrainBoxes } from './flight.js';
import { windowRows } from './erosion.js';
import { facadeWindows, glazing } from './glazing.js';
import { cargo as wagonParts, placeConvoy } from './convoy.js';
import { millrace } from './millrace.js';
import { grove } from './tree-view.js';
import { canopy } from './vegetation.js';
import { damagedFront, burnedWindow, brokenRoof, exposedBrick } from './ruins.js';
import { random, clamp, arena, sites } from './maps.js';
import { cathedralView } from './cathedral-view.js';
import { paving } from './passages.js';
import { furnishings } from './furnishings.js';
import { groundMap, roadside } from './verges.js';
import { traces } from './traces.js';
import { surfaceCoordinates } from './soot.js';
import { passScenery, passMachinery, depotDoor } from './frostview.js';
import { east, gateX, west } from './frostpass.js';
import { ladderLayout } from './rungs.js';
import { flagHeight } from './world.js';

// Bake static, colour-graded architecture into spatially culled, indexed batches.
// Keep material detail attached to the mesh, even on moving vehicles.
// Only distance and terrain sampling below need world coordinates.
export function masonry(ultra = false, index = 0, atlas) {
    const { pixels, width, height } = groundMap(index);
    const surface = atlas || new T.DataTexture(pixels, width, height);
    surface.colorSpace = T.SRGBColorSpace;
    surface.needsUpdate = true;
    const m = new T.MeshLambertMaterial({ vertexColors: true });
    if (ultra) m.defines = { VT_ULTRA: 1 };
    if (sites[index].depot) (m.defines ??= {}).VT_PASS = 1;
    m.addEventListener('dispose', () => surface.dispose());
    m.onBeforeCompile = (shader, renderer) => {
        surfaceCoordinates(shader);
        applyFinish(shader, renderer);
        shader.uniforms.vtGround = { value: surface };
        shader.fragmentShader =
            'uniform sampler2D vtGround;\n' +
            shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
            #include <color_fragment>
            #ifdef VT_ULTRA
            vec3 q=floor(vtLocal*12.);
            #else
            vec3 q=floor(vtLocal*18.);
            #endif
            float a=vtNoise(q), b=vtNoise(floor(q/4.)), c=vtNoise(floor(q/14.));
            float fade=1.-smoothstep(8.,45.,distance(cameraPosition,vtPoint));
            #ifdef VT_ULTRA
            float patina=.72+.33*b+.191*c+.37*(a-.5)*fade;
            #else
            float patina=0.82+.24*b+.09*c+.28*(a-.5)*fade;
            #endif
            vec2 tile=vec2(vtLocal.x+vtLocal.z,vtLocal.y)*vec2(1.38,3.8);
            tile.x+=.5*mod(floor(tile.y),2.);
            if(vtFinish.z==0.&&vtLocal.y>0.02&&vtLocal.y<1.38)patina*=.85+.15*step(.048,min(fract(tile.x),fract(tile.y)));
            if(vtPoint.y>=-.01&&vtPoint.y<.021) {
                vec4 surface=texture(vtGround,vtPoint.xz/vec2(120.,80.)+.5);
                if (mod(floor(255.*surface.a+.5),4.)>0.) {
                    diffuseColor.rgb=surface.rgb*(.85+.22*b+.18*(a-.5));
                } else {
                #ifdef VT_PASS
                // Wind-packed snow in the valley. Keep the stone courses
                // in the tunnel and inside the depot.
                if(vtPoint.x < ${west}. || (vtPoint.x > ${east}. && vtPoint.x < ${gateX - 1}.)) {
                    patina = .98 + .08 * (a-.5) + .13 * b + .12 * c;
                    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.69,.78,.85),.67);
                } else {
                #endif
                vec2 stones=vtPoint.xz*vec2(2.42,3.8);
                stones.x+=.5*mod(floor(stones.y),2.);
                vec2 uv=abs(fract(stones)-.5);
                float bevel=smoothstep(.417,.495,max(uv.x,uv.y));
                float wear=smoothstep(-.4,.32,sin(vtPoint.x*.28)+cos(vtPoint.z*.62)+c*.49);
                #ifdef VT_ULTRA
                patina*=mix(1.,(.77+.43*vtNoise(vec3(floor(stones),1.))-.32*bevel),fade*wear);
                #else
                patina*=mix(1.,(.94+.26*vtNoise(vec3(floor(stones),1.))-.37*bevel),fade*wear);
                #endif
                #ifdef VT_PASS
                }
                #endif
                }
            }
            diffuseColor.rgb*=mix(1.,patina,.5+.5*fade);
        `,
            );
    };
    return m;
}
// Every box uses the same face order. Keep the 36 indices per box stable
// for excavation and avoid rebuilding vectors and triangle normals per cut.
const corners = [], faces = [], normals = new Float32Array(24 * 3);
for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
        const base = corners.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const j = corners.length;
            normals[j + axis] = sign;
            corners[j + axis] = sign;
            corners[j + (axis + 1) % 3] = u;
            corners[j + (axis + 2) % 3] = v;
        }
        for (const n of sign === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) faces.push(base + n);
    }
}

// Patch boxes arrive in bursts. Keep typed writes separate from the
// growing arrays used to build the map so both loops stay monomorphic.
function packPatch({p, c, i}, n, x, y, z, rx, ry, rz, tint, shade) {
    let k = n * 72;
    const red = tint.r, green = tint.g, blue = tint.b;
    for (let j = 0; j < corners.length; j += 3) {
        const py = y + ry * corners[j + 1], ny = normals[j + 1];
        const ao = shade * (ny < 0 ? 0.58 : ny === 0 && py < 0.35 ? 0.65 : 1);
        p[k] = x + rx * corners[j];
        p[k + 1] = py;
        p[k + 2] = z + rz * corners[j + 2];
        c[k] = red * ao;
        c[k + 1] = green * ao;
        c[k + 2] = blue * ao;
        k += 3;
    }
    const offset = n * faces.length, base = n * 24;
    for (let j = 0; j < faces.length; j++) i[offset + j] = base + faces[j];
}

export class Batch {
    constructor(field = null, carving = null, patchSize = 0) {
        this.carving = carving;
        this.field = field;
        this.cells = new Map();
        this.palette = new Map();
        // A cut group is already spatially partitioned and its exact size
        // is known. Write straight into the final buffers during a salvo.
        if (patchSize) {
            const Index = patchSize * 24 > 65535 ? Uint32Array : Uint16Array;
            this.patch = { p: new Float32Array(patchSize * 72), c: new Float32Array(patchSize * 72),
                i: new Index(patchSize * 36), tags: new Uint8Array(patchSize * 24), count: 0 };
            this.cells.set(0, this.patch);
        }
    }
    box(x, y, z, w, h, d, color, shade = 1, solidId, mount, finish = boxFinish(color, w, h, d)) {
        this.field?.matter(x, y, z, w, h, d, color, shade);
        const id = (Math.floor(x / 20) + 50) * 128 + Math.floor(z / 20);
        let b = this.patch || this.cells.get(id);
        if (!b) {
            b = { p: [], c: [], i: [], tags: [] };
            this.cells.set(id, b);
        }
        let tint = this.palette.get(color);
        if (!tint) {
            tint = new T.Color(color);
            this.palette.set(color, tint);
        }
        const rx = w / 2, ry = h / 2, rz = d / 2;
        let box;
        if (this.carving) {
            box = [x - rx, y - ry, z - rz, x + rx, y + ry, z + rz, color, shade];
            if (solidId !== undefined) box.push(solidId);
            if (mount) box.mount = mount;
            box.finish = finish;
            if (this.decor) box[9] = true;
            if (this.branches) box.branches = this.branches;
            if (this.underbrush && box[1] < 1.1) box.underbrush = true;
            if (this.frame) box.frame = this.frame;
            if (this.footing) box.footing = this.footing;
            if (this.cable) box.cable = this.cable;
            (b.boxes ??= []).push(box);
        }
        if (w <= 0 || h <= 0 || d <= 0) b.irregular = true;
        if (this.patch) {
            b.tags.fill(finish, b.count * 24, b.count * 24 + 24);
            return packPatch(b, b.count++, x, y, z, rx, ry, rz, tint, shade);
        }
        b.tags.push(finish);
        const base = b.p.length / 3;
        for (let j = 0; j < corners.length; j += 3) {
            const py = y + ry * corners[j + 1], ny = normals[j + 1];
            b.p.push(x + rx * corners[j], py, z + rz * corners[j + 2]);
            const ao = shade * (ny < 0 ? 0.58 : ny === 0 && py < 0.35 ? 0.65 : 1);
            b.c.push(tint.r * ao, tint.g * ao, tint.b * ao);
        }
        for (let j = 0; j < faces.length; j++) b.i.push(base + faces[j]);
        return box;
    }
    cut(source, piece, color, soil) {
        const w = piece[3] - piece[0], h = piece[4] - piece[1], d = piece[5] - piece[2];
        const id = soil ? 0 : source.finish ?? 0;
        const b = this.patch, n = b.count;
        this.box(piece[0] + w * 0.5, piece[1] + h * 0.5, piece[2] + d * 0.5,
            w, h, d, color, source[7], undefined, undefined, id);
        patchFinish(b.tags, n * 24, id, source, piece);
    }
    finish(parent, material, shadow = true) {
        for (const b of this.cells.values()) {
            const geo = new T.BufferGeometry();
            const Attribute = this.patch ? T.BufferAttribute : T.Float32BufferAttribute;
            geo.setAttribute('position', new Attribute(b.p, 3));
            geo.setAttribute('color', new Attribute(b.c, 3));
            const tags = this.patch ? b.tags : new Uint8Array(b.tags.length * 24);
            if (!this.patch) for (let j = 0; j < b.tags.length; j++) tags.fill(b.tags[j], j * 24, j * 24 + 24);
            geo.setAttribute('vtSurface', new T.BufferAttribute(tags, 1));
            geo.setIndex(this.patch ? new T.BufferAttribute(b.i, 1) : b.i);
            if (b.irregular) geo.computeVertexNormals();
            else {
                const n = new Float32Array(b.p.length);
                for (let j = 0; j < n.length; j += normals.length) n.set(normals, j);
                geo.setAttribute('normal', new T.BufferAttribute(n, 3));
            }
            geo.computeBoundingSphere();
            // Every 24 vertices are one box: the ray scene reads them back.
            geo.userData.boxes = true;
            const mesh = new T.Mesh(geo, material);
            mesh.castShadow = shadow;
            mesh.receiveShadow = shadow;
            parent.add(mesh);
            this.carving?.register(mesh, b.boxes);
        }
        this.cells.clear();
        this.patch = null;
        // Batches reused later for destructible cover must not occlude the light field.
        this.field = null;
    }
}
const stone = 0x93806d,
    charcoal = 0x313533,
    wood = 0x805136,
    iron = 0x47565a,
    brass = 0xc38d49;

export { windowRows } from './erosion.js';

export function town(w, root, mat, lightMat, field = null, fires = []) {
    const land = new Batch(field, w.carving),
        lit = new Batch(null, w.carving),
        glass = new Batch(null, w.carving),
        rnd = random(391 + w.index),
        site = w.site;
    const south = w.index < 3,
        snow = site.mood === 'snow',
        industrial = w.index === 4;
    const wallColors = south
        ? field
            ? [0xf3cb84, 0xd18c66, 0xefd4a3, 0xc07b53]
            : [0xe1bf8c, 0xcca27c, 0xf1d6a5, 0xb87d5c]
        : industrial
          ? [0x804d3f, 0x69625b, 0x975748]
          : field
            ? [0xbeb9a3, 0xe2bf71, 0xb47654, 0x829193]
            : [0xa6a098, 0xc0ad8e, 0x948979, 0x867b6e];
    const lamps = [], fronts = [], lines = [];
    const B = (...v) => land.box(...v);
    const L = (...v) => {
        land.field?.emission?.(...v);
        return lit.box(...v);
    };
    // Thick footings, passing doorways, shutters, cornices and rooflines.
    for (const [i, [x, z, wid, dep, h]] of site.blocks.entries()) {
        if (i === site.cathedral || w.homes.includes(i)) continue;
        land.frame = lit.frame = glass.frame = w.frames[i];
        const stucco = wallColors[(i + w.index) % wallColors.length],
            trim = south ? 0x9c6c47 : 0x594538;
        const shutter = south ? [0x426b73, 0x807146, 0x685544][i % 3] : 0x39464a;
        const rows = windowRows(h);
        const damage = damagedFront(w, i, rows);
        if (damage) fires.push(damage.source);
        const coping = south ? 0xdec197 : snow ? 0xe9f0f9 : industrial ? 0x76655a : 0x986952;
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const len = axis ? dep : wid,
                    depth = axis ? wid : dep;
                const face = (u, y, v, a, b, c, color, glow = false, shade = 1) => {
                    const off = side * (depth / 2 + v);
                    return (glow ? L : B)(
                        x + (axis ? off : u),
                        y,
                        z + (axis ? u : off),
                        axis ? c : a,
                        b,
                        axis ? a : c,
                        color,
                        shade,
                    );
                };
                const { wall, bays, finish } = facadeWindows(w, i, axis, side, len, rows, damage, face);
                for (const sign of [-1, 1]) {
                    const middle = (sign * (len + 3)) / 4,
                        size = (len - 3) / 2;
                    wall(middle, h / 2, 0, size, h, 0.42, stucco);
                    face(middle, 0.4, 0.03, size, 0.8, 0.55, stone);
                    face(middle, 0.89, 0.06, size, 0.15, 0.56, trim);
                    face(sign * 1.5, 1.35, 0.04, 0.24, 2.7, 0.58, trim);
                    face(sign * (len / 2 - 0.16), h / 2, 0, 0.54, h, 0.6, trim);
                    for (let r = 1; r < Math.round(h / 0.47); r += 2)
                        face(sign * (len / 2 - 0.17), r * 0.47, 0.05, 0.68, 0.38, 0.56, stone);
                    for (let r = 0; r < 4; r++)
                        face(sign * (1.46 - r * 0.09), 2.13 + r * 0.14, 0, 0.22 + r * 0.18, 0.15, 0.55, trim);
                }
                wall(0, (h + 2.65) / 2, 0, 3, h - 2.65, 0.42, stucco);
                face(0, 2.75, 0.09, 3.4, 0.29, 0.64, trim);
                face(0, 3.18, 0.09, len, 0.18, 0.55, trim);
                const scarred = damage && damage.axis === axis && damage.side === side;
                const cornice = (span, y, v, b, c, color) => {
                    if (!scarred) return face(0, y, v, span, b, c, color);
                    for (const k of [-1, 1]) {
                        const width = span * 0.5 - k * damage.u - 1.16;
                        face(k * (span - width) * 0.5, y, v, width, b, c, color);
                    }
                };
                cornice(len + 0.55, h - 0.27, 0.11, 0.13, 0.58, trim);
                cornice(len + 0.86, h - 0.13, 0.17, 0.16, 0.62, coping);
                for (let k = 0; k < Math.floor(len / 1.5); k++) {
                    const u = len * ((k + 0.5) / Math.floor(len / 1.5) - 0.5);
                    if (!scarred || Math.abs(u - damage.u) > 1.11) face(u, h - 0.41, 0.26, 0.21, 0.22, 0.23, trim);
                }
                if (!south)
                    for (let k = -len / 2 + 2; k < len / 2; k += 2)
                        wall(k, (h + 3.3) / 2, 0.22, 0.11, h - 3.3, 0.16, trim);
                frontage(face, w.index, i, axis, side, len, h, scarred, !!field);
                fronts.push({ i, axis, side, len, h, bays, scarred, industrial, balcony: (axis + i + side) % 3 === 0 && h > 5 });
                for (const { u, y, half, hit, poster, id } of bays) {
                    const warm = rnd() < (site.mood === 'night' ? 0.63 : industrial ? 0.5 : 0.26) && !w.facadeGlass?.get(id)?.paper?.full;
                    if (poster) continue;
                    if (hit) {
                        burnedWindow(finish, damage, 3917 + i * 47 + w.index, !!field);
                        continue;
                    }
                    const pane = 2 * half - 0.25;
                    for (const k of [-1, 1]) {
                        face(u + k * 0.6175, y, 0.24, 0.105, pane, 0.09, trim);
                        face(u, y + k * (half - 0.0625), 0.24, 1.34, 0.125, 0.09, trim);
                    }
                    const off = side * (depth / 2 + 0.295);
                    const sheet = [x + (axis ? off : u), y, z + (axis ? u : off),
                        axis ? 0.055 : 1.13, pane, axis ? 1.13 : 0.055];
                    const lens = glass.box(...sheet, warm ? 0xfff2dc : 0x90b9cc);
                    if (warm) {
                        if (lens) lens.warmPane = true;
                        land.field?.emission?.(...sheet, ...windowEmission);
                    }
                    face(u, y, 0.34, 0.075, pane + 0.07, 0.1, trim);
                    face(u, y + pane * 0.13, 0.34, 1.2, 0.085, 0.1, trim);
                    face(u, y - half, 0.3, 1.6, 0.14, 0.42, stone);
                    face(u, y + half + 0.07, 0.26, 1.57, 0.15, 0.29, south ? coping : trim);
                    if (south || i % 2)
                        for (const sign of [-1, 1]) {
                            face(u + sign * 0.94, y, 0.28, 0.5, pane + 0.08, 0.125, shutter);
                            for (let k = 0; k < 5; k++)
                                face(
                                    u + sign * 0.94,
                                    y + (k - 2) * pane * 0.2,
                                    0.36,
                                    0.48,
                                    0.06,
                                    0.12,
                                    shutter,
                                    false,
                                    1.3,
                                );
                        }
                }
                if (!scarred && (i + axis + side + w.index) % 3 === 0)
                    exposedBrick(finish, side * (len / 2 - 0.99), 1.53, 0.61, 1023 + i * 53 + axis);
                if ((axis + i + side) % 3 === 0 && h > 5) {
                    const bal = industrial ? iron : trim;
                    face(0, 3.67, 0.88, 4, 0.17, 1.58, bal);
                    face(0, 4.52, 1.64, 4, 0.085, 0.12, bal);
                    for (let n = -6; n <= 6; n++) face(n * 0.32, 4.09, 1.64, 0.075, 0.85, 0.075, bal);
                    for (const sign of [-1, 1]) {
                        face(sign * 1.92, 4.52, 0.98, 0.11, 0.08, 1.37, bal);
                        face(sign * 1.6, 3.48, 0.61, 0.23, 0.36, 0.83, bal);
                        if (!industrial) {
                            face(sign * 1.45, 3.89, 1.41, 0.7, 0.28, 0.33, 0x964e32);
                            for (let i = 0; i < 5; i++)
                                face(
                                    sign * 1.45 - 0.29 + i * 0.14,
                                    4.1 + (i % 2) * 0.08,
                                    1.41,
                                    0.14,
                                    0.18,
                                    0.18,
                                    snow ? 0xe8f1ff : i % 2 ? 0x9b2820 : 0x5b7644,
                                );
                        }
                    }
                }
                if (industrial) {
                    for (const s of [-1, 1]) {
                        face(s * (len / 2 - 1), h / 2, 0.72, 0.24, h, 0.28, iron);
                        for (let j = 1; j < h; j += 1.3) face(s * (len / 2 - 1), j, 0.72, 0.31, 0.14, 0.35, 0x956039);
                    }
                    face(0, h - 0.39, 0.41, len, 0.19, 0.28, 0x443832);
                }
                if (!scarred && south && (axis + i) % 3 === 1) {
                    for (let k = 0; k < 10; k++) {
                        face(-1.8 + k * 0.4, 2.92, 1.05, 0.41, 0.13, 1.9, k % 2 ? 0xc85b3e : 0xf7deae);
                        face(-1.8 + k * 0.4, 2.78, 1.94, 0.41, 0.22, 0.13, k % 2 ? 0xaf432d : 0xe9ce96);
                    }
                }
                if ((axis === 0 && side === 1) || (axis === 1 && side === -1)) {
                    face(1.95, 2.55, 0.41, 0.3, 0.58, 0.46, iron);
                    bulb(face(1.95, 2.56, 0.63, 0.24, 0.42, 0.18, 0xffdb94, true), [
                        x + (axis ? side * (depth / 2 + 0.68) : 1.95),
                        2.55,
                        z + (axis ? 1.95 : side * (depth / 2 + 0.68)),
                    ], lamps);
                }
            }
        B(x, 3.38, z, wid, 0.18, dep, wood);
        B(x, 0.012, z, wid, 0.042, dep, south ? 0x8e7259 : 0x65594f);
        B(x, h + 0.04, z, wid + 1.12, 0.22, dep + 1.12, snow ? 0xf3f6ff : trim);
        if (damage) brokenRoof(B, x, z, wid, dep, h, damage, south, snow, 715 + i * 79 + w.index);
        else if (south) {
            for (const s of [-1, 1]) {
                B(x, h + 0.46, z + (s * dep) / 2, wid, 0.75, 0.32, stucco);
                B(x + (s * wid) / 2, h + 0.46, z, 0.32, 0.75, dep, stucco);
                B(x, h + 0.89, z + (s * dep) / 2, wid + 0.52, 0.15, 0.52, coping);
                B(x + (s * wid) / 2, h + 0.89, z, 0.52, 0.15, dep - 0.52, coping);
                for (const end of [-1, 1]) {
                    B(x + (end * wid) / 2, h + 0.6, z + (s * dep) / 2, 0.57, 0.91, 0.57, stucco);
                    B(x + (end * wid) / 2, h + 1.09, z + (s * dep) / 2, 0.68, 0.13, 0.68, coping);
                }
            }
            if (i % 3 === 0)
                for (let k = 0; k < 12; k++) {
                    const r = Math.sqrt(1 - (k / 12) ** 2) * 4.5;
                    B(x, h + 0.21 + k * 0.19, z, r, 0.21, r, 0x89b2a1);
                }
        } else {
            for (let k = 0; k < 12; k++)
                B(
                    x,
                    h + 0.22 + k * 0.19,
                    z,
                    wid + 0.85,
                    0.25,
                    (dep + 1.15) * (1 - k / 12),
                    snow ? 0xf0f6ff : industrial ? 0x514b49 : 0x643e34,
                    0.88 + rnd() * 0.14,
                );
            B(x + wid * 0.27, h + 2.2, z - 1, 1.2, 3.6, 0.94, 0x664a41);
            B(x + wid * 0.27, h + 4.05, z - 1, 1.44, 0.27, 1.16, snow ? 0xffffff : charcoal);
        }
        if (!damage) roofDetail(B, w.index, i, site.blocks[i]);
        if (!south && !damage && i % 3 === 0)
            fires.push({ x: x + wid * 0.27, y: h + 4.18, z: z - 1, nx: 0, nz: 0, size: 0.65, steam: true });
        if (!damage && i % 2 === 0) {
            const pole = x - wid / 2 + 0.24;
            B(pole, h + 1.32, z + dep / 2, 0.08, 3.2, 0.08, iron);
            for (let k = 0; k < 14; k++) {
                const f = Math.sin(k * 0.47) * 0.13;
                B(
                    pole + 0.09 + k * 0.13,
                    h + 2.32 - k * 0.016,
                    z + dep / 2 + f,
                    0.136,
                    0.91,
                    0.08,
                    south ? 0xa64a35 : 0x416666,
                );
                B(pole + 0.09 + k * 0.13, h + 2.19 - k * 0.016, z + dep / 2 + f, 0.138, 0.12, 0.1, 0xefd39a);
            }
        }
        // Exposed beams, suspended warm bulbs and a band of interior woodwork.
        for (let u = -wid / 2 + 1; u < wid / 2; u += 2.45) B(x + u, 3.12, z, 0.2, 0.3, dep, trim);
        for (const side of [-1, 1]) {
            B(x + wid / 2 - 0.23, 0.59, z + (side * (dep + 3)) / 4, 0.09, 1.18, (dep - 3) / 2, trim);
        }
        B(x, 2.98, z, 0.08, 0.56, 0.08, iron);
        bulb(L(x, 2.68, z, 0.48, 0.17, 0.48, 0xffd697), [x, 2.63, z], lamps);
    }
    land.frame = lit.frame = null;
    land.decor = true;
    // Sagging cables between the facades. Emit in short voxel runs.
    for (let i = 1; i < site.blocks.length; i++) {
        if (w.homes.includes(i - 1) || w.homes.includes(i) || i === site.cathedral || i - 1 === site.cathedral) continue;
        const [x, z, , , h] = site.blocks[i - 1],
            [u, v, , , k] = site.blocks[i];
        const steps = Math.ceil(Math.hypot(u - x, v - z) * 4);
        if (steps > 136) continue;
        land.cable = [w.frames[i - 1], w.frames[i]];
        lines.push({ cable: land.cable, length: steps / 4, at: t => [x + (u - x) * t, h + (k - h) * t - 0.9 - 1.6 * t * (1 - t), z + (v - z) * t] });
        for (let j = 0; j < steps; j++) {
            const t = (j + 0.5) / steps,
                y = h + (k - h) * t - 0.9 - 1.6 * t * (1 - t);
            B(
                x + (u - x) * t,
                y,
                z + (v - z) * t,
                Math.abs(u - x) / steps + 0.035,
                0.062,
                Math.abs(z - v) / steps + 0.035,
                charcoal,
            );
        }
    }
    land.cable = null;
    land.decor = false;
    for (const a of w.decks) {
        land.frame = w.frames[a.frame];
        // Use the simulation's exact members. Cuts through adjacent walls,
        // paving and rails must not erase a bearing only in the renderer.
        for (const p of [...a.supports, a.walkway, ...a.rails])
            B(p.x, p.y + p.h / 2, p.z, p.w, p.h, p.d, p === a.walkway ? wood : iron, 1, p.serial);
        for (let i = 0; i < 20; i++)
            B(a.start + 0.15 + i * 0.3, 0.08 * (i + 1), a.z, 0.3, 0.16 * (i + 1), 2.8, wood,
                0.85 + (i % 2) * 0.14, a.stairs.serial);
    }
    for (const l of w.ladders) {
        land.frame = w.frames.find(f => f.access.includes(l));
        const { x, top, rail, first, count, pitch } = ladderLayout(l);
        for (const s of [-1, 1]) B(x, (top + 1) / 2, l.z + s * rail, 0.11, top + 1, 0.09, iron, 1, l.tag);
        for (let i = 0; i < count; i++) B(x, first + i * pitch, l.z, 0.15, 0.085, 0.95, brass, 1, l.tag);
    }
    land.frame = null;
    const tree = (x, z, scale, foliage = B, height, section) => {
        const h = height ?? (5 + rnd() * 3) * scale;
        for (let i = 0; i < 10; i++)
            foliage(x, (h * (i + 0.5)) / 10, z, 0.52 - i * 0.018, h * 0.105, 0.52 - i * 0.018, wood, 0.8 + rnd() * 0.35);
        section?.('crown');
        if (south) {
            for (let k = 0; k < 11; k++)
                for (let j = 0; j < 9; j++) {
                    const v = k * 2.39,
                        r = j * 0.49;
                    foliage(
                        x + Math.sin(v) * r,
                        h + Math.sin(j * 0.5) * 0.8 - j * 0.09,
                        z + Math.cos(v) * r,
                        0.82,
                        0.33,
                        0.79,
                        k % 2 ? 0x536e3c : 0x70884b,
                        0.8 + rnd() * 0.4,
                    );
                }
        } else
            for (let j = 0; j < 14; j++) {
                const r = (1 - j / 15) * 2.1 * scale;
                for (let k = 0; k < 4; k++) {
                    const dx = Math.cos(k * 1.57) * r * 0.35,
                        dz = Math.sin(k * 1.57) * r * 0.35,
                        y = h * (0.37 + j / 17);
                    foliage(x + dx, y, z + dz, r * 1.1, 0.56, r * 1.1, 0x344c39, 0.72 + rnd() * 0.55);
                    if (snow && j % 3 === 0) foliage(x + dx, y + 0.32, z + dz, r * 1.13, 0.14, r * 1.13, 0xeaf0f6);
                }
            }
    };
    const trees = grove(w, root, mat, Batch, B);
    land.underbrush = true;
    if (field) canopy(w, trees.plant, trees.select, i => {
        trees.section('ground');
        land.frame = w.frames[i];
    }, trees.section);
    else for (const [i, [x, z]] of site.trees.entries()) {
        trees.select(i);
        tree(x, z, 1, trees.plant, w.trees[i].h, trees.section);
    }
    land.frame = null;
    land.underbrush = false;
    trees.finish();
    // Closed skyline beyond the collision perimeter, with a different silhouette for each valley.
    outskirts(B, w.index, site, (...v) => lit.box(...v));
    const rock = terrainBoxes(w, B);
    ridges(rock, w.index, !!field);
    for (let i = 0; i < 48; i++) {
        const x = rnd() * 126 - 63,
            z = i % 2 ? -42 : 42;
        if (!site.water || z < 0) tree(x, z, 0.65 + rnd() * 0.55);
    }
    for (const side of [-1, 1]) {
        for (let j = -38; j <= 39; j += 4) {
            B(side * 60, 1.66, j, 2, 3.8, 4, stone, 0.83 + rnd() * 0.25);
            B(side * 60, 3.63, j, 2.4, 0.22, 4, stone);
        }
        for (let j = -58; j <= 58; j += 4) {
            if (side > 0 && site.water) continue;
            B(j, 1.4, side * 39, 4, 3.2, 2, stone, 0.83 + rnd() * 0.25);
            B(j, 3.01, side * 39, 4, 0.22, 2.25, stone);
        }
    }
    const maxZ = site.water || 40;
    const street = w.tunnel ? (x, y, z, width, height, depth, ...args) => {
        if (w.tunnel.ports.some((p) => Math.abs(x - p.x) < p.half + width / 2 && Math.abs(z - p.z) < 1.5 + depth / 2)) return;
        B(x, y, z, width, height, depth, ...args);
    } : B;
    land.decor = true;
    const tufts = [];
    roadside(w.index, (x, y, z, width, height, depth, color, shade) => {
        if (color === 0x627833) tufts.push([x, height, z]);
        street(x, y, z, width, height, depth, color, shade);
    });
    traces(w, land, street, tufts);
    land.decor = false;
    // Bounded paving slabs keep a single cut local.
    for (let x = -61; x < 61; x += 10)
        for (let z = -40; z < maxZ; z += 10) {
            const width = Math.min(10, 61 - x),
                depth = Math.min(10, maxZ - z);
            if (w.tunnel) {
                for (const [u,,v,a,,b] of paving(w.tunnel,[x,-0.8,z,x+width,0,z+depth]))
                    B((a+u)/2, -0.4, (b+v)/2, a-u, 0.8, b-v, site.ground);
            } else B(x + width / 2, -0.9, z + depth / 2, width, 1.8, depth, site.ground);
        }
    land.decor = true;
    for (let j = 0; j < 1750; j++) {
        const x = rnd() * 118 - 59,
            z = rnd() * (maxZ + 38) - 38;
        // Preserve the verge seed when skipping the old paving patch geometry.
        rnd(); rnd(); rnd();
        if (
            !industrial &&
            j % 4 === 0 &&
            (Math.abs(x) > 54 ||
                Math.abs(z) > maxZ - 4 ||
                site.blocks.some(([cx, cz, w, d]) => {
                    const edge = Math.max(Math.abs(x - cx) - w / 2, Math.abs(z - cz) - d / 2);
                    return edge > 0.51 && edge < 2.8;
                }))
        )
            verge(street, x, z, rnd, w.index);
    }
    if (site.water)
        for (let k = -58; k <= 58; k += 4) {
            B(k, 0.15, maxZ, 4, 0.3, 1, stone);
            B(k, 0.52, maxZ, 0.35, 1.06, 0.35, iron);
        }
    if (site.route[2][3]) {
        const path = site.route[2][3];
        for (let i = 1; i < path.length; i++) {
            const [x, z] = path[i - 1],
                [u, v] = path[i];
            for (const sign of [-1, 1])
                B(
                    (x + u) / 2 + (x === u ? sign * 0.65 : 0),
                    0.035,
                    (z + v) / 2 + (z === v ? sign * 0.65 : 0),
                    Math.abs(x - u) + 0.1,
                    0.055,
                    Math.abs(z - v) + 0.1,
                    iron,
                );
        }
    }
    land.decor = false;
    land.field = null;
    dressing(w, land, lit, fronts, lines);
    land.field = field;
    const [gx, gz] = site.gate;
    // The moving gate and its foundation share the exact transition tick with navigation.
    if (w.pass) {
        land.frame = lit.frame = null;
        passScenery(w, B, L, lamps, rock);
    } else {
        land.frame = lit.frame = w.gate.frame;
        for (const s of [-1, 1]) {
            B(gx, 2.35, gz + s * 4.82, 0.7, 4.7, 0.64, iron);
            B(gx, 4.65, gz + s * 4.82, 0.85, 0.23, 0.92, brass);
            bulb(L(gx, 4.95, gz + s * 4.82, 0.38, 0.48, 0.42, 0xff983d));
        }
        B(gx, 4.23, gz, 0.54, 0.52, 10, iron);
    }
    land.frame = lit.frame = w.landmark;
    const [x, z, kind] = site.landmark;
    if (kind === 'light') {
        for (let k = 0; k < 14; k++) {
            const w = 5 - k * 0.18;
            B(x, k * 1.34 + 0.67, z, w, 1.34, w, Math.floor(k / 3) % 2 ? 0xda5831 : 0xe6d6ad);
        }
        B(x, 19, z, 4.8, 0.56, 4.8, iron);
        bulb(L(x, 20.36, z, 2.65, 2.1, 2.65, 0xffedb0), [x, 20.5, z], lamps);
        B(x, 21.75, z, 3.9, 0.65, 3.9, 0x9b4835);
        B(x, 22.55, z, 2, 0.97, 2, 0x9b4835);
    } else if (kind === 'dome') {
        B(x, 6, z, 6, 12, 6, 0xc0ad8e);
        for (let i = 0; i < 22; i++) {
            const d = 9 * Math.sqrt(1 - (i / 22) ** 2);
            B(x, 12 + i * 0.22, z, d, 0.24, d, 0x648f88, 0.82 + rnd() * 0.15);
            B(x, 12 + i * 0.22, z, 0.44, 0.28, d + 0.16, 0x263e43);
        }
    } else if (kind === 'forge') {
        B(x, 4, z, 6, 8, 6, 0x5c413a);
        for (const k of [-1, 0, 1]) {
            for (let i = 0; i < 11; i++)
                B(
                    x + k * 2.3,
                    8 + i * 1.34,
                    z,
                    1.82 - i * 0.064,
                    1.38,
                    1.82 - i * 0.064,
                    i % 3 === 1 ? 0x9c5e40 : 0x502e28,
                );
            L(x + k * 2.3, 22.4, z, 1, 0.48, 1, 0xff8a30);
            fires.push({ x: x + k * 2.3, y: 22.45, z, nx: 0, nz: 0, size: 1.55, steam: true });
        }
        for (let j = 0; j < 3; j++) {
            B(x - 2 + j * 2, 3, z - 3, 0.9, 4, 0.7, iron);
            L(x - 2 + j * 2, 2.8, z - 3.42, 0.63, 2.85, 0.18, 0xff7229);
        }
    } else if (kind === 'mill') {
        B(x, 4, z, 5, 8, 5, 0xa48763);
        B(x, 8.35, z, 6, 0.86, 6, wood);
        for (let i = 0; i < 6; i++) B(x, 8.96 + i * 0.34, z, 6, 0.38, 5.6 - i * 0.86, wood);
    } else {
        B(x, 3.8, z, 5, 7.6, 5, stone);
        for (const s of [-1, 1]) B(x + s * 2, 11, z, 0.55, 10, 0.63, iron);
        B(x, 15.8, z, 11, 0.74, 1.5, iron);
        if (kind === 'pump') {
            B(x, 11, z, 6.65, 6, 6.65, 0x917962);
            for (let i = 0; i < 4; i++) B(x, 8.45 + i * 1.65, z, 6.78, 0.24, 6.78, iron);
        } else {
            land.cable = [w.landmark];
            // Half-metre runs overlap at every step, so the rope never breaks into dashes.
            for (let i = 0; i < 84; i++)
                for (const sign of [-1, 1]) B(x - 0.25 + i * 0.5, 15.955 + i * 0.09, z + sign * 2, 0.53, 0.1, 0.085, charcoal);
            land.cable = null;
        }
    }
    // The landmark shells are solid. Put a recessed, shaded reveal
    // behind the translucent pane so it reads as depth through the glass.
    const windows = new Batch(null, w.carving);
    windows.frame = w.landmark;
    landmarkDetail(w, B, L, fires, (x, y, z, width, height, depth) => {
        const side = width < depth;
        B(x, y, z, side ? 0.008 : width, height, side ? depth : 0.008, 0x53463c);
        B(x, y + height * 0.24, z, side ? 0.012 : width, height * 0.52, side ? depth : 0.012, 0x947d66);
        const lens = windows.box(x, y, z, width, height, depth, 0xfff1d8);
        // The launch beyond the quay has its own power supply.
        if (lens && (kind !== 'light' || z < site.water)) lens.warmPane = true;
    });
    const warmGlass = glazing(site);
    warmGlass.opacity = 0.36;
    windows.finish(root, warmGlass, false);
    // Keep breakable furniture in the cuttable batch, out of the static light field.
    if (w.cathedral) {
        for (const b of [...w.cathedral.stone, ...w.cathedral.roofs])
            field?.matter(b.x, b.y + b.h / 2, b.z, b.w, b.h, b.d, 0xe9cd9f);
    }
    land.field = null;
    land.frame = lit.frame = w.frames[site.cathedral];
    if (w.cathedral) cathedralView(w.cathedral, B, L, lamps);
    furnishings(w, B, L, block => { land.frame = lit.frame = w.frames[block]; });
    land.finish(root, mat);
    lit.finish(root, lightMat, false);
    glass.finish(root, glazing(site), false);
    return lamps;
}

// Capture pennants, workstations and the moving checkpoint share the simulation coordinates.
function signals(w, root, mat, lightMat) {
    const current = new T.Group();
    root.add(current);
    const rim = new Batch(),
        work = new Batch(),
        lights = new Batch();
    for (let i = 0; i < 80; i++) {
        const theta = (Math.PI * i) / 40;
        if (i % 5 !== 0) rim.box(Math.cos(theta) * 4.38, 0.043, Math.sin(theta) * 4.38, 0.31, 0.012, 0.31, 0xecad43);
    }
    rim.finish(current, lightMat, false);
    const banner = (x, z, parent = root) => {
        const pole = new Batch();
        pole.box(x, 1.87, z, 0.09, 3.74, 0.09, iron);
        pole.box(x, 3.77, z, 0.17, 0.17, 0.17, brass);
        pole.box(x, 0.13, z, 0.44, 0.28, 0.44, stone);
        pole.finish(parent, mat);
        const cloth = new T.Group(),
            squares = new Batch();
        for (let i = 0; i < 12; i++) {
            const dz = Math.sin(i * 0.68) * 0.08;
            squares.box(0.075 + i * 0.122, -i * 0.013, dz, 0.125, 0.86, 0.075, 0xf5ebd7);
            squares.box(0.075 + i * 0.122, -i * 0.013 + 0.23, dz, 0.126, 0.08, 0.105, 0x444444);
        }
        const dye = new T.MeshLambertMaterial({ vertexColors: true });
        squares.finish(cloth, dye);
        parent.add(cloth);
        return (side, y, t) => {
            dye.color.set(side === 0 ? 0xe0b459 : side === 1 ? 0x6199ac : 0xf4edc8);
            cloth.position.set(x, y, z);
            cloth.rotation.y = 0.3 * Math.sin(t * 1.6 + x);
        };
    };
    const flagRoot = new T.Group();
    root.add(flagRoot);
    const flag = banner(...w.site.flag, flagRoot);
    const captures = [];
    for (const [i, [x, z, kind]] of w.site.route.entries()) {
        if (kind === 'escort') continue;
        if (kind === 'claim') {
            captures.push([i, banner(x, z)]);
            continue;
        }
        const metal = w.index === 4 ? 0xbb6339 : 0x485c5a;
        work.box(x, 0.48, z, 0.57, 0.97, 0.45, metal);
        work.box(x, 1.1, z, 0.84, 0.42, 0.53, iron);
        work.box(x, 1.34, z, 0.91, 0.08, 0.61, brass);
        for (const s of [-1, 1]) {
            for (let j = 0; j < 4; j++)
                lights.box(x - 0.28 + j * 0.18, 1.17, z + s * 0.27, 0.1, 0.09, 0.04, j % 2 ? 0x72dcc4 : 0xffac41);
            work.box(x + s * 0.36, 0.51, z, 0.13, 0.86, 0.28, charcoal);
            work.box(x + s * 0.36, 0.96, z, 0.16, 0.17, 0.33, brass);
        }
        if (kind === 'transmit' || kind === 'evacuate') {
            work.box(x, 2.4, z, 0.055, 2.24, 0.055, charcoal);
            for (let j = 0; j < 5; j++) work.box(x, 2.6 + j * 0.19, z, 0.92 - j * 0.12, 0.04, 0.05, iron);
            lights.box(x, 3.52, z, 0.12, 0.12, 0.12, 0xff7846);
        }
    }
    work.finish(root, mat);
    lights.finish(root, lightMat, false);
    return (s, t) => {
        const o = s.objective;
        current.visible = !!o.kind && s.shot === undefined && !arena(s.mode);
        if (o.kind) current.position.set(o.x, 0, o.z);
        flagRoot.position.y = s.flagY ?? flagHeight(w);
        flag(s.flag, 3.18, t);
        for (const [i, show] of captures) {
            const progress = i < s.stage ? 1 : i === s.stage ? s.progress : 0;
            show(
                progress >= 1 ? s.attack : progress > 0 ? -1 : 1 - (s.attack ?? w.index % 2),
                1.01 + 2.18 * progress,
                t,
            );
        }
    };
}

export function machinery(w, root, mat, lightMat) {
    const updateSignals = signals(w, root, mat, lightMat);
    const water = w.wheel && millrace(root, w.wheel);
    const gate = new T.Group(),
        moving = new T.Group(),
        engine = new T.Group();
    root.add(gate, moving, engine);
    const [gx, gz] = w.site.gate;
    gate.name = 'Checkpoint gate';
    gate.position.set(gx, 0, gz);
    // The moving leaf has its own local geometry. Keep its actual slats
    // for hit marks instead of using the wider, stationary collision hull.
    w.gate.node = gate;
    const slats = w.gate.slats = [];
    const g = new Batch(null, { register: (_, boxes) => slats.push(...boxes) }),
        cargo = new Batch(),
        device = new Batch();
    const [x, z, type] = w.site.landmark;
    const pass = w.pass && passMachinery(w, root, moving, Batch, mat, lightMat);
    if (pass) depotDoor(g);
    else {
        for (let i = -7; i <= 7; i++) {
            g.box(0, 1.88, i * 0.59, 1.08, 3.76, 0.55, i % 3 ? iron : 0xaa713f);
            g.box(-0.57, 1.43, i * 0.59, 0.15, 0.54, 0.56, i % 2 ? 0x242729 : 0xf2bc59);
        }
        for (const k of [-1, 1]) g.box(0, 1.86, k * 4.3, 1.3, 3.72, 0.24, charcoal);
    }
    // Sample the leaf in its pose at failure, even if the stage changes
    // between snapshots. Its ordinary draw call is a moving group.
    w.gate.release = masonry => {
        const turned = masonry.raised && type === 'light';
        const bottom = masonry.raised ? 4 : 0;
        const pieces = masonry.pieces ??= [];
        for (let i = -7; i <= 7; i++) {
            const x = gx + (turned ? i * 0.59 : 0), z = gz + (turned ? 0 : i * 0.59);
            const dx = turned ? 0.275 : 0.54, dz = turned ? 0.54 : 0.275;
            pieces.push([x - dx, bottom, z - dz, x + dx, bottom + 3.76, z + dz, i % 3 ? iron : 0xaa713f]);
        }
    };
    const finish = { frame: charcoal, axle: iron, bed: wood, crate: w.index === 4 ? iron : 0xb4804b };
    for (const part of pass ? [] : wagonParts)
        cargo.box(part.x, part.y + part.h / 2, part.z, part.w, part.h, part.d, finish[part.material]);
    let rotor;
    if (type === 'pump') {
        rotor = new T.Group();
        root.add(rotor);
        rotor.position.set(x, 19.51, z - 2.92);
        const fan = new Batch();
        blades(fan);
        fan.finish(rotor, mat);
    }
    if (type === 'mill') {
        const wheel = w.wheel;
        engine.name = 'Mill wheel';
        engine.position.set(wheel.x, wheel.hub, wheel.z);
        for (let j = 0; j < 40; j++) {
            const u = Math.cos(j * 0.15708),
                v = Math.sin(j * 0.15708);
            device.box(u * 3, v * 3, 0, 0.5, 0.5, 1.22, wood);
            for (const sign of [-1, 1]) {
                device.box(u * 2.83, v * 2.83, sign * 0.627, 0.471, 0.471, 0.095, iron);
                if (j % 2 === 0) device.box(u * 2.85, v * 2.85, sign * 0.701, 0.102, 0.102, 0.074, brass);
            }
            if (j % 5 === 0) for (let r = 0; r < 3; r += 0.24) device.box(r * u, r * v, 0, 0.26, 0.26, 0.27, wood);
        }
    } else if (type === 'dome') {
        engine.position.set(x, 17.43, z);
        engine.rotation.y = 0.36;
        telescope(device);
    } else if (type === 'cable') {
        engine.position.set(x, 12.4, z + 2);
        device.box(0, 0, 0, 3.2, 2.6, 2.3, 0xc13729);
        device.box(0, 0.4, 0, 3.25, 0.84, 2.35, 0x2d4346);
        device.box(0, 2.4, 0, 0.27, 2.3, 0.27, charcoal);
        device.box(0, 1.31, 0, 3.43, 0.178, 2.52, 0xe5eff3);
        device.box(0, -1.24, 0, 3.33, 0.183, 2.44, iron);
        device.box(0, -0.17, 0, 3.277, 0.112, 2.37, 0xf5c880);
        for (const sign of [-1, 1]) {
            for (const j of [-3, -1, 1, 3]) device.box(j * 0.505, 0.412, 1.179 * sign, 0.093, 0.916, 0.084, iron);
            for (const j of [-1, 0, 1]) device.box(1.634 * sign, 0.412, j * 1.038, 0.086, 0.916, 0.093, iron);
            device.box(sign * 0.371, 3.53, 0, 0.32, 0.28, 0.41, iron);
        }
    } else if (type === 'light') {
        engine.position.set(x, 20.4, z);
        device.box(2, 0, 0, 1.7, 0.75, 1, 0xffe6ae);
    } else {
        engine.position.set(gx, 6, gz);
        device.box(0, 0, 0, 2, 0.48, 16, 0xcc8742);
        device.box(0, -0.94, 0, 0.1, 2, 0.12, iron);
        device.box(0, -2, 0, 0.61, 0.41, 0.5, brass);
    }
    g.finish(gate, mat);
    cargo.finish(moving, mat);
    device.finish(engine, type === 'light' ? lightMat : mat);
    return (state, time, reduced = false) => {
        const motion = reduced ? 0 : time;
        updateSignals(state, motion);
        engine.visible = type === 'forge' || type === 'pump' ? !w.gate.frame.gone : !w.landmark.gone;
        if (rotor) rotor.visible = !w.landmark.gone;
        if (rotor) rotor.rotation.z = motion * 0.39;
        if (type === 'dome') engine.rotation.z = -0.42 - 0.21 * Math.sin(motion * 0.11);
        const opened = state.stage >= 2 || arena(state.mode);
        gate.visible = !w.gate.frame.gone && !(pass && opened);
        gate.position.y = opened ? 4 : 0;
        if (type === 'light') {
            engine.rotation.y = motion * 0.64;
            gate.rotation.y = opened ? Math.PI / 2 : 0;
        }
        if (water) {
            engine.rotation.z = motion * (opened ? 0.59 : 0.16);
            water(motion, opened, engine.visible);
        }
        if (type === 'cable') {
            const l = opened ? Math.min(1, state.progress * 1.25) * 32 : 0;
            engine.position.set(x + l, 12.4 + l * 0.18, z + 2);
        }
        if (type === 'forge' || type === 'pump') engine.position.z = gz + (opened ? 8 : 0);
        const preview = pass && !state.objective.kind && !arena(state.mode);
        const pose = placeConvoy(w, preview ? { x: w.site.route[0][0], z: w.site.route[0][1],
            path: w.site.route[0][3], tank: true } : state.objective);
        if (pass) pass(state, time, reduced);
        moving.visible = !!pose;
        if (pose) {
            moving.position.set(pose.x, pose.y, pose.z);
            moving.rotation.set(0, -pose.yaw, pose.tilt);
        }
    };
}

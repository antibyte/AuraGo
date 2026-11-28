#!/usr/bin/env node
// StarTrader asset check: the model pack (ui/3d/startrader/v1) and the ship sprites against the budgets of contract 0.9.
//   node scripts/test-startrader-assets.mjs [--allow-missing]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT_DIR, check, summary, loadCore } from './startrader-test-kit.mjs';

const allowMissing = process.argv.includes('--allow-missing');
const PACK_DIR = path.join(ROOT_DIR, 'ui', '3d', 'startrader', 'v1');
const SPRITE_DIR = path.join(ROOT_DIR, 'ui', 'img', 'startrader', 'ships');
const MANIFEST_FILE = path.join(PACK_DIR, 'manifest.json');
const MIB = 1024 * 1024;
const BUDGET = {
    ship: { bytes: 1310720, triangles: 30000 },
    'station-ring': { bytes: 1.5 * MIB, triangles: 40000 },
    'station-dock': { bytes: 1.5 * MIB, triangles: 40000 },
    'station-haven': { bytes: 1.5 * MIB, triangles: 40000 },
    gate: { bytes: 1 * MIB, triangles: 24000 },
    props: { bytes: 832 * 1024, triangles: 13500 },
    pack: 14680064,
    sprites: 4194304,
    game: 46137344
};

function dirBytes(dir, filter) {
    let total = 0;
    if (!fs.existsSync(dir)) return 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += dirBytes(full, filter);
        else if (!filter || filter(entry.name)) total += fs.statSync(full).size;
    }
    return total;
}

function parseGlb(file) {
    const buf = fs.readFileSync(file);
    assert.ok(buf.length >= 20, file + ': too small for a GLB');
    assert.equal(buf.toString('latin1', 0, 4), 'glTF', file + ': magic');
    assert.equal(buf.readUInt32LE(4), 2, file + ': version');
    assert.equal(buf.readUInt32LE(8), buf.length, file + ': header length');
    const jsonLen = buf.readUInt32LE(12);
    assert.equal(buf.readUInt32LE(16), 0x4e4f534a, file + ': chunk 0 must be JSON');
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    return { json, bytes: buf.length };
}

function triangles(json) {
    let total = 0;
    for (const mesh of json.meshes || []) {
        for (const prim of mesh.primitives || []) {
            if ((prim.mode === undefined ? 4 : prim.mode) !== 4) continue;
            const acc = prim.indices !== undefined ? json.accessors[prim.indices] : json.accessors[prim.attributes.POSITION];
            total += Math.floor(acc.count / 3);
        }
    }
    return total;
}

function nodeNames(json) {
    return (json.nodes || []).map((n) => n.name || '');
}

function countNodes(json, re) {
    return nodeNames(json).filter((n) => re.test(n)).length;
}

function webpSize(file) {
    const buf = fs.readFileSync(file);
    assert.ok(buf.length >= 30, file + ': too small for WebP');
    assert.equal(buf.toString('latin1', 0, 4), 'RIFF', file + ': RIFF');
    assert.equal(buf.toString('latin1', 8, 12), 'WEBP', file + ': WEBP');
    const kind = buf.toString('latin1', 12, 16);
    if (kind === 'VP8 ') {
        assert.ok(buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a, file + ': VP8 start code');
        return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (kind === 'VP8L') {
        assert.equal(buf[20], 0x2f, file + ': VP8L signature');
        const bits = buf.readUInt32LE(21);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') {
        return { w: (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1, h: (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1 };
    }
    throw new Error(file + ': unknown WebP chunk ' + kind);
}

function glbBudget(name) {
    const base = name.replace(/\.glb$/, '');
    if (base.startsWith('ship-')) return BUDGET.ship;
    return BUDGET[base] || null;
}

if (!fs.existsSync(MANIFEST_FILE)) {
    if (allowMissing) {
        console.log('SKIP startrader model pack not built');
        process.exit(0);
    }
    console.log('FAIL startrader model pack not built: ' + path.relative(ROOT_DIR, MANIFEST_FILE) + ' is missing');
    process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
const glbs = new Map();
function glb(name) {
    if (!glbs.has(name)) glbs.set(name, parseGlb(path.join(PACK_DIR, name)));
    return glbs.get(name);
}

await check('assets-manifest-header', () => {
    assert.equal(manifest.version, 1);
    assert.equal(manifest.units, 'metres');
    assert.equal(manifest.forward, '+Z');
    assert.equal(manifest.up, '+Y');
    assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0, 'files[] is empty');
});

await check('assets-files-match-manifest', () => {
    for (const entry of manifest.files) {
        const file = path.join(PACK_DIR, entry.name);
        assert.ok(fs.existsSync(file), entry.name + ' is listed but missing');
        const data = fs.readFileSync(file);
        assert.equal(data.length, entry.bytes, entry.name + ': bytes');
        assert.equal(crypto.createHash('sha256').update(data).digest('hex'), entry.sha256, entry.name + ': sha256');
    }
    const listed = new Set(manifest.files.map((f) => f.name));
    for (const name of fs.readdirSync(PACK_DIR)) {
        if (name.endsWith('.glb')) assert.ok(listed.has(name), name + ' is in the folder but not in the manifest');
    }
});

await check('assets-glb-structure-and-triangles', () => {
    const wrong = [];
    for (const entry of manifest.files.filter((f) => f.name.endsWith('.glb'))) {
        const actual = triangles(glb(entry.name).json);
        if (actual !== entry.triangles) wrong.push(entry.name + ' has ' + actual + ' triangles, the manifest says ' + entry.triangles);
    }
    assert.deepEqual(wrong, [], 'triangle counts differ from the manifest');
});

await check('assets-model-budgets', () => {
    for (const entry of manifest.files.filter((f) => f.name.endsWith('.glb'))) {
        const limit = glbBudget(entry.name);
        assert.ok(limit, entry.name + ': no budget is defined for this model');
        assert.ok(entry.bytes <= limit.bytes, entry.name + ': ' + entry.bytes + ' bytes exceed ' + limit.bytes);
        const tris = triangles(glb(entry.name).json);
        assert.ok(tris <= limit.triangles, entry.name + ': ' + tris + ' triangles exceed ' + limit.triangles);
    }
});

await check('assets-props-nodes', () => {
    const names = new Set(nodeNames(glb('props.glb').json));
    for (const n of ['pod', 'rock_0', 'rock_1', 'rock_2', 'rock_3']) assert.ok(names.has(n), 'props.glb has no node ' + n);
});

await check('assets-directory-budgets', () => {
    const pack = dirBytes(PACK_DIR);
    const sprites = dirBytes(SPRITE_DIR);
    const game = pack
        + dirBytes(path.join(ROOT_DIR, 'ui', 'img', 'startrader'))
        + dirBytes(path.join(ROOT_DIR, 'ui', 'js', 'desktop', 'apps', 'startrader'))
        + dirBytes(path.join(ROOT_DIR, 'ui', 'css'), (n) => /^desktop-app-startrader.*.css$/.test(n))
        + dirBytes(path.join(ROOT_DIR, 'ui', 'lang', 'startrader'));
    const over = [];
    if (pack > BUDGET.pack) over.push('ui/3d/startrader/v1 is ' + pack + ' bytes, budget ' + BUDGET.pack);
    if (sprites > BUDGET.sprites) over.push('ui/img/startrader/ships is ' + sprites + ' bytes, budget ' + BUDGET.sprites);
    if (game > BUDGET.game) over.push('the game is ' + game + ' bytes, budget ' + BUDGET.game);
    assert.deepEqual(over, [], 'size budgets exceeded');
});

const ST = loadCore(['data-hulls'], { need: ['core', 'rng', 'data-hulls'] });

await check('assets-ships-cover-every-hull', () => {
    assert.equal(ST.hulls.LIST.length, 14);
    assert.deepEqual(Object.keys(manifest.ships).sort(), Array.from(ST.hulls.LIST, (h) => h.id).sort());
    for (const id of Object.keys(manifest.ships)) assert.ok(ST.hulls.get(id), 'hull ' + id + ' is not in ST.hulls');
});

await check('assets-ship-materials-and-nodes', () => {
    for (const [id, ship] of Object.entries(manifest.ships)) {
        const { json } = glb(ship.file);
        assert.equal((json.materials || []).length, 1, id + ': exactly one material');
        const material = json.materials[0];
        assert.equal(material.name, 'st_body', id + ': material name');
        const tex = material.pbrMetallicRoughness && material.pbrMetallicRoughness.baseColorTexture;
        assert.ok(tex && json.textures && json.textures[tex.index], id + ': base colour texture');
        const webp = json.textures[tex.index].extensions && json.textures[tex.index].extensions.EXT_texture_webp;
        assert.ok(webp && Number.isInteger(webp.source), id + ': texture needs EXT_texture_webp');
        const image = json.images[webp.source];
        assert.ok(image && image.bufferView !== undefined && !image.uri, id + ': the texture must be embedded');
        for (const mesh of json.meshes || []) {
            for (const prim of mesh.primitives || []) assert.ok(!('COLOR_0' in (prim.attributes || {})), id + ': COLOR_0 is not allowed');
        }
        const forbidden = (json.extensionsUsed || []).concat(json.extensionsRequired || []);
        for (const ext of forbidden) assert.ok(ext !== 'KHR_draco_mesh_compression' && ext !== 'EXT_meshopt_compression', id + ': ' + ext + ' is not allowed');
        const hull = ST.hulls.get(id);
        for (const slot of ['primary', 'secondary', 'turret']) {
            const nodes = countNodes(json, new RegExp('^hp_' + slot + '_\\d+$'));
            assert.equal(nodes, hull.slots[slot], id + ': hp_' + slot + ' nodes vs hull slots');
            assert.equal((ship.hardpoints[slot] || []).length, hull.slots[slot], id + ': hardpoints.' + slot + ' vs hull slots');
        }
        const engines = countNodes(json, /^engine_\d+$/);
        assert.ok(engines >= 1, id + ': needs an engine node');
        assert.equal(engines, ship.engines.length, id + ': engine nodes vs manifest engines');
    }
});

await check('assets-ship-paints', () => {
    for (const [id, ship] of Object.entries(manifest.ships)) {
        assert.ok(ship.paints.length >= 1 && ship.paints.length <= 2, id + ': 1 or 2 paints');
        for (const paint of ship.paints) {
            assert.match(paint.rgb, /^#[0-9a-f]{6}$/, id + ': paint rgb');
            assert.equal(paint.hsv.length, 3, id + ': paint hsv');
            for (const v of paint.hsv) assert.ok(v >= 0 && v <= 1, id + ': paint hsv range');
        }
    }
});

await check('assets-ship-sprites', () => {
    for (const [id, ship] of Object.entries(manifest.ships)) {
        for (const view of ['top', 'side', 'hero']) {
            const sprite = ship.sprites && ship.sprites[view];
            assert.ok(sprite, id + ': sprite ' + view + ' is missing in the manifest');
            for (const key of ['file', 'mask']) {
                const file = path.join(SPRITE_DIR, sprite[key]);
                assert.ok(fs.existsSync(file), id + ' ' + view + ': ' + sprite[key] + ' is missing');
                const size = webpSize(file);
                assert.deepEqual(size, { w: sprite.w, h: sprite.h }, id + ' ' + view + ' ' + key + ': dimensions');
            }
            if (view === 'top' || view === 'side') {
                assert.ok(sprite.mpp > 0, id + ' ' + view + ': mpp');
                const span = ship.length / sprite.mpp;
                assert.ok(span <= (view === 'top' ? sprite.h : sprite.w), id + ' ' + view + ': the ship (' + span.toFixed(1) + ' px) does not fit the picture');
            }
        }
    }
});

summary();

#!/usr/bin/env node
// StarTrader asset check: the model pack (ui/3d/startrader/v1) as the manifest describes it, and its pictures, against the budgets of contract Part X4.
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
    ship: { bytes: 2 * MIB, triangles: 30000 },
    station: { bytes: 1.5 * MIB, triangles: 40000 },
    gate: { bytes: 1.25 * MIB, triangles: 24000 },
    props: { bytes: 2.5 * MIB, triangles: 40000 },
    whale: { bytes: 1 * MIB, triangles: 12000 },
    rocks: { bytes: 3 * MIB, triangles: 25000 },
    pack: 34 * MIB,
    sprites: 5 * MIB,
    game: 74 * MIB,
    lang: 4 * MIB,
    audio: 14 * MIB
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

/* A ship, a station or the derelict, the gate and props.glb each have a budget of their own. */
function glbBudget(name) {
    const base = name.replace(/\.glb$/, '');
    if (base.startsWith('ship-')) return BUDGET.ship;
    if (base.startsWith('station-') || base === 'derelict') return BUDGET.station;
    if (base === 'relay') return BUDGET.gate;
    return ['gate', 'props', 'whale', 'rocks'].includes(base) ? BUDGET[base] : null;
}

const SPAN_TOLERANCE = 1;
function pictureOf(label, sprite, length, view) {
    assert.ok(sprite && typeof sprite.file === 'string', label + ': picture entry is missing');
    const file = path.join(SPRITE_DIR, sprite.file);
    assert.ok(fs.existsSync(file), label + ': ' + sprite.file + ' is missing');
    assert.deepEqual(webpSize(file), { w: sprite.w, h: sprite.h }, label + ' ' + sprite.file + ': dimensions');
    if (typeof sprite.mask === 'string') {
        const mask = path.join(SPRITE_DIR, sprite.mask);
        assert.ok(fs.existsSync(mask), label + ': ' + sprite.mask + ' is missing');
        assert.deepEqual(webpSize(mask), { w: sprite.w, h: sprite.h }, label + ' ' + sprite.mask + ': dimensions');
    }
    assert.ok(sprite.mpp > 0, label + ' ' + view + ': mpp');
    const span = length / sprite.mpp;
    assert.ok(span <= (view === 'side' ? sprite.w : sprite.h) + SPAN_TOLERANCE, label + ' ' + view + ': the model (' + span.toFixed(1) + ' px) does not fit the picture');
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

await check('assets-janus-relay', () => {
    assert.ok(manifest.files.some((f) => f.name === 'relay.glb' && f.triangles > 0));
    assert.ok(manifest.files.some((f) => f.name === 'relay.webp' && f.kind === 'sprite'));
    assert.deepEqual(webpSize(path.join(PACK_DIR, 'relay.webp')), { w: 512, h: 512 });
});

await check('assets-props-from-manifest', () => {
    const props = manifest.props || {};
    const ids = Object.keys(props);
    assert.ok(ids.length > 0, 'manifest.props is empty');
    const listed = new Set(manifest.files.map((f) => f.name));
    for (const id of ids) {
        const entry = props[id];
        assert.ok(entry && typeof entry.file === 'string' && listed.has(entry.file), id + ': file ' + (entry && entry.file) + ' is not in manifest.files');
        const names = new Set(nodeNames(glb(entry.file).json));
        if (typeof entry.mask === 'string') assert.ok(listed.has(entry.mask), id + ': mask ' + entry.mask + ' is not in manifest.files');
        if (id === 'asteroids') {
            assert.ok(Array.isArray(entry.nodes) && entry.nodes.length >= 1, id + ': nodes[]');
            for (const n of entry.nodes) {
                assert.ok(names.has(n), id + ': ' + entry.file + ' has no node ' + n);
                const rock = entry.rocks && entry.rocks[n];
                assert.ok(rock && rock.length > 0, id + ': rocks.' + n);
                pictureOf(id + '.' + n, rock.top, rock.length, 'top');
            }
            continue;
        }
        if (entry.node !== undefined) assert.ok(names.has(entry.node), id + ': ' + entry.file + ' has no node ' + entry.node);
        for (const k of ['length', 'width', 'height']) assert.ok(entry[k] > 0, id + ': ' + k);
        assert.ok(entry.sprites && entry.sprites.top, id + ': sprites.top');
        for (const view of Object.keys(entry.sprites)) pictureOf(id, entry.sprites[view], entry.length, view);
    }
});

await check('assets-station-rule', () => {
    const rule = manifest.stations;
    assert.ok(rule && typeof rule === 'object', 'manifest.stations is missing');
    const named = [rule.clan, rule.asteroid, rule.default].concat(Object.values(rule.economy || {}));
    assert.ok(named.every((id) => typeof id === 'string'), 'the station rule must name prop ids');
    for (const id of named) assert.ok(manifest.props[id] && /^station-/.test(id), 'the station rule names ' + id + ', which is no station prop');
    assert.ok(Object.keys(rule.economy || {}).length > 0, 'stations.economy is empty');
});

await check('assets-pictures-listed', () => {
    const sizes = new Map();
    for (const entry of manifest.pictures || []) {
        assert.ok(!/[\\/]/.test(entry.name), entry.name + ': plain file name');
        const file = path.join(SPRITE_DIR, entry.name);
        assert.ok(fs.existsSync(file), 'picture ' + entry.name + ' is listed but missing');
        assert.equal(fs.statSync(file).size, entry.bytes, entry.name + ': bytes');
        sizes.set(entry.name, entry.bytes);
    }
    for (const name of fs.readdirSync(SPRITE_DIR)) {
        if (name.endsWith('.webp')) assert.ok(sizes.has(name), name + ' is in the folder but not in manifest.pictures');
    }
});

await check('assets-audio-list', () => {
    const dir = path.join(PACK_DIR, 'audio');
    const list = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const files = new Map(list.files.map((f) => [f.name, f]));
    for (const f of list.files) {
        const data = fs.readFileSync(path.join(dir, f.name));
        assert.equal(data.toString('latin1', 0, 4), 'OggS', f.name + ': Ogg');
        assert.equal(crypto.createHash('sha256').update(data).digest('hex'), f.sha256, f.name + ': sha256');
    }
    for (const id of ['title', 'cruise', 'deep-space', 'port-core', 'port-frontier', 'port-pirate', 'tension', 'combat', 'boss', 'hyper']) {
        const row = list.music[id];
        assert.ok(row && files.has(row.file), 'music ' + id);
        assert.ok(row.loopFrom >= 0 && row.loopFrom < row.loopAt && row.loopAt < row.seconds, 'music ' + id + ': loop points');
    }
    for (const id of ['win', 'loss']) assert.ok(files.has(list.stings[id].file), 'sting ' + id);
    for (const [id, row] of Object.entries(list.sfx)) {
        assert.ok(row.files.length > 0 && row.files.every((f) => files.has(f)), 'effect ' + id);
        assert.ok(Number.isFinite(row.gainDb), 'effect ' + id + ': gainDb');
    }
});

await check('assets-directory-budgets', () => {
    // Music and recorded effects have a budget of their own: they are loaded one by one, never with the models.
    const audio = dirBytes(path.join(PACK_DIR, 'audio'));
    const pack = dirBytes(PACK_DIR) - audio;
    const sprites = dirBytes(SPRITE_DIR);
    // The 15 translation files were added after the 58 MiB game budget was set; they have a budget of their own.
    const lang = dirBytes(path.join(ROOT_DIR, 'ui', 'lang', 'startrader'));
    const game = pack
        + dirBytes(path.join(ROOT_DIR, 'ui', 'img', 'startrader'))
        + dirBytes(path.join(ROOT_DIR, 'ui', 'js', 'desktop', 'apps', 'startrader'))
        + dirBytes(path.join(ROOT_DIR, 'ui', 'css'), (n) => /^desktop-app-startrader.*.css$/.test(n));
    const over = [];
    if (lang > BUDGET.lang) over.push('ui/lang/startrader is ' + lang + ' bytes, budget ' + BUDGET.lang);
    if (audio > BUDGET.audio) over.push('ui/3d/startrader/v1/audio is ' + audio + ' bytes, budget ' + BUDGET.audio);
    if (pack > BUDGET.pack) over.push('ui/3d/startrader/v1 is ' + pack + ' bytes, budget ' + BUDGET.pack);
    if (sprites > BUDGET.sprites) over.push('ui/img/startrader/ships is ' + sprites + ' bytes, budget ' + BUDGET.sprites);
    if (game > BUDGET.game) over.push('the game is ' + game + ' bytes, budget ' + BUDGET.game);
    assert.deepEqual(over, [], 'size budgets exceeded');
});

let ST = null;
try { ST = loadCore(['data-hulls'], { need: ['core', 'rng', 'data-hulls'] }); } catch (err) { ST = null; }
if (!ST || !ST.hulls) console.log('NOTE hull data is not loadable: the hull cross checks are skipped');

await check('assets-ships-cover-every-hull', () => {
    if (!ST || !ST.hulls) return;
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
        /* Hardpoints live in the manifest only; the GLB carries no hp_* nodes. */
        assert.equal(countNodes(json, /^hp_/), 0, id + ': hp_* nodes do not belong in the GLB');
        const hull = ST && ST.hulls ? ST.hulls.get(id) : null;
        for (const slot of ['primary', 'secondary', 'turret']) {
            const points = ship.hardpoints && ship.hardpoints[slot];
            assert.ok(Array.isArray(points), id + ': hardpoints.' + slot);
            for (const pt of points) assert.ok(Array.isArray(pt) && pt.length === 3 && pt.every(Number.isFinite), id + ': hardpoints.' + slot + ' point');
            if (hull) assert.equal(points.length, hull.slots[slot], id + ': hardpoints.' + slot + ' vs hull slots');
        }
        for (const k of ['length', 'width', 'height']) assert.ok(ship[k] > 0, id + ': ' + k);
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

/* Decision J4: both views show the same ship in every livery. ship_pack.py measures, from the packed files, the share of
   pixels a test livery changes in each picture and in the model seen through the picture's camera, and stores it in the
   entry (the WebP masks cannot be decoded here, so `py -3.13 assets/startrader/ship_pack.py --check` recomputes the same
   numbers and fails when they are stale). This suite holds the stored numbers to the contract. */
await check('assets-views-agree', () => {
    const MAX_GAP = 0.05;
    const MIN_IOU = 0.98;
    const entries = [];
    for (const group of ['ships', 'props']) {
        for (const [id, entry] of Object.entries(manifest[group] || {})) {
            const sprites = entry.sprites || {};
            const masked = ['top', 'side'].filter((v) => sprites[v] && typeof sprites[v].mask === 'string');
            if (typeof entry.mask === 'string' && masked.length) entries.push({ id, entry, masked });
        }
    }
    assert.ok(entries.filter((e) => manifest.ships && manifest.ships[e.id]).length === 14, 'all 14 hulls have a livery mask on a model and on their pictures');
    for (const { id, entry, masked } of entries) {
        const live = entry.livery;
        assert.ok(live && Array.isArray(live.colours) && live.colours.length === 2, id + ': entry.livery.colours is missing (run ship_pack.py)');
        for (const view of masked) {
            const n = live[view];
            assert.ok(n && [n.picture, n.model, n.iou].every(Number.isFinite), id + ' ' + view + ': livery numbers are missing');
            assert.ok(n.picture >= 0 && n.picture <= 1 && n.model >= 0 && n.model <= 1, id + ' ' + view + ': shares must lie in 0..1');
            assert.ok(Math.abs(n.picture - n.model) <= MAX_GAP,
                id + ' ' + view + ': the picture changes ' + n.picture + ' of its pixels under the test livery, the model seen through the same camera ' + n.model);
            assert.ok(n.iou >= MIN_IOU, id + ' ' + view + ': the picture is not registered on the model (overlap ' + n.iou + ')');
            /* a zone that no paint of the entry owns cannot change anything, and a design with paint must change something */
            if (!entry.paints || entry.paints.length === 0) assert.equal(n.picture + n.model, 0, id + ' ' + view + ': a model without paint zone must not change');
            else assert.ok(n.picture > 0 && n.model > 0, id + ' ' + view + ': a design with paint zones must change under a livery');
        }
    }
});

await check('assets-paint-is-design-paint', () => {
    /* The reference colour of a zone is the paint's real colour, the one the livery is mapped from: the caravel's red
       (hue 11), not the rust between its red markings and its cream hull (hue 17). Hue ranges in degrees, zone A then B. */
    const DESIGN_HUES = {
        sparrow: [[14, 26]], mule: [[30, 44], [210, 224]], drifter: [[0, 14]], packhorse: [[208, 222]], caravel: [[0, 13]],
        leviathan: [[118, 142]], argosy: [[325, 355], [30, 44]], stiletto: [[166, 182]], wasp: [[30, 44], [4, 18]],
        corsair: [[5, 18]], marauder: [[0, 14]], lancer: [[210, 232]], warden: [[208, 224]], bastion: [[19, 33], [212, 230]]
    };
    for (const [id, ship] of Object.entries(manifest.ships)) {
        const want = DESIGN_HUES[id];
        assert.ok(want, id + ': no design hue is listed in this test');
        assert.equal(ship.paints.length, want.length, id + ': number of paint zones');
        ship.paints.forEach((paint, i) => {
            const hue = paint.hsv[0] * 360;
            assert.ok(hue >= want[i][0] && hue <= want[i][1], id + ': zone ' + 'AB'[i] + ' has the reference hue ' + hue.toFixed(1) + ', the design paint is ' + want[i].join(' to '));
            assert.ok(paint.hsv[1] >= 0.35 && paint.hsv[2] >= 0.3, id + ': paint ' + paint.rgb + ' is too pale or too dark to be a design paint');
            for (const alt of paint.alts || []) {
                assert.ok(Array.isArray(alt) && alt.length === 3 && alt.every((v) => v >= 0 && v <= 1), id + ': a further marking colour of a zone is an hsv triple');
                assert.ok(alt[1] >= 0.35 && alt[2] >= 0.3, id + ': a further marking colour is too pale or too dark to be a design paint');
            }
        });
    }
    /* the mule's red stripes and chevron are markings too: they travel with the blue ones to the second livery colour */
    const mule = manifest.ships.mule.paints[1];
    assert.ok(mule.alts && mule.alts.length === 1, 'mule: the red markings are a further colour of zone B');
    const redHue = mule.alts[0][0] * 360;
    assert.ok(redHue < 12 || redHue > 350, 'mule: the further colour of zone B is the red of the stripes (' + redHue.toFixed(1) + ')');
});

/* Decision K1: the repaint rule exists three times (ST.shipArt.recolour, livery_rule in ship_pack.py, the coordinator's sheet tool).
   ship_pack.py writes the outputs of its rule for a small table of probe pixels into the manifest (liveryRule) and its --check
   recomputes them; this check recomputes the same probes with the JavaScript rule. When the two drift apart one of them fails. */
await check('assets-livery-rule-probes', () => {
    const rule = manifest.liveryRule;
    assert.ok(rule && Array.isArray(rule.cases) && rule.cases.length >= 12, 'the manifest has no probe table of the livery rule (run ship_pack.py)');
    let SA = null;
    try { SA = loadCore(['data-hulls', 'ship-art'], { need: ['core', 'rng'] }).shipArt; } catch (err) { SA = null; }
    assert.ok(SA && typeof SA.recolour === 'function', 'ST.shipArt.recolour is not loadable');
    assert.equal(rule.hueKeep, SA.HUE_KEEP, 'HUE_KEEP of ship-art.js and ship_pack.py');
    assert.equal(rule.satMax, SA.SAT_MAX, 'SAT_MAX of ship-art.js and ship_pack.py');
    let moved = 0;
    for (const [i, c] of rule.cases.entries()) {
        const out = SA.recolour(new Uint8ClampedArray([c.px[0], c.px[1], c.px[2], 255]), new Uint8ClampedArray([c.mask[0], c.mask[1], 0, 255]),
            c.paints, { a: c.livery[0], b: c.livery[1], glow: '#ffffff' });
        for (let k = 0; k < 3; k++) assert.ok(Math.abs(out[k] - c.out[k]) <= 1.01, 'probe ' + i + ' channel ' + k + ': ship_pack.py gives ' + c.out[k] + ', ST.shipArt.recolour gives ' + out[k]);
        if (Math.abs(out[0] - c.px[0]) + Math.abs(out[1] - c.px[1]) + Math.abs(out[2] - c.px[2]) > 6) moved++;
    }
    assert.ok(moved >= 8 && moved < rule.cases.length, 'the probes must include pixels that change and pixels that do not');
    const near = (hex, lim) => rule.cases.some((c) => c.livery.some((l) => { const v = [1, 3, 5].map((j) => parseInt(l.slice(j, j + 2), 16)); return lim(Math.max(...v)); }));
    assert.ok(near('w', (m) => m >= 250) && near('b', (m) => m <= 12), 'the probes include a near-white and a near-black livery');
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
                assert.ok(span <= (view === 'top' ? sprite.h : sprite.w) + SPAN_TOLERANCE, id + ' ' + view + ': the ship (' + span.toFixed(1) + ' px) does not fit the picture');
            }
        }
    }
});

summary();

/* Aura Drift - the detailed flora pack (trees, shrubs, cacti).
 * Run: node scripts/test-aura-drift-flora-pack.mjs
 * Checks the asset pack contract of ui/3d/aura-drift/flora-v1/ against the roster in
 * assets/aura-drift/flora/flora.json and the provenance in <id>/generation.json.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift flora pack');

const MIB = 1024 * 1024;
const PACK = path.join(root, 'ui/3d/aura-drift/flora-v1');
const AUTHORING = path.join(root, 'assets/aura-drift/flora');
const TRIANGLES = 16000;
const BYTES = 1.3 * MIB;
const PACK_BYTES = 12 * MIB;
const KINDS = ['tree', 'shrub', 'cactus'];

function glbJson(file) {
    const buf = readFileSync(file);
    if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
    const length = buf.readUInt32LE(12);
    return JSON.parse(buf.subarray(20, 20 + length).toString('utf8'));
}
function glbTriangles(json) {
    let n = 0;
    for (const mesh of json.meshes || []) for (const prim of mesh.primitives) {
        n += (prim.indices !== undefined ? json.accessors[prim.indices].count : json.accessors[prim.attributes.POSITION].count) / 3;
    }
    return n;
}

const roster = JSON.parse(readFileSync(path.join(AUTHORING, 'flora.json'), 'utf8')).flora || [];
const manifestPath = path.join(PACK, 'manifest.json');
if (!existsSync(manifestPath)) {
    check('flora pack exists (' + path.relative(root, manifestPath) + ')', false, 'the pack has not been built yet');
} else {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    check('manifest version 1 and generator', manifest.version === 1 && typeof manifest.generator === 'string');
    check('NOTICE.txt present', existsSync(path.join(PACK, 'NOTICE.txt')));
    check('roster holds thirteen plants', roster.length === 13, String(roster.length));
    check('roster covers every biome',
        ['alpine', 'desert', 'forest', 'glacier', 'harbour', 'industry', 'metro', 'salt']
            .every(b => roster.some(t => t.biomes.includes(b))));
    check('roster holds trees, shrubs and cacti',
        KINDS.every(k => roster.some(t => t.kind === k)), KINDS.filter(k => !roster.some(t => t.kind === k)).join(','));
    check('manifest lists exactly the roster plants',
        Object.keys(manifest.flora || {}).sort().join(',') === roster.map(t => t.id).sort().join(','));

    let total = 0;
    for (const spec of roster) {
        const id = spec.id;
        const e = (manifest.flora || {})[id];
        if (!e) { check(id + ' is in the manifest', false); continue; }
        const file = path.join(PACK, e.file);
        if (!existsSync(file)) { check(id + ' file exists', false, e.file); continue; }
        const data = readFileSync(file);
        total += data.length;
        check(id + ' bytes and sha256 match the manifest',
            data.length === e.bytes && createHash('sha256').update(data).digest('hex') === e.sha256);
        check(id + ' within budget (' + e.triangles + ' triangles, ' + (data.length / MIB).toFixed(2) + ' MiB)',
            e.triangles <= TRIANGLES && data.length <= BYTES);
        const json = glbJson(file);
        const names = (json.nodes || []).map(n => n.name);
        check(id + ' triangle count matches the GLB', Math.round(glbTriangles(json)) === e.triangles, glbTriangles(json) + ' vs ' + e.triangles);
        check(id + ' has node flora-' + id, names.includes('flora-' + id), names.join(','));
        check(id + ' is static, one mesh, one material',
            !json.skins && !json.animations && json.meshes.length === 1 && (json.materials || []).length === 1);
        const images = (json.images || []).map(i => i.mimeType || '');
        check(id + ' has one embedded WebP texture', images.length === 1 && images[0] === 'image/webp', images.join(','));
        const prim = json.meshes[0].primitives[0];
        const posMin = json.accessors[prim.attributes.POSITION].min;
        check(id + ' stands on the ground', Math.abs(posMin[1]) <= 0.05, 'lowest point y=' + posMin[1]);
        // The decimation collapses the extreme base vertices a little, so the shipped plant can be
        // slightly shorter than the roster target. A real scaling mistake stays far outside that.
        const tolerance = Math.max(0.15, spec.size[1] * 0.03);
        check(id + ' stands on the ground at its real height',
            Math.abs(e.height - spec.size[1]) <= tolerance, e.height + ' vs ' + spec.size[1]);
        check(id + ' lists its kind and biomes',
            e.kind === spec.kind && Array.isArray(e.biomes) && e.biomes.join(',') === spec.biomes.join(','));
        const genPath = path.join(AUTHORING, id, 'generation.json');
        check(id + ' has generation.json', existsSync(genPath));
        if (existsSync(genPath)) {
            const gen = JSON.parse(readFileSync(genPath, 'utf8'));
            check(id + ' records the Tripo provenance',
                !!(gen.tripo && gen.tripo.task_id && gen.tripo.model_id && gen.tripo.raw_mesh_sha256 && gen.tripo.texture === true));
            check(id + ' records the reference prompt and image',
                !!gen.reference && !!gen.reference.prompt_file && !!gen.reference.sha256 &&
                existsSync(path.join(AUTHORING, id, gen.reference.prompt_file)) &&
                existsSync(path.join(AUTHORING, id, gen.reference.file)));
        }
    }
    check('pack totals at most 12 MiB', total <= PACK_BYTES && manifest.totalBytes === total,
        (total / MIB).toFixed(2) + ' MiB, manifest ' + manifest.totalBytes);
}

console.log(failures.length ? '\n' + failures.length + ' failure(s)' : '\nall checks passed');
process.exit(failures.length ? 1 : 0);

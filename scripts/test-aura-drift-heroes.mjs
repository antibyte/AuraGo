/* Aura Drift - the textured hero props: the pack matches its manifest and the runtime roster, and the
 * placements on all eight tracks keep clear of the road, are deterministic and stay in budget.
 * Run: node scripts/test-aura-drift-heroes.mjs
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = ['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks', 'flora', 'flora-pack', 'heroes'];
const AD = loadSim(MODULES);
let failed = 0;
function check(name, ok, detail) {
    if (ok) console.log('  ok  ' + name);
    else { failed++; console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift hero props');

const roster = JSON.parse(readFileSync(path.join(root, 'assets/aura-drift/heroes/heroes.json'), 'utf8')).heroes;
const dir = path.join(root, 'ui/3d/aura-drift/heroes-v1');
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
let total = 0;
const wrong = [];
for (const spec of roster) {
    const entry = manifest.heroes[spec.id], prop = AD.HERO_PACK.props[spec.id];
    if (!entry || !prop) { wrong.push(spec.id + ' missing'); continue; }
    const data = readFileSync(path.join(dir, entry.file));
    total += data.length;
    if (data.length !== entry.bytes || createHash('sha256').update(data).digest('hex') !== entry.sha256) wrong.push(spec.id + ' file differs from the manifest');
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString('utf8'));
    for (const lod of [0, 1]) if (!gltf.nodes.some(n => n.name === `hero-${spec.id}-lod${lod}`)) wrong.push(spec.id + ' level ' + lod);
    if (entry.triangles[0] > 9000 || entry.triangles[1] > 1500) wrong.push(spec.id + ' triangles ' + entry.triangles);
    if (Math.abs(prop.height - entry.height) > 0.05 || Math.abs(prop.radius - entry.radius) > 0.1) wrong.push(spec.id + ' runtime size');
    const generation = JSON.parse(readFileSync(path.join(root, 'assets/aura-drift/heroes', spec.id, 'generation.json'), 'utf8'));
    const reference = readFileSync(path.join(root, 'assets/aura-drift/heroes', spec.id, 'reference.png'));
    if (generation.reference.sha256 !== createHash('sha256').update(reference).digest('hex')) wrong.push(spec.id + ' reference hash');
}
check('the eight models match manifest, runtime roster and provenance', roster.length === 8 && wrong.length === 0, wrong.join('; '));
check('the pack stays at or below 5 MB', total === manifest.totalBytes && total <= 5 * 1024 * 1024, String(total));

const second = loadSim(MODULES);
const withHeroes = ['alpine', 'desert', 'forest', 'glacier', 'industry', 'salt'];
for (const meta of AD.TRACKS) {
    const track = AD.buildTrack(meta), list = AD.heroPlacements(track);
    if (!withHeroes.includes(track.biomeId)) { check(meta.id + ' has no hero props', list.length === 0); continue; }
    let near = Infinity;
    for (const p of list) near = Math.min(near, AD.roadClearance(track, p.x, p.y) - p.r);
    check(`${meta.id} places ${list.length} props clear of the road`, list.length >= 8 && list.length <= 60 && near >= 1.9, `closest edge ${near.toFixed(1)} m`);
    const again = second.heroPlacements(second.buildTrack(second.TRACKS.find(t => t.id === meta.id)));
    check(meta.id + ' is deterministic', JSON.stringify(again) === JSON.stringify(list));
    const spec = AD.floraPackPlacements(track).filter(f => list.some(p => Math.hypot(p.x - f.x, p.y - f.y) < p.r));
    check(meta.id + ' keeps the flora out of the props', spec.length === 0, spec.length + ' plants');
}

for (const tier of ['low', 'medium', 'high', 'ultra']) {
    const glq = AD.QUALITY[tier].gl, budget = AD.heroBudget(glq);
    const worst = budget.near * 9000 * (budget.shadows ? 2 : 1) + budget.far * 1500;
    check(`${tier} budget stays small (${worst} triangles at most)`, worst <= glq.triangles * 0.2);
}

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');

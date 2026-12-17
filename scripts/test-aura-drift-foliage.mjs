/* Aura Drift - card trees, the far treeline, Metropolis towers and the street plan (pure parts, no WebGL).
 * Run: node scripts/test-aura-drift-foliage.mjs
 */
import { loadSim } from './aura-drift-sim-loader.mjs';

const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks', 'flora', 'foliage', 'city']);
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}
console.log('Aura Drift foliage and city');

const tracks = AD.TRACKS.map(m => AD.buildTrack(m));
const byBiome = id => tracks.find(t => t.biomeId === id);

/* ---- card trees ---------------------------------------------------------------------------------- */
for (const name of Object.keys(AD.foliage.NAMES)) {
    const spec = AD.foliage.NAMES[name];
    for (let v = 0; v < 3; v++) {
        const t = AD.foliage.treeSpec(name, v), b = t.builder;
        check(name + ' variant ' + v + ' has 200 to 420 triangles', t.triangles >= 200 && t.triangles <= 420, String(t.triangles));
        let top = 0, reach = 0, finite = true;
        for (let i = 0; i < b.pos.length; i += 3) { top = Math.max(top, b.pos[i + 1]); reach = Math.max(reach, Math.hypot(b.pos[i], b.pos[i + 2])); finite = finite && [b.pos[i], b.pos[i + 1], b.pos[i + 2]].every(Number.isFinite); }
        check(name + ' variant ' + v + ' stands on the ground at about the height and radius of the kit tree', finite && top > spec.h * 0.85 && top < spec.h * 1.15 && reach < spec.r * 1.6 && b.pos.filter((x, i) => i % 3 === 1).every(y => y >= -0.3),
            'top ' + top.toFixed(2) + ', reach ' + reach.toFixed(2));
        check(name + ' variant ' + v + ' has bark and leaf cards', b.bark.some(x => x === 1) && b.bark.some(x => x === 0));
    }
}
check('the same tree twice is identical', JSON.stringify(AD.foliage.treeSpec('oak', 1).builder.pos) === JSON.stringify(AD.foliage.treeSpec('oak', 1).builder.pos));
const p = { x: 10, y: 20, tint: 0.9 };
check('autumn crowns follow the forest tint, the other biomes stay green', AD.foliage.variantOf('oak', p, 'forest') === 2 && AD.foliage.variantOf('oak', p, 'alpine') < 2 && AD.foliage.variantOf('pine_a', p, 'alpine') < 2);

/* ---- treeline ------------------------------------------------------------------------------------- */
for (const id of ['alpine', 'glacier', 'forest']) {
    const track = byBiome(id), spec = AD.foliage.TREELINE[id];
    const view = AD.pointAt(track, track.length * 0.3);
    let n = 0, bad = 0, road = 0;
    const a = [];
    for (const c of AD.foliage.treelineCells({ x: view.x, y: view.y }, 360)) {
        const d = AD.foliage.treelineCell(track, id, c.cx, c.cy, { cell: 8 });
        for (let i = 0; i < d.length; i += 7) {
            n++;
            const smp = AD.sampleTrack(track, d[i], d[i + 1]);
            if (Math.hypot(d[i] - smp.x, d[i + 1] - smp.y) - smp.halfWidth < spec.from - 7) road++;
            if (![0, 1, 2, 3, 4, 5, 6].every(k => Number.isFinite(d[i + k])) || d[i + 6] < 0) bad++;
            if (Math.abs(d[i + 2] - AD.terrainMeshHeight(track, id, d[i], d[i + 1], 8) + 0.35) > 2e-3) bad++;
        }
        if (a.length < 3) a.push(Array.from(d.slice(0, 7)).join());
        const again = AD.foliage.treelineCell(track, id, c.cx, c.cy, { cell: 8 });
        if (again !== d) bad++;
    }
    check(id + ' has a treeline of a few hundred trees within 360 m', n >= 60 && n <= 9000, String(n));
    check(id + ' trees stand on the terrain and never near the road', bad === 0 && road === 0, 'bad ' + bad + ', road ' + road);
}
check('other biomes have no treeline', AD.foliage.treelineCell(byBiome('desert'), 'desert', 3, 3, {}).length === 0);

/* ---- towers --------------------------------------------------------------------------------------- */
for (const name of Object.keys(AD.city.NAMES)) {
    const meta = { skyscraper_a: [7.75, 61.25], skyscraper_b: [10, 57.2], skyscraper_c: [7.483, 58.54] }[name];
    for (let v = 0; v < AD.city.NAMES[name].variants.length; v++) {
        const t = AD.city.towerSpec(name, v), b = t.builder;
        check(name + ' variant ' + v + ' (' + t.shape + ') keeps the footprint and height of the kit tower', t.radius > meta[0] * 0.6 && t.radius < meta[0] * 1.5 && t.height > meta[1] * 0.85 && t.height < meta[1] * 1.7,
            'radius ' + t.radius.toFixed(1) + ' / ' + meta[0] + ', height ' + t.height.toFixed(1) + ' / ' + meta[1]);
        check(name + ' variant ' + v + ' stays within 120 to 900 triangles', t.triangles >= 120 && t.triangles <= 900, String(t.triangles));
        /* facade walls carry real metres: u within a wall is its length, v is the height above the podium or the ground */
        let walls = 0, ok = true;
        for (let i = 0; i < b.mode.length; i++) if (b.mode[i] === 0) { walls++; if (!(b.fac[i * 4 + 1] >= -1e-6) || !Number.isFinite(b.fac[i * 4])) ok = false; }
        check(name + ' variant ' + v + ' has facade walls with metric uv and a shop podium', ok && walls >= 16 && b.mode.some(m => m === 3) && b.mode.some(m => m === 4));
        const ids = new Set(b.idx);
        check(name + ' variant ' + v + ' indexes only existing vertices', Math.max(...b.idx) < b.pos.length / 3 && ids.size > 20);
    }
}

/* ---- street plan ------------------------------------------------------------------------------------ */
{
    const track = byBiome('metro'), plan = AD.city.streetPlan(track, AD.scatterProps(track, 'metro', {}));
    check('the street plan holds light strings and holograms', plan.strings.length >= 8 && plan.holos.length >= 8, plan.strings.length + ' strings, ' + plan.holos.length + ' holograms');
    const gantry = AD.furnitureProps(track).find(o => o.name === 'gantry');
    const wrapD = (a, b) => { const d = Math.abs(a - b) % track.length; return Math.min(d, track.length - d); };
    check('no string crosses the start gantry', !gantry || plan.strings.every(s => wrapD(s.s, gantry.s || 0) > 40));
    check('holograms hang beside the road, not on it', plan.holos.every(h => { const smp = AD.sampleTrack(track, h.x, h.y); return Math.hypot(h.x - smp.x, h.y - smp.y) > smp.halfWidth + 8; }));
    check('the plan is deterministic', JSON.stringify(plan) === JSON.stringify(AD.city.streetPlan(track, AD.scatterProps(track, 'metro', {}))));
}

if (failures.length) {
    console.log('\n' + failures.length + ' check(s) failed');
    process.exit(1);
}
console.log('\nAll foliage and city checks passed');

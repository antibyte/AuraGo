/* Aura Drift - track layout, validation, streaming data and surface checks.
 * Run: node scripts/test-aura-drift-tracks.mjs
 */
import { loadSim } from './aura-drift-sim-loader.mjs';

const AD = loadSim(['scenery']);
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' — ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' — ' + detail : '')); }
}

console.log('Aura Drift tracks');
const built = [];
for (const manifest of AD.TRACKS) {
    const track = AD.buildTrack(manifest);
    const validation = AD.validateTrack(track);
    built.push(track);
    check(manifest.id + ' passes the drivability validator', validation.ok, validation.reasons.join('; '));
    check(manifest.id + ' is a large track', track.length > 1500, 'length=' + Math.round(track.length));
    check(manifest.id + ' has twelve checkpoints', track.gates.length === 12);
    const sample = AD.sampleTrack(track, track.samples[0].x, track.samples[0].y);
    check(manifest.id + ' centreline sample resolves', Math.abs(sample.offset) < 2, 'offset=' + sample.offset.toFixed(2));
    const point = AD.pointAt(track, track.length * 0.37);
    const roundTrip = AD.sampleTrack(track, point.x, point.y);
    check(manifest.id + ' spline lookup round-trips', Math.abs(roundTrip.s - track.length * 0.37) < 12,
        'delta=' + Math.abs(roundTrip.s - track.length * 0.37).toFixed(2));
    const props = AD.chunkProps(track, 1, 1);
    check(manifest.id + ' chunk props avoid the road', props.every(p => {
        const s = AD.sampleTrack(track, p.x, p.y);
        return Math.abs(s.offset) >= s.halfWidth + 7;
    }));
}

const signatures = built.map(t => t.points.map(p => Math.round(p[0]) + ':' + Math.round(p[1])).join('|'));
check('every layout is genuinely distinct', new Set(signatures).size === AD.TRACKS.length);
const widths = built.map(t => t.width);
check('tracks differ in width', new Set(widths).size >= 4, widths.join(','));
/* The base surface is dry on most tracks now; the character comes from the zones (wet quays, mud, snow, ice). */
const baseSurfaces = built.map(t => [t.biome.base].concat(t.zones.map(z => z.type)).filter((x, i, a) => a.indexOf(x) === i).sort().join('+'));
check('tracks differ in grip profile', new Set(baseSurfaces).size >= 4, baseSurfaces.join(','));

/* Drift zones are derived from the geometry: they must sit inside the lap
   and they must exist on every layout, otherwise the style score has no
   corner rewards. */
let zoneOk = true, zoneReasons = [];
for (const track of built) {
    if (!track.driftZones.length) { zoneOk = false; zoneReasons.push(track.id + ': none'); continue; }
    for (const zone of track.driftZones) {
        if (zone.from < 0 || zone.to > track.length || zone.to < zone.from) {
            zoneOk = false; zoneReasons.push(track.id + ': ' + zone.from.toFixed(0) + '-' + zone.to.toFixed(0));
        }
    }
}
check('every layout has drift zones inside the lap', zoneOk, zoneReasons.slice(0, 3).join(' | '));

// A straight makes the countdown distances exact; the following short gap must stay clear.
const strip = {
    length: 300, driftZones: [{ from: 100, to: 143 }, { from: 154, to: 180 }],
    samples: [0, 100, 200, 299].map(s => ({ s, x: s, y: 0, tx: 1, ty: 0, nx: 0, ny: 1, halfWidth: 10 }))
};
const approach = [];
AD.driftZonePaint(strip, (shade, points) => {
    if (shade === '#ac78e6' && AD.driftZoneAt(strip, points[0][0]) === 1) approach.push(points[0][0]);
});
check('three, two and one approach stripes precede a bonus corner', approach.length === 6 &&
    [52, 54.6, 57.2, 68, 70.6, 84].every((s, i) => Math.abs(s - approach[i]) < .001));
for (const t of [...built, AD.buildTrack(AD.dailyTrack(7919))]) {
    let valid = true, count = 0;
    AD.driftZonePaint(t, (_, points) => {
        count++;
        for (const [x,y] of points) {
            const road = AD.sampleTrack(t, x, y), edge = road.halfWidth - Math.abs(road.offset);
            valid &&= Number.isFinite(edge) && edge > 0 && edge < 5;
        }
    });
    check(t.id + ' keeps drift paint on the outer strip of asphalt', valid && count > 0);
}

let sectorOk = true, sectorReasons = [];
for (const track of built) {
    if (!track.sectors || track.sectors.length !== 2) { sectorOk = false; sectorReasons.push(track.id + ': splits'); continue; }
    if (track.sectors[1] <= track.sectors[0]) { sectorOk = false; sectorReasons.push(track.id + ': order'); }
}
check('every layout is split into three sectors', sectorOk, sectorReasons.slice(0, 3).join(' | '));

let dailyOk = true, dailyReasons = [];
for (let seed = 1; seed <= 20; seed++) {
    const manifest = AD.dailyTrack(seed * 7919);
    const track = AD.buildTrack(manifest, manifest.seed);
    const result = AD.validateTrack(track);
    if (!result.ok) { dailyOk = false; dailyReasons.push(seed + ': ' + result.reasons.join('; ')); }
}
check('twenty generated daily routes are drivable', dailyOk, dailyReasons.slice(0, 3).join(' | '));

let dailyWindows = [];
for (let seed = 1; seed <= 20; seed++) {
    const manifest = AD.dailyTrack(seed * 7919);
    const track = AD.buildTrack(manifest, manifest.seed);
    if (!AD.straightWindows(track, 330).length) dailyWindows.push(seed);
}
check('twenty generated daily routes have a straight window', dailyWindows.length === 0, dailyWindows.join(','));

/* Crates sit in six rows of three, and every layout has straights long
   enough for ramps and pads (T1.3 places them on these windows). */
let crateOk = true, windowReasons = [];
for (const track of built) {
    const rows = new Set(track.pads.map(p => p.row));
    if (track.pads.length !== 18 || rows.size !== 6) crateOk = false;
}
check('every layout has 18 crates in 6 rows', crateOk);
for (const track of built) {
    if (!AD.straightWindows(track, 330).length) windowReasons.push(track.id);
}
check('every authored track has a straight window of 330 m', windowReasons.length === 0, windowReasons.join(','));
check('curvature is stored per sample', built.every(t => Object.prototype.toString.call(t.curvature) === '[object Float32Array]' && t.curvature.length === t.samples.length));

const wetZone = built[2].zones.find(z => z.type === 'wet');
const wet = AD.surfaceAt(built[2], wetZone ? (wetZone.from + wetZone.to) / 2 * built[2].length : 0, 0, { halfWidth: 10 });
check('harbour has a low-grip wet stretch', !!wetZone && wet.grip < 0.8 && wetZone.to - wetZone.from <= 0.25, 'grip=' + wet.grip);
const runoff = AD.surfaceAt(built[0], 0, 40, { halfWidth: 11 });
check('runoff swaps to the biome surface', runoff.type === 'gravel', 'type=' + runoff.type);

/* Hilly tracks and steep crests */
const hillyIds = new Set(['alpenpass', 'wuesten-canyon', 'wald-rallye', 'gletscherpass', 'industrie-ring']);
for (const track of built) {
    const startZ = track.samples[0] ? (track.samples[0].z || 0) : 0;
    check(track.id + ' keeps the start/finish line flat', Math.abs(startZ) < 1e-3, 'z0=' + startZ);
    if (hillyIds.has(track.id)) {
        const pt = AD.pointAt(track, track.hills[0].center);
        const sm = AD.sampleTrack(track, pt.x, pt.y);
        check(track.id + ' has hilly elevation with at least one steep jump crest',
            track.hills.length >= 2 && track.maxZ >= 8 && track.hills.some(h => h.steep) && track.samples.some(s => (s.curveZ || 0) < -0.0045),
            'maxZ=' + (track.maxZ || 0).toFixed(2));
        check(track.id + ' pointAt and sampleTrack agree on hill elevation',
            Math.abs((pt.z || 0) - (sm.z || 0)) < 0.25, 'pt=' + (pt.z || 0).toFixed(2) + ' sm=' + (sm.z || 0).toFixed(2));
    } else {
        check(track.id + ' stays flat', track.hills.length === 0 && track.maxZ === 0, 'maxZ=' + track.maxZ);
    }
}

if (failures.length) {
    console.error('\n' + failures.length + ' track check(s) failed');
    process.exit(1);
}
console.log('\nAll track checks passed.');

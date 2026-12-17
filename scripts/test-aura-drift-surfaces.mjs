// Checks the photographic surface pack ui/3d/aura-drift/surfaces-v1: manifest, files, sizes, the atlas rectangles
// of AD.surfaces.atlas() and that the stand-in table of aura-drift-ground.js still matches the manifest.
import { readFileSync, statSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'ui', '3d', 'aura-drift', 'surfaces-v1');
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.error('FAIL ' + msg); } };

const SETS = ['grass', 'forest', 'gravel', 'sand', 'sandstone', 'cliff', 'snow', 'salt', 'asphalt', 'paving', 'cinder'];
check(manifest.version === 1, 'manifest version 1');
let bytes = 0;
for (const name of SETS) {
    const e = manifest.surfaces[name];
    check(!!e, name + ' is in the manifest');
    if (!e) continue;
    check(e.map === name + '.webp' && e.nr === name + '-n.webp', name + ' file names');
    for (const f of [e.map, e.nr]) {
        const p = path.join(dir, f);
        check(existsSync(p), f + ' exists');
        if (existsSync(p)) { const b = statSync(p).size; bytes += b; check(b > 20000 && b < 1500000, f + ' size ' + b); }
    }
    check(e.metres >= 1 && e.metres <= 20, name + ' metres');
    check(e.mean.length === 3 && e.mean.every(v => v > 0 && v < 1), name + ' mean colour');
}
check(bytes < 12 * 1048576, 'ground sets stay below 12 MiB, got ' + bytes);

/* the atlases */
for (const [name, a] of Object.entries(manifest.atlases || {})) {
    check(existsSync(path.join(dir, a.map)), name + ' atlas file');
    for (const c of a.cells) check(c.x >= 0 && c.y >= 0 && c.x + c.w <= a.width && c.y + c.h <= a.height && Math.abs(c.aspect - c.w / c.h) < 0.01, name + ':' + c.name + ' cell inside atlas');
}

/* loader and ground modules in a bare context: the stand-in table and the atlas maths */
const sandbox = { window: {}, console };
vm.createContext(sandbox);
for (const f of ['core', 'surfaces', 'ground']) vm.runInContext(readFileSync(path.join(root, 'ui/js/desktop/apps/aura-drift-' + f + '.js'), 'utf8'), sandbox, { filename: f });
const AD = sandbox.window.AuraDriftCore;
const fb = AD.groundDetail.fallback;
for (const name of SETS) {
    const e = manifest.surfaces[name], f = fb[name];
    check(!!f && f[0] === e.metres && e.mean.every((v, i) => Math.abs(v - f[i + 1]) < 1e-4), 'stand-in table matches the manifest for ' + name);
}
check(AD.surfaces.files(['grass', 'cliff']).join() === 'grass.webp,grass-n.webp,cliff.webp,cliff-n.webp', 'files() lists albedo and normal sets');
check(AD.surfaces.meta('grass') === null && AD.surfaces.atlas('plants') === null, 'no manifest, no meta');
if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('aura-drift surfaces ok: ' + SETS.length + ' sets, ' + Math.round(bytes / 1024) + ' KiB');

/* Aura Drift - the picture pack is complete and unchanged.
 *
 * Every driver has a calm and an angry portrait, every weapon a cell in the icon sheet, the files
 * match the sizes and SHA-256 values of the manifest, the pack stays small and every raw picture
 * the builder reads is pinned. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACK = join(ROOT, 'ui', '3d', 'aura-drift', 'pictures-v1');
const MAX_BYTES = 2 * 1024 * 1024;

globalThis.window = globalThis;
for (const file of ['core', 'weapons']) {
    (0, eval)(readFileSync(join(ROOT, 'ui', 'js', 'desktop', 'apps', 'aura-drift-' + file + '.js'), 'utf8'));
}
const AD = window.AuraDriftCore;

let failed = 0;
function check(ok, what) {
    if (!ok) { failed++; console.log('FAIL ' + what); }
}

const manifest = JSON.parse(readFileSync(join(PACK, 'manifest.json'), 'utf8'));
const listed = new Map(manifest.files.map(f => [f.path, f]));

for (const driver of AD.DRIVERS) {
    check(manifest.portraits.ids.includes(driver.id), 'no portrait for ' + driver.id);
    check(manifest.portraits.moods.mad.includes(driver.id), 'no angry portrait for ' + driver.id);
    for (const name of ['driver-' + driver.id + '.webp', 'driver-' + driver.id + '-mad.webp']) {
        check(listed.has(name), 'manifest does not list ' + name);
    }
}
check(listed.has('driver-marshal.webp'), 'manifest does not list the marshal');

const cells = manifest.weapons.ids;
for (const id of AD.WEAPON_IDS) check(cells.includes(id), 'no icon cell for ' + id);
check(new Set(cells).size === cells.length, 'an icon id stands twice in the sheet');
check(listed.has(manifest.weapons.file), 'manifest does not list ' + manifest.weapons.file);

let total = 0;
for (const entry of manifest.files) {
    const data = readFileSync(join(PACK, entry.path));
    total += data.length;
    check(data.length === entry.bytes, entry.path + ': ' + data.length + ' bytes, manifest says ' + entry.bytes);
    check(createHash('sha256').update(data).digest('hex') === entry.sha256, entry.path + ': SHA-256 differs');
}
check(total <= MAX_BYTES, 'pack is ' + total + ' bytes, more than ' + MAX_BYTES);

const pins = readFileSync(join(ROOT, 'assets', 'aura-drift', 'pictures', 'pictures.json'), 'utf8');
const pinCount = (pins.match(/"[0-9a-f]{64}"/g) || []).length;
const rawCount = manifest.portraits.ids.length + manifest.portraits.moods.mad.length + cells.length + manifest.brands.ids.length;
check(pinCount === rawCount, pinCount + ' builder pins for ' + rawCount + ' raw pictures');

if (failed) process.exit(1);
console.log('ok   picture pack: ' + AD.DRIVERS.length + ' drivers, ' + AD.WEAPON_IDS.length + ' weapon icons, ' + total + ' bytes');

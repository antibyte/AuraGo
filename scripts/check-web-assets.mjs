import {execFileSync} from 'node:child_process';
import {statSync} from 'node:fs';
import {join} from 'node:path';

const inventory = execFileSync('go', ['list', '-deps', '-f', '{{.ImportPath}}|{{.Dir}}|{{join .EmbedFiles ";"}}', './cmd/aurago'], {encoding:'utf8'});
let embedded = 0;
let formaBytes = 0;
for (const line of inventory.trim().split(/\r?\n/)) {
    const [pkg, dir, names] = line.split('|');
    if (!pkg.startsWith('aurago/') || !names) continue;
    const size = names.split(';').reduce((sum, name) => sum + statSync(join(dir,name)).size, 0);
    embedded += size;
    if (pkg === 'aurago/internal/forma') formaBytes = size;
    console.log(`${pkg}: ${size} embedded bytes`);
    if (pkg === 'aurago/ui' || (pkg === 'aurago/internal/server' && size > 1_000_000)) throw new Error('Full UI or oversized recovery page embedded');
}
// Track the offline engine separately so a future runtime upgrade cannot use
// the space reserved for the application data, firmware and recovery assets.
if (formaBytes > 500_000) throw new Error(`Embedded Forma runtime exceeds 500 KB: ${formaBytes}`);
if (embedded - formaBytes > 16_000_000) throw new Error(`Other embedded first-party resources exceed 16 MB: ${embedded - formaBytes}`);
for (const binary of process.argv.slice(2)) {
    const size = statSync(binary).size;
    console.log(`${binary}: ${(size/1e6).toFixed(2)} MB`);
    if (size > 200_000_000) throw new Error(`Stripped binary exceeds 200 MB: ${binary}`);
}
console.log(`Embedded resource budget OK: ${(embedded/1e6).toFixed(2)} MB`);

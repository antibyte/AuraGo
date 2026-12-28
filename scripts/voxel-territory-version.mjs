import { buildSync } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Derive the same version on both platforms even with CRLF checkouts.
const dir = fileURLToPath(new URL('../ui/js/desktop/apps/voxel-territory/', import.meta.url));
export function multiplayerVersion() {
    const { metafile } = buildSync({
        absWorkingDir: dir, entryPoints: ['match.js', 'online-wire.js'], outdir: 'unused',
        write: false, metafile: true, bundle: true, platform: 'neutral',
    });
    const h = createHash('sha256');
    for (const name of Object.keys(metafile.inputs).sort()) {
        h.update(name + '\0');
        h.update(readFileSync(dir + name, 'utf8').replaceAll('\r\n', '\n'));
    }
    return h.digest('hex').slice(0, 24);
}

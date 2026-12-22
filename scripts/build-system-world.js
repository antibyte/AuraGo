import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';

const check = process.argv.includes('--check');
const pkg = JSON.parse(await fs.readFile('node_modules/three/package.json', 'utf8'));
if (pkg.version !== '0.187.0') throw Error('System World requires Three.js 0.187.0');
const output = 'ui/js/vendor/system-world';
const result = await build({
  entryPoints: ['ui/js/desktop/apps/sysworld-scene.js'], bundle: true, format: 'esm',
  target: 'es2022', minify: true, legalComments: 'eof', write: false,
});
const bytes = result.outputFiles[0].contents;
// the island's terrain and planting are built off the main thread, in a classic worker of the same origin
const worker = await build({
  entryPoints: ['ui/js/desktop/apps/sysworld-nature-worker.js'], bundle: true, format: 'iife',
  target: 'es2022', minify: true, legalComments: 'eof', write: false,
});
const license = await fs.readFile('node_modules/three/LICENSE', 'utf8');
const files = {
  'city.esm.js': bytes,
  'nature-worker.js': worker.outputFiles[0].contents,
  'LICENSE.txt': license,
  'manifest.json': JSON.stringify({ three: pkg.version, license: 'MIT',
    entry: 'ui/js/desktop/apps/sysworld-scene.js', bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    worker: { entry: 'ui/js/desktop/apps/sysworld-nature-worker.js', bytes: worker.outputFiles[0].contents.length,
      sha256: createHash('sha256').update(worker.outputFiles[0].contents).digest('hex') } }, null, 2) + '\n',
};
for (const [name, content] of Object.entries(files)) {
  const path = output + '/' + name;
  if (check) {
    if (!(await fs.readFile(path)).equals(Buffer.from(content))) throw Error('Rebuild ' + path);
  } else {
    await fs.mkdir(output, { recursive: true }); await fs.writeFile(path, content);
  }
}
console.log('System World renderer ' + (check ? 'verified' : 'built') + ': ' + bytes.length + ' bytes');

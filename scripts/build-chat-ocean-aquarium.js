import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const check = process.argv.includes('--check');
const pkg = JSON.parse(await fs.readFile('node_modules/three/package.json', 'utf8'));
if (pkg.version !== '0.187.0') throw Error('Ocean aquarium requires Three.js 0.187.0');
const output = 'ui/js/vendor/chat-ocean-aquarium';
const source = 'ui/js/chat/ocean-aquarium';
const entry = source + '/scene.js';
// The animals are their own module; a build without them shows the empty aquarium.
const fauna = {
  name: 'ocean-aquarium-fauna',
  setup(bundler) {
    bundler.onResolve({ filter: /^ocean-aquarium-fauna$/ }, () => ({
      path: path.resolve(source, existsSync(source + '/fauna.js') ? 'fauna.js' : 'fauna-stub.js'),
    }));
  },
};
const result = await build({
  entryPoints: [entry], bundle: true, format: 'esm', plugins: [fauna],
  target: 'es2022', minify: true, legalComments: 'eof', write: false,
});
const bytes = result.outputFiles[0].contents;
const license = await fs.readFile('node_modules/three/LICENSE', 'utf8');
const files = {
  'ocean-aquarium.esm.js': bytes,
  'LICENSE.txt': license,
  'manifest.json': JSON.stringify({ three: pkg.version, license: 'MIT', entry, bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex') }, null, 2) + '\n',
};
for (const [name, content] of Object.entries(files)) {
  const file = output + '/' + name;
  if (check) {
    if (!(await fs.readFile(file)).equals(Buffer.from(content))) throw Error('Rebuild ' + file);
  } else {
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(file, content);
  }
}
console.log('Ocean aquarium renderer ' + (check ? 'verified' : 'built') + ': ' + bytes.length + ' bytes'
  + (existsSync(source + '/fauna.js') ? '' : ' (without animals)'));

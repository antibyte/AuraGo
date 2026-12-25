// Builds the ThreeDee stage modules (ui/js/chat/threedee/) into one classic script that exposes
// window.AuraThreeDeeStage. `three` is not bundled: it maps to the page global window.THREE.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as three from 'three';

const check = process.argv.includes('--check');
const pkg = JSON.parse(await fs.readFile('node_modules/three/package.json', 'utf8'));
if (pkg.version !== '0.188.0') throw Error('ThreeDee stage requires Three.js 0.188.0');
const output = 'ui/js/vendor/chat-threedee';
const entry = 'ui/js/chat/threedee/index.js';
const sharedThree = {
  name: 'shared-three', setup(builder) {
    builder.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'global-three' }));
    builder.onLoad({ filter: /.*/, namespace: 'global-three' }, () => ({ contents:
      Object.keys(three).map(name => `export const ${name}=window.THREE.${name};`).join('\n') }));
  },
};
const result = await build({
  entryPoints: [entry], bundle: true, format: 'iife', globalName: 'AuraThreeDeeStage',
  target: 'es2022', minify: true, charset: 'ascii', legalComments: 'none', plugins: [sharedThree], write: false,
});
const bytes = result.outputFiles[0].contents;
const files = {
  'threedee-stage.js': bytes,
  'manifest.json': JSON.stringify({ three: pkg.version, entry, bytes: bytes.length,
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
console.log('ThreeDee stage ' + (check ? 'verified' : 'built') + ': ' + bytes.length + ' bytes');

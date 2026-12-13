// Run from the patched Layerling tree, including from the offline source archive.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const source = process.cwd();
const base = '/api/desktop/layerling/ui';
if (process.version !== 'v24.21.0' || JSON.parse(fs.readFileSync('package.json')).name !== 'layerling') {
  throw new Error('Use Node 24.21.0 in the patched Layerling tree');
}
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir,e.name)) : [path.join(dir,e.name)]);
function run(args) {
  const result = spawnSync(process.execPath,args,{cwd:source,stdio:'inherit',env:{...process.env,STATIC_EXPORT:'true',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SOURCE_CODE_URL:base+'/source.zip'}});
  if(result.status !== 0) throw new Error('Layerling build failed: '+args.join(' '));
}
run(['scripts/copy-occt-wasm.mjs']);
run(['scripts/copy-manifold.mjs']);
run(['scripts/build-japanese-typeface.mjs']);
fs.copyFileSync(path.join(source,'fonts/zen-maru-gothic/OFL.txt'), path.join(source,'apps/web/public/fonts/japanese/OFL.txt'));
fs.copyFileSync(path.join(source,'fonts/resource-han-rounded/OFL.txt'), path.join(source,'apps/web/public/fonts/japanese/OFL-resource-han-rounded.txt'));
run(['scripts/build-guide.mjs']);
run(['scripts/split-whats-new.mjs']);
run(['scripts/generate-graphite-theme.mjs']);
for(const file of files(path.join(source,'apps/web/public')).filter(f=>f.endsWith('.html'))) {
  const text=fs.readFileSync(file,'utf8');
  fs.writeFileSync(file,text.replace(/((?:src|href)=")\/(?!\/|api\/desktop\/layerling\/ui\/)/g,'$1'+base+'/'));
}
for (const file of files(path.join(source,'apps/web/public')).filter(f=>path.basename(f)==='search-index.json')) {
  const entries = JSON.parse(fs.readFileSync(file,'utf8'));
  for (const entry of entries) {
    if (!entry.u.startsWith('/') || entry.u.startsWith('//')) throw new Error('Unexpected guide URL in '+file);
    entry.u = base + entry.u;
  }
  fs.writeFileSync(file,JSON.stringify(entries));
}
run(['node_modules/next/dist/bin/next','build','apps/web']);
run(['scripts/verify-static-worker-assets.mjs']);

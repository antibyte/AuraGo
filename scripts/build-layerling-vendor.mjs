import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { writeContract } from './layerling/contract.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const commit = '5a57d95586713fd0e17c9b8b2cc8525453d95a8d';
const source = path.join(root, 'disposable/_layerling/layerling-' + commit);
const output = path.join(root, 'ui/js/vendor/layerling');
const base = '/api/desktop/layerling/ui';
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const inputBytes = name => Buffer.from(fs.readFileSync(path.join(root,name),'utf8').replaceAll('\r\n','\n'));
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir,e.name)) : [path.join(dir,e.name)]);
const inputs = ['scripts/build-layerling-vendor.mjs','scripts/layerling/export.mjs','scripts/layerling/bridge.ts','scripts/layerling/page.tsx','scripts/layerling/contract.mjs','scripts/layerling/operations.json','scripts/layerling/README.md'];
if (process.argv.includes('--check')) {
  const manifest = JSON.parse(fs.readFileSync(path.join(output,'vendor.json')));
  if(manifest.commit !== commit) throw new Error('Wrong Layerling revision');
  for(const name of inputs) if(manifest.inputs?.[name] !== hash(inputBytes(name))) throw new Error('Layerling build input changed: '+name);
  if(JSON.stringify(files(output).map(f=>path.relative(output,f).replaceAll('\\','/')).filter(f=>f!=='vendor.json').sort()) !== JSON.stringify(Object.keys(manifest.files).sort())) throw new Error('Layerling resource list changed');
  for(const [name,digest] of Object.entries(manifest.files)) if(hash(fs.readFileSync(path.join(output,name))) !== digest) throw new Error('Layerling checksum mismatch: '+name);
  console.log('Layerling vendor checksums verified');
  process.exit(0);
}
if(process.version !== 'v24.21.0') throw new Error('Use pinned Node 24.21.0 for the vendor build');
if (!fs.existsSync(source)) throw new Error('Extract the pinned upstream archive into '+source+'; see scripts/layerling/README.md');
const archive = path.join(root,'disposable/_layerling/upstream-1.214.0.zip');
if(hash(fs.readFileSync(archive)) !== 'ac415cc30e7101f50f51e3ed7ffa550ea4986967bf52e1895b6e5f9349fd7c55') throw new Error('Upstream archive checksum mismatch');
const { unzipSync, zipSync } = createRequire(path.join(source,'package.json'))('fflate');
const reset = ['apps/web/next.config.ts','apps/web/src/components/LayerlingEditor.tsx','apps/web/src/app/layout.tsx','apps/web/src/components/AppFooter.tsx','apps/web/src/lib/guideLinks.ts','apps/web/src/lib/guideHelp.ts','apps/web/src/components/WelcomeGuide.tsx','scripts/build-guide.mjs','scripts/verify-static-worker-assets.mjs','tests/unit/cadModifierRuntime.test.ts','tests/unit/appTheme.test.ts'];
const originals = unzipSync(fs.readFileSync(archive), {filter:entry=>reset.some(name=>entry.name==='layerling-'+commit+'/'+name)});
const locked = unzipSync(fs.readFileSync(archive), {filter:entry=>entry.name==='layerling-'+commit+'/package-lock.json'});
if(!Buffer.from(locked['layerling-'+commit+'/package-lock.json']).equals(fs.readFileSync(path.join(source,'package-lock.json')))) throw new Error('Upstream lockfile changed');
for(const name of reset) fs.writeFileSync(path.join(source,name),originals['layerling-'+commit+'/'+name]);
function patch(file, before, after) {
  const name = path.join(source,file), text = fs.readFileSync(name,'utf8');
  if(text.includes(after)) return;
  if (!text.includes(before)) throw new Error('Patch anchor missing: '+file);
  fs.writeFileSync(name,text.replace(before,after));
}
patch('apps/web/next.config.ts','  devIndicators: false,',`  devIndicators: false,\n  basePath: "${base}",\n  experimental: { cpus: 2 },`);
fs.writeFileSync(path.join(source,'apps/web/src/app/page.tsx'),inputBytes('scripts/layerling/page.tsx'));
patch('apps/web/next.config.ts','  devIndicators: false,',`  devIndicators: false,\n  generateBuildId: async () => "aurago-${commit}",`);
fs.writeFileSync(path.join(source,'apps/web/src/lib/auragoBridge.ts'),inputBytes('scripts/layerling/bridge.ts'));
patch('apps/web/src/app/layout.tsx','<NewVersionNotice />','{/* The signed AuraGo resource set owns upgrades. */}');
patch('apps/web/src/app/layout.tsx','<ServiceWorkerRegistration />','{/* AuraGo owns resource caching and offline behavior. */}');
patch('apps/web/src/app/layout.tsx','  manifest: "/manifest.webmanifest",','  // AuraGo owns installation and offline resources.');
patch('apps/web/src/app/layout.tsx','url: "/favicon.ico"',`url: "${base}/favicon.ico"`);
// The localized guide chooses chapter slugs from the same overview URL as the welcome page.
patch('apps/web/src/lib/guideLinks.ts','const directory = LANGUAGE_INFO[language].guideDir;', 'const directory = "'+base.slice(1)+'/" + LANGUAGE_INFO[language].guideDir;');
patch('apps/web/src/lib/guideHelp.ts','return `/${(LANGUAGE_INFO[language]', 'return `'+base+'/${(LANGUAGE_INFO[language]');
patch('apps/web/src/components/WelcomeGuide.tsx','overview === `/${LANGUAGE_INFO[code]', 'overview === `'+base+'/${LANGUAGE_INFO[code]');
patch('apps/web/src/components/AppFooter.tsx','${SOURCE_CODE_URL.replace(/\\/+$/, "")}', 'https://github.com/henmedia/layerling');
// Release notes stay on the GitHub project. SOURCE_CODE_URL is the local
// corresponding-source archive, and appending /releases would miss the file.
patch('apps/web/src/lib/appUpdate.ts','export function releaseNotesUrl(sourceCodeUrl: string = SOURCE_CODE_URL) {','export function releaseNotesUrl(sourceCodeUrl: string = DEFAULT_SOURCE_CODE_URL) {');
// Only the corresponding-source link uses the archive; project links retain their upstream destinations.
{
  const name=path.join(source,'apps/web/src/components/AppFooter.tsx');
  fs.writeFileSync(name,fs.readFileSync(name,'utf8').replaceAll('${SOURCE_CODE_URL.replace(/\\/+$/, "")}', 'https://github.com/henmedia/layerling'));
}
{
  const name=path.join(source,'scripts/verify-static-worker-assets.mjs');
  fs.writeFileSync(name,fs.readFileSync(name,'utf8').replaceAll('/_next/',base+'/_next/'));
}
const editor = 'apps/web/src/components/LayerlingEditor.tsx';
patch(editor,'    const localDevelopment = process.env.NODE_ENV', '    return; // AuraGo uses a document-bound channel, never the HTTP MCP bridge.\n    const localDevelopment = process.env.NODE_ENV');
patch(editor,'"use client";','"use client";\nimport { bindEditor, captureFile, deliverFile, desktopFileAccessSupported, isReadOnly, notify } from "@/lib/auragoBridge";');
patch(editor,'onPickFile={() => fileInputRef.current?.click()}', 'onPickFile={() => notify("import")}');
patch(editor,'onPickProjectFile={() => void pickProjectFile()}', 'onPickProjectFile={() => notify("open")}');
patch(editor,'onPickInsertProjectFile={() => insertProjectFileInputRef.current?.click()}', 'onPickInsertProjectFile={() => notify("import")}');
// AuraGo owns file selection and persistence, including upstream's linked STL files.
{
  const name = path.join(source,editor), text = fs.readFileSync(name,'utf8');
  if (!text.includes('lylFileAccessSupported()')) throw new Error('File picker patch drift');
  fs.writeFileSync(name,text.replaceAll('lylFileAccessSupported()', 'desktopFileAccessSupported()'));
}
patch(editor,'  triggerBrowserDownload(filename, content, type);','  await deliverFile(filename, new Blob([content], { type }));');
// Serializing a recovery draft is not a completed Desktop file save.
patch(editor,`        setNotice(
          withTrimmedNote(
            pickerFallback
              ? t("status.savePickerFallback")
              : partShapes ? t("status.savedSelectedProject", { count: partShapes.length }) : t("status.savedProject"),
          ),
          pickerFallback || Boolean(trimmedNote),
        );`,'        setNotice(""); // AuraGo confirms the actual Desktop save.');
// Mesh export must settle before the Desktop bridge treats the file as delivered.
{
  const name=path.join(source,editor), text=fs.readFileSync(name,'utf8');
  const start=text.indexOf('  const exportDesign ='), end=text.indexOf('  const exportStepDesign =',start);
  if (start < 0 || end < 0) throw new Error('Export promise patch drift');
  const section=text.slice(start,end);
  const voids=(section.match(/void exportBodiesWithLooseHoles/g)||[]).length;
  if (voids === 2) {
    fs.writeFileSync(name,text.slice(0,start)+section.replaceAll('void exportBodiesWithLooseHoles','return exportBodiesWithLooseHoles')+text.slice(end));
  } else if (voids !== 0 || !section.includes('await exportBodiesWithLooseHoles') || !section.includes('await deliver(')) {
    throw new Error('Export promise patch drift');
  }
  if (!text.includes('await downloadBlobFile(fileName, blob)')) throw new Error('Export delivery patch drift');
}
{
  const name = path.join(source,editor), text = fs.readFileSync(name,'utf8');
  const pattern = /^async function downloadBlobFile\(filename: string, blob: Blob\) \{\r?\n[\s\S]*?^\}/gm;
  if ([...text.matchAll(pattern)].length !== 1) throw new Error('Blob export patch drift');
  fs.writeFileSync(name,text.replace(pattern,
    'async function downloadBlobFile(filename: string, blob: Blob) { return deliverFile(filename, blob); }'));
}
patch(editor,'  importFilesRef.current = importFiles;',`  importFilesRef.current = importFiles;
  useEffect(() => bindEditor(async (action, params) => {
    if (action === "serialize") return captureFile(() => exportLylDesign(projectName, "unlimited"));
    if (action === "export_model") return captureFile(() => {
      const name = String(params.name || projectName);
      if (params.format === "step") return exportStepDesign(name);
      if (params.format === "png") return exportViewImage(name, { plate: true, transparent: false });
      if (!["stl", "obj", "3mf"].includes(params.format)) throw new Error("Unsupported export format");
      return exportDesign(params.format, name);
    });
    if (action === "import_model") {
      if (isReadOnly()) throw new Error("Desktop is read-only");
      const bytes = new Uint8Array(params.bytes); let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return executeMcpCommand({ id: crypto.randomUUID(), action: "import_file", params: { fileName: params.name, base64: btoa(binary) }, createdAt: Date.now() });
    }
    if (isReadOnly() && !["get_scene","list_objects","list_edges","inspect_errors","capture_image","estimate_print","list_custom_shapes","list_reference_points"].includes(action)) throw new Error("Desktop is read-only");
    return executeMcpCommand({ id: crypto.randomUUID(), action: action as LayerlingMcpCommand["action"], params, createdAt: Date.now() });
  }), [executeMcpCommand, exportLylDesign, exportDesign, exportStepDesign, exportViewImage, importFiles, projectName]);`);
for(const file of [...files(path.join(source,'apps/web/src')), ...reset.filter(f=>f.startsWith('tests/')).map(f=>path.join(source,f))].filter(f=>/\.(tsx?|css)$/.test(f))) {
  const text = fs.readFileSync(file,'utf8');
  fs.writeFileSync(file,text.replace(/(["'`])\/(assets|occt|fonts|whats-new|[a-z-]+\/index\.html|view\.html|manifold\.wasm)(?=[/"'`?])/g, '$1'+base+'/$2'));
}
const build = spawnSync(process.execPath,[path.join(root,'scripts/layerling/export.mjs')],{cwd:source,stdio:'inherit'});
if (build.status !== 0) throw new Error('Layerling static export failed');
fs.mkdirSync(output,{recursive:true});
if(path.relative(root,output).replaceAll('\\','/') !== 'ui/js/vendor/layerling' || fs.lstatSync(output).isSymbolicLink()) throw new Error('Unsafe vendor output');
fs.rmSync(output,{recursive:true});
fs.mkdirSync(output,{recursive:true});
fs.cpSync(path.join(source,'apps/web/.next-export'),output,{recursive:true});
// Upstream's optional PHP storage endpoint and public-site sitemap are not browser resources.
for(const name of ['store.php','sitemap.xml']) fs.rmSync(path.join(output,name),{force:true});
fs.copyFileSync(path.join(source,'LICENSE'),path.join(output,'LICENSE.txt'));
const manifest = {version:'1.214.0',commit,base,node:'24.21.0',inputs:Object.fromEntries(inputs.map(name=>[name,hash(inputBytes(name))])),files:{}};
await writeContract(source,path.join(root,'internal/layerling'));
const corresponding = {};
function sourceFiles(dir) {
  for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)) {
    if (['node_modules','.git','.next','.next-export','.next-export-build','.next-dev','out'].includes(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue;
    const name=path.join(dir,entry.name);
    // The guide builder recreates each output directory from docs/guide. Keep original
    // font inputs and their licenses, without duplicating generated outlines in the ZIP.
    if (dir === path.join(source,'apps/web/public') && entry.isDirectory() && fs.existsSync(path.join(name,'search-index.json'))) continue;
    if (name === path.join(source,'apps/web/public/whats-new')) continue;
    if (path.dirname(dir) === path.join(source,'apps/web/public/fonts/japanese') && entry.name.endsWith('.typeface.json')) continue;
    if(entry.isDirectory()) sourceFiles(name);
    else corresponding['layerling/'+path.relative(source,name).replaceAll('\\','/')]=[fs.readFileSync(name),{mtime:new Date('1980-01-01T00:00:00Z')}];
  }
}
sourceFiles(source);
corresponding['AURAGO-BUILD.txt'] = new TextEncoder().encode(`Corresponding source for Layerling ${manifest.version} / ${commit} with AuraGo patches.
License in layerling/LICENSE. Use Node 24.21.0.
cd layerling
npm ci --ignore-scripts
node ../aurago/scripts/layerling/export.mjs
Output in apps/web/.next-export with basePath ${base}. No Node server is needed at runtime.
The export rebuilds the localized guides and typefaces from the included sources.
The original fonts and both SIL OFL-1.1 notices are in fonts/.
The aurago/scripts directory contains the reproducible patch generator and its guide.
`);
for(const name of inputs) corresponding['aurago/'+name]=[inputBytes(name),{mtime:new Date('1980-01-01T00:00:00Z')}];
// The original guide images alone approach GitHub's per-file limit. Keep the
// complete ZIP byte stream in two verified files and serve a single download.
const archiveBytes = zipSync(corresponding,{level:6,mtime:new Date('1980-01-01T00:00:00Z')});
const split = Math.ceil(archiveBytes.byteLength / 2);
if (split >= 100 * 1024 * 1024) throw new Error('Layerling source part exceeds the per-file limit');
manifest.sourceZip = { bytes: archiveBytes.byteLength, sha256: hash(archiveBytes) };
fs.writeFileSync(path.join(output,'source-1.bin'),archiveBytes.subarray(0,split));
fs.writeFileSync(path.join(output,'source-2.bin'),archiveBytes.subarray(split));
for(const file of files(output)) if(!file.endsWith('vendor.json')) manifest.files[path.relative(output,file).replaceAll('\\','/')] = hash(fs.readFileSync(file));
fs.writeFileSync(path.join(output,'vendor.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Layerling static vendor build complete');

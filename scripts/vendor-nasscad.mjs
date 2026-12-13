// Reproduce AuraGo's browser-only adaptation of the pinned NASSCAD source.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
import {adaptNasscadEmail} from './nasscad-email-adapter.mjs';
import {buildOpenSCAD} from './nasscad-openscad-adapter.mjs';

const revision = 'c1f3c69f14c17269d3dc387400f13dd57a84fc13';
const out = 'internal/desktop/bundled_apps/nasscad';
const manifestPath = out + '/provenance.json';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const inputs = ['scripts/vendor-nasscad.mjs','scripts/nasscad-openscad-adapter.mjs','scripts/nasscad-email-adapter.mjs','ui/js/desktop/apps/nasscad-email-frame.js'];
const inputHash = digest(inputs.map(name=>fs.readFileSync(name,'utf8').replaceAll('\r\n','\n')).join('\n'));
if (process.argv.includes('--check')) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath));
  if (manifest.revision !== revision || manifest.adapter_sha256 !== inputHash) throw Error('NASSCAD provenance drift');
  const names = fs.readdirSync(out).filter(n => n !== 'provenance.json').sort();
  if (JSON.stringify(names) !== JSON.stringify(Object.keys(manifest.files).sort())) throw Error('NASSCAD file list drift');
  const extensions = JSON.parse(fs.readFileSync('assets/web-assets.json')).roots.find(row => row.source === out).extensions;
  for (const [name, hash] of Object.entries(manifest.files)) {
    if (name !== 'LICENSE' && !extensions.some(ext => name.endsWith(ext))) throw Error('Unpackaged NASSCAD resource: ' + name);
    if (digest(fs.readFileSync(out + '/' + name)) !== hash) throw Error('NASSCAD checksum mismatch: ' + name);
  }
  console.log('Verified ' + names.length + ' NASSCAD files at ' + revision);
  process.exit(0);
}
const source = process.argv.find(a => a.startsWith('--source='))?.slice(9);
if (!source) throw Error('Pass --source=<NASSCAD Git checkout containing ' + revision + '>');
const names = [
  'NASSCAD_V4_7_0.htm', 'LICENSE', 'THIRD-PARTY.md', 'web-ifc-LICENSE.md', 'SOURCE.md',
  'three.js', 'nasscad-core.js', 'nasscad_occt_wasm.js', 'opencascade.wasm.wasm',
  'nasscad-draco.js', 'nasscad-fonts.js', 'nasscad-ui.js', 'nasscad-exchange.js',
  'occt-import-js.js', 'occt-loader-b64.js', 'quick-fillet.js', 'web-ifc-api-iife.js',
  'nasscad-ifc-wasm.js', 'nasscad-manifold-wasm.js', 'nasscad-handoff.js',
  'nass-demo-engine.js', 'nass-demo-solar.js', 'nasscad_user_manual.html',
  'nasscript_doc.html', 'nassscript-engine-preview.png', 'solar-system-snapshot.png',
  'license.html', 'NASSCAD_User_Manual_EN.pdf', 'openscad-wasm-build.zip',
];
const outputs = new Map(), upstream = {};
// Read the Git blobs, independent of OS checkout EOL settings and untracked files.
function read(name) {
  const bytes = execFileSync('git', ['--no-replace-objects','-C', source,'cat-file','blob', revision + ':' + name], {maxBuffer: 96 * 1024 * 1024});
  upstream[name] = digest(bytes);
  return bytes;
}
function patch(text, before, after) {
  if (!text.includes(before)) throw Error('NASSCAD patch anchor missing: ' + before);
  return text.replaceAll(before, () => after);
}
for (const name of names) {
  const bytes = read(name);
  if (!/\.(?:js|html?)$/.test(name)) {
    outputs.set(name, bytes);
    continue;
  }
  let text = bytes.toString('utf8'), target = name;
  if (name === 'NASSCAD_V4_7_0.htm') {
    target = 'index.html';
    // The monolithic seeder inlines local scripts. Git pins replace upstream cache busters.
    text = text.replace(/<!-- GA4[^]*?<\/script>/, '<!-- AuraGo: no analytics. -->');
    text = text.replace(/(<script src="[a-z0-9._-]+\.js)\?v=[^"]+"/gi, '$1"');
    text = patch(text, "sc.src = _WASM_CSG_FILE + '?v=20261124j';", 'sc.src = _WASM_CSG_FILE;');
    for (const file of ['license.html','nasscript_doc.html','nasscad_user_manual.html']) {
      text = text.replaceAll('href="https://www.nasscad.com/' + file + '"', 'href="' + file + '"');
    }
    for (const [,script] of text.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
      if (!names.includes(script) && script !== 'nasscad-openscad.js') throw Error('Unexpected script: ' + script);
    }
  } else if (name === 'nasscad-handoff.js') {
    // Inlining strips the original script's data-role attribute.
    text = patch(text, "var role = script && script.getAttribute('data-role');", "var role = 'app';");
    text = patch(text, "var APP = 'NASSCAD_V4_7_0.htm';", "var APP = 'index.html';");
  } else if (name === 'license.html') {
    text = patch(text, 'href="NASSCAD_V4_7_0.htm"', 'href="index.html"');
    text = patch(text, 'href="privacy.html"', 'href="https://www.nasscad.com/privacy.html"');
    text = text.replace(/href="(?:https:\/\/www.nasscad.com\/)?NASSCAD-4\.7\.0-AGPL-source\.zip"/g,
      'href="https://github.com/Nx-Nass/NassCAD/archive/' + revision + '.zip"');
  } else if (name === 'nasscad_user_manual.html') {
    text = text.replace(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g, '');
    text = patch(text, 'NASSCAD_V4_7_0.htm?openscad', 'index.html?openscad');
    text = text.replaceAll('href="https://www.nasscad.com/nasscript_doc.html"', 'href="nasscript_doc.html"');
  } else if (name === 'nasscript_doc.html') {
    text = text.replace(/<!-- GA4[^]*?<\/script>/, '<!-- AuraGo: no analytics. -->');
    text = text.replace(/<link rel="stylesheet" href="https:\/\/fonts.googleapis.com\/[^"]+">/g, '');
  } else if (name === 'nasscad-ui.js') {
    // A literal HTML comment opener in Acorn's comment followed by <script>
    // examples makes the HTML tokenizer swallow the inlined script's end tag.
    text = patch(text, '<!--`, an XML-style comment', 'HTML comment opener`, an XML-style comment');
  } else if (name === 'nasscad-exchange.js') {
    // The pinned Draco build embeds its decoder and encoder. Avoid probing
    // extra .wasm URLs when the optional, separate base64 globals are absent.
    for (const key of ['_DRACO_ENC_WASM', '_DRACO_WASM']) {
      text = patch(text, 'if(!window.' + key + '){', 'if(window.' + key + '_B64 && !window.' + key + '){');
    }
    text = patch(text, "new URL('.', document.currentScript.src)", "new URL('.', document.baseURI)");
  }
  if (/googletagmanager\.com|fonts\.googleapis\.com|src="nasscad-analytics\.js/.test(text)) throw Error('External asset in ' + name);
  outputs.set(target, Buffer.from(adaptNasscadEmail(name, text)));
}
buildOpenSCAD(read, outputs, patch);
fs.mkdirSync(out, {recursive:true});
// Retire only generated modules that match the previous inventory exactly.
const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath)).files : {};
const retired = Object.keys(previous).filter(name => !outputs.has(name));
for (const name of retired) {
  if (!/^[\w.-]+\.(js|css)$/.test(name) || digest(fs.readFileSync(out + '/' + name)) !== previous[name]) throw Error('Unexpected retired resource: ' + name);
}
for (const [name, bytes] of outputs) fs.writeFileSync(out + '/' + name, bytes);
for (const name of retired) fs.unlinkSync(out + '/' + name);
const manifest = {version:'4.7.0', revision, source:'https://github.com/Nx-Nass/NASSCAD/tree/' + revision, release:'v4.7.0-agpl', adapter_sha256:inputHash, upstream, files:Object.fromEntries([...outputs].map(([n,b])=>[n,digest(b)]))};
fs.writeFileSync(manifestPath, JSON.stringify(manifest,null,2)+'\n');
console.log('Vendored ' + outputs.size + ' NASSCAD browser assets');

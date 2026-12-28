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
if (process.argv.includes('--patch-existing')) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath));
  const indexPath = out + '/index.html';
  const original = fs.readFileSync(indexPath);
  if (digest(original) !== manifest.files['index.html']) throw Error('Unexpected existing NASSCAD index; refusing to patch it');
  const updated = Buffer.from(adaptNasscadWorkspace(original.toString('utf8')));
  fs.writeFileSync(indexPath, updated);
  manifest.adapter_sha256 = inputHash;
  manifest.files['index.html'] = digest(updated);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest,null,2)+'\n');
  console.log('Patched and recorded the existing NASSCAD workspace entry');
  process.exit(0);
}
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
function patchOnce(text, before, after) {
  if (text.includes(after)) return text;
  if (!text.includes(before)) throw Error('NASSCAD patch anchor missing: ' + before);
  return text.replace(before, () => after);
}
function patchIfPresent(text, before, after) {
  if (text.includes(after) || !text.includes(before)) return text;
  return text.replace(before, () => after);
}
function replaceScriptContaining(text, marker, replacement) {
  const at = text.lastIndexOf(marker);
  if (at < 0) return text;
  const start = text.lastIndexOf('<script>', at);
  const end = text.indexOf('</script>', at);
  if (start < 0 || end < 0) throw Error('NASSCAD menu script is not a complete inline script');
  return text.slice(0, start) + replacement + text.slice(end + '</script>'.length);
}
function removeOnce(text, value) {
  if (!text.includes(value)) return text;
  return text.replace(value, '');
}
function replaceFunction(text, name, replacement) {
  if (text.includes(replacement.split('\n')[0])) return text;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp('^(?:async )?function ' + escaped + '\\([^\\n]*\\)\\{[\\s\\S]*?^}', 'm');
  if (!match.test(text)) throw Error('NASSCAD function missing: ' + name);
  return text.replace(match, replacement);
}
function adaptNasscadWorkspace(text) {
  text = patchIfPresent(text,
    '/* ── Menubar ────────────────────────────────────────────── */',
    '/* NASSCAD narrow workspace: keep all panels inside the app window. */\n@media(max-width:900px){\n  #opn{left:auto!important;right:6px!important;width:min(220px,calc(100vw - 12px));}\n  #ppn{left:auto!important;right:6px!important;width:min(410px,calc(100vw - 12px));}\n  #tbx{width:min(275px,calc(100vw - 12px));}\n}\n/* ── Menubar ────────────────────────────────────────────── */');
  text = patchIfPresent(text,
    '  display:flex;align-items:center;padding:0 4px;z-index:200;font-size:13px;\n}\n.mi{',
    '  display:flex;align-items:center;padding:0 4px;z-index:200;font-size:13px;\n  min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;scroll-behavior:smooth;\n}\n#mbar>.mi,#mbar>.msep,#mbar>#app-logo{flex-shrink:0;}\n#mbar::-webkit-scrollbar{height:6px;}\n#mbar::-webkit-scrollbar-thumb{background:var(--lo);border-radius:3px;}\n#mbar-more{position:sticky;right:0;z-index:220;align-self:stretch;flex:0 0 auto;margin-left:auto;border-left:1px solid var(--lo);border-radius:0;background:var(--panel);color:var(--accent);font-weight:700;}\n#mbar-more[hidden]{display:none!important;}\n#mbar-more:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;}\n.mi{');
  const oldNavCSS = '#mbar-more{position:sticky;right:0;z-index:220;align-self:stretch;flex:0 0 auto;margin-left:auto;border-left:1px solid var(--lo);border-radius:0;background:var(--panel);color:var(--accent);font-weight:700;}\n#mbar-more[hidden]{display:none!important;}\n#mbar-more:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;}';
  const newNavCSS = '#mbar-prev,#mbar-more{position:sticky;z-index:220;align-self:stretch;flex:0 0 auto;border-left:1px solid var(--lo);border-radius:0;background:var(--panel);color:var(--accent);font-weight:700;}\n#mbar-prev{right:64px;}\n#mbar-more{right:0;margin-left:auto;}\n#mbar-prev[hidden],#mbar-more[hidden]{display:none!important;}\n#mbar-prev:focus-visible,#mbar-more:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;}';
  text = patchIfPresent(text, oldNavCSS, newNavCSS);
  text = patchOnce(text, '<div id="mbar">', '<div id="mbar" tabindex="0" aria-label="NASSCAD menu commands; use the scroll controls to reach the full menu">');
  const menuControls = '<button type="button" class="mi" id="mbar-prev" hidden aria-label="Scroll to earlier menu commands" title="Scroll to earlier menu commands">‹ Prev</button>\n  <button type="button" class="mi" id="mbar-more" hidden aria-label="Scroll to more menu commands" title="Scroll to more menu commands">More ›</button>';
  const oldMenuButton = '<button type="button" class="mi" id="mbar-more" hidden aria-label="Show the remaining menu commands" title="Show the remaining menu commands">More ›</button>';
  text = patchIfPresent(text, oldMenuButton, menuControls);
  text = patchIfPresent(text, '  <span style="flex:1"></span>', menuControls);
  if (!text.includes(menuControls)) throw Error('NASSCAD menubar controls are missing');
  const sessionJournalHelpers = String.raw`const UNDO_SESSION_BYTES_MAX = 64 * 1024 * 1024;
const _sessionUndoJournal = new Map();
let _sessionUndoSeq = 0;
let _sessionUndoBytes = 0;
let _sessionUndoNoticeShown = false;
function _sessionUndoNotice(){
  if(_sessionUndoNoticeShown) return;
  _sessionUndoNoticeShown = true;
  const message = 'Undo and Redo history stays in this open NASSCAD window and clears when it closes.';
  const el = document.getElementById('idb-status');
  if(el){ el.title = message; el.setAttribute('aria-label', message); }
  idbSetStatus('⚠ Session Undo', 'var(--warn)');
}
function _sessionJournalSize(value, seen=new WeakSet()){
  if(value == null) return 4;
  if(typeof value === 'string') return value.length * 2 + 16;
  if(typeof value === 'number' || typeof value === 'boolean') return 8;
  if(typeof value !== 'object') return 0;
  if(seen.has(value)) return 0;
  seen.add(value);
  if(ArrayBuffer.isView(value)) return value.byteLength + 32;
  if(value instanceof ArrayBuffer) return value.byteLength + 24;
  let bytes = Array.isArray(value) ? 24 : 48;
  for(const key of Object.keys(value)) bytes += key.length * 2 + 8 + _sessionJournalSize(value[key], seen);
  return bytes;
}
function _sessionJournalTrim(protectedKey){
  let removed = 0;
  while(_sessionUndoBytes > UNDO_SESSION_BYTES_MAX){
    let victim = null;
    for(const key of _sessionUndoJournal.keys()){
      if(key === protectedKey || _undoKeys[_undoKeys.length-1] === key || _redoKeys[_redoKeys.length-1] === key) continue;
      victim = key;
      break;
    }
    if(victim === null) break;
    const row = _sessionUndoJournal.get(victim);
    _sessionUndoJournal.delete(victim);
    _sessionUndoBytes = Math.max(0, _sessionUndoBytes - row.bytes);
    _undoKeys = _undoKeys.filter(key => key !== victim);
    _redoKeys = _redoKeys.filter(key => key !== victim);
    delete _undoLabels[victim];
    removed++;
  }
  if(removed) nasLog('WARN', 'Temporary Undo history trimmed to stay under 64 MiB.');
  if(_sessionUndoBytes > UNDO_SESSION_BYTES_MAX && _sessionUndoJournal.size <= 2) nasLog('WARN', 'Keeping the latest large Undo checkpoints; temporary history is above its 64 MiB target.');
}
function _sessionJournalPut(label, data){
  _sessionUndoNotice();
  const snapshot = structuredClone(data);
  const bytes = _sessionJournalSize(snapshot);
  const key = 'session:' + (++_sessionUndoSeq);
  _sessionUndoJournal.set(key, {label, snapshot, bytes});
  _sessionUndoBytes += bytes;
  _sessionJournalTrim(key);
  return key;
}`;
  if (!text.includes('const UNDO_SESSION_BYTES_MAX = 64 * 1024 * 1024;')) {
    text = patchOnce(text,
      'function _idbJournalPut(label, data){',
      sessionJournalHelpers + '\nfunction _idbJournalPut(label, data){');
  }
  text = replaceFunction(text, '_idbJournalPut', String.raw`async function _idbJournalPut(label, data){
  if(!_idbReady) return _sessionJournalPut(label, data);
  try{
    return await new Promise((resolve,reject)=>{
      const req = idbTx('nasscad_undo_journal','readwrite').add({label, ts:Date.now(), snap:data});
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }catch(e){
    nasLog('WARN', 'IDB journal write failed; using temporary Undo: ' + e.message);
    return _sessionJournalPut(label, data);
  }
}`);
  text = replaceFunction(text, '_idbJournalGet', String.raw`async function _idbJournalGet(key){
  if(typeof key === 'string' && key.startsWith('session:')){
    const row = _sessionUndoJournal.get(key);
    return row ? structuredClone(row.snapshot) : null;
  }
  if(!_idbReady) throw new Error('IDB not ready for persistent journal key');
  return new Promise((resolve,reject)=>{
    const req = idbTx('nasscad_undo_journal','readonly').get(key);
    req.onsuccess = ()=> resolve(req.result ? req.result.snap : null);
    req.onerror = ()=> reject(req.error);
  });
}`);
  text = replaceFunction(text, '_idbJournalDelete', String.raw`function _idbJournalDelete(key){
  if(typeof key === 'string' && key.startsWith('session:')){
    const row = _sessionUndoJournal.get(key);
    if(row){ _sessionUndoBytes = Math.max(0, _sessionUndoBytes - row.bytes); _sessionUndoJournal.delete(key); }
    return;
  }
  if(!_idbReady) return;
  try{ idbTx('nasscad_undo_journal','readwrite').delete(key); }catch(e){}
}`);
  text = replaceFunction(text, 'idbJournalPurge', String.raw`async function idbJournalPurge(){
  _undoKeys=[]; _redoKeys=[]; _undoLabels={};
  _sessionUndoJournal.clear(); _sessionUndoBytes=0;
  _journalBusy=false;
  _updUndoBtns();
  if(!_idbReady) return;
  return new Promise(resolve=>{
    try{
      const req = idbTx('nasscad_undo_journal','readwrite').clear();
      req.onsuccess = resolve; req.onerror = resolve;
    }catch(e){ resolve(); }
  });
}`);
  text = patchOnce(text,
    "async function undoPush(label='action'){\n  const snap = _journalData();",
    "async function undoPush(label='action', capturedSnapshot){\n  const snap = capturedSnapshot || _journalData();");
  text = removeOnce(text, "  if(!_idbReady){ nasLog('WARN','undoPush: IDB not ready — skipped'); return; }\n");
  text = patchOnce(text, 'if(!_undoKeys.length || !_idbReady || _journalBusy || _csgBusy) return;', 'if(!_undoKeys.length || _journalBusy || _csgBusy) return;');
  text = patchOnce(text, 'if(!_redoKeys.length || !_idbReady || _journalBusy || _csgBusy) return;', 'if(!_redoKeys.length || _journalBusy || _csgBusy) return;');
  text = patchOnce(text, 'const busy = !_idbReady || _journalBusy || _csgBusy;', 'const busy = _journalBusy || _csgBusy;');
  text = patchOnce(text,
    "      idbSetStatus('✗ IDB error','var(--danger)');",
    "      _sessionUndoNotice();");
  text = patchOnce(text,
    "idbInit().catch(e=>nasLog('ERROR','IDB init: '+e.message));",
    "idbInit().catch(e=>{_sessionUndoNotice();nasLog('ERROR','IDB init: '+e.message);});");
  text = patchOnce(text,
    "idbInit().catch(e=>{_sessionUndoNotice();nasLog('ERROR','IDB init: '+e.message);});",
    "idbInit().catch(e=>{_sessionUndoNotice();_initWorker();nasLog('ERROR','IDB init: '+e.message);});");
  text = patchOnce(text,
    "  undoPush('CSG');\n\n  // [AUTO-EXPLODE PRÉ-UNION — Nass 24/07/2026]",
    "  const _csgUndoSnapshot = _journalData();\n\n  // [AUTO-EXPLODE PRÉ-UNION — Nass 24/07/2026]");
  text = patchOnce(text,
    "resultGeo = await _rawToGeo({ verts: _positions, idx: _indices, nrm: _r.nrm, topo: _r.topo, triKeys: _r.triKeys, meta: _meta }, document.getElementById('csg-spinner-sub'));\n\n          objCnt++;",
    "resultGeo = await _rawToGeo({ verts: _positions, idx: _indices, nrm: _r.nrm, topo: _r.topo, triKeys: _r.triKeys, meta: _meta }, document.getElementById('csg-spinner-sub'));\n\n          await undoPush('CSG', _csgUndoSnapshot);\n          objCnt++;");
  text = patchOnce(text,
    "if(!resultGeo || resultGeo.attributes.position.count === 0)\n            throw new Error('Empty boolean result — no output solid was produced');\n\n          // Créer le mesh preview + l'ajouter à la scène immédiatement\n          objCnt++;",
    "if(!resultGeo || resultGeo.attributes.position.count === 0)\n            throw new Error('Empty boolean result — no output solid was produced');\n\n          // Commit history only after the preview has valid geometry.\n          await undoPush('CSG', _csgUndoSnapshot);\n          // Créer le mesh preview + l'ajouter à la scène immédiatement\n          objCnt++;");
  text = patchOnce(text,
    "if(!resultGeo || resultGeo.attributes.position.count === 0)\n            throw new Error('Empty boolean result — no output solid was produced');\n\n          // Créer le mesh résultat\n          objCnt++;",
    "if(!resultGeo || resultGeo.attributes.position.count === 0)\n            throw new Error('Empty boolean result — no output solid was produced');\n\n          await undoPush('CSG', _csgUndoSnapshot);\n          // Créer le mesh résultat\n          objCnt++;");
  const menuScript = String.raw`<script>
(function(){
  const bar = document.getElementById('mbar');
  const prev = document.getElementById('mbar-prev');
  const more = document.getElementById('mbar-more');
  if(!bar || !prev || !more) return;
  function sync(){
    const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
    const overflow = max > 2;
    more.hidden = !overflow;
    prev.hidden = !overflow;
    if(!overflow){ bar.scrollLeft = 0; return; }
    prev.disabled = bar.scrollLeft <= 2;
    more.disabled = bar.scrollLeft >= max - 2;
  }
  prev.addEventListener('click', function(){bar.scrollBy({left:-Math.max(120,bar.clientWidth*.75),behavior:'smooth'});});
  more.addEventListener('click', function(){
    bar.scrollBy({left:Math.max(120,bar.clientWidth*.75),behavior:'smooth'});
  });
  bar.addEventListener('keydown', function(e){
    if(e.target!==bar || (e.key!=='ArrowLeft' && e.key!=='ArrowRight')) return;
    e.preventDefault();
    bar.scrollBy({left:(e.key==='ArrowRight'?1:-1)*Math.max(120,bar.clientWidth*.75),behavior:'smooth'});
  });
  bar.addEventListener('scroll', sync, {passive:true});
  window.addEventListener('resize', function(){requestAnimationFrame(sync);}, {passive:true});
  requestAnimationFrame(sync);
})();
</script>`;
  text = replaceScriptContaining(text, "const more = document.getElementById('mbar-more');", menuScript);
  text = patchOnce(text, '</body>', menuScript + '\n</body>');
  return text;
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
    text = adaptNasscadWorkspace(text);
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

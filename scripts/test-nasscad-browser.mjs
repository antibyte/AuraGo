import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const playwright = process.env.AURAGO_PLAYWRIGHT || (fs.existsSync('browser_automation_sidecar/node_modules/playwright-core')
  ? '../browser_automation_sidecar/node_modules/playwright-core' : 'playwright');
const {chromium} = require(playwright);
const root = path.resolve('internal/desktop/bundled_apps/nasscad');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'provenance.json')));
function htmlScriptInsertionPoint(html) {
  const tags = /<script\b[^>]*>|<\/script\s*>|<\/body\s*>|<\/html\s*>/gi;
  let inScript = false, bodyClose = -1, htmlClose = -1, match;
  while ((match = tags.exec(html)) !== null) {
    const tag = match[0].toLowerCase();
    if (inScript) {
      if (tag.startsWith('</script')) inScript = false;
      continue;
    }
    if (tag.startsWith('<script')) inScript = true;
    else if (tag.startsWith('</body')) bodyClose = match.index;
    else if (tag.startsWith('</html')) htmlClose = match.index;
  }
  return bodyClose >= 0 ? bodyClose : htmlClose >= 0 ? htmlClose : html.length;
}
// Exercise the monolithic workspace entry used by the Desktop seeder.
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
  (_, name) => `<script>\n${fs.readFileSync(path.join(root, name), 'utf8')}\n</script>`);
const manifoldSource = fs.readFileSync(path.join(root, 'nasscad-manifold-wasm.js'), 'utf8');
assert(!/<\/script/i.test(manifoldSource), 'Manifold loader must be safe to inline in the monolithic entry');
const bodyClose = htmlScriptInsertionPoint(html);
html = html.slice(0, bodyClose) + `<script>\n${manifoldSource}\n</script>\n` + html.slice(bodyClose);
assert(html.includes('globalThis._NASSCAD_MANIFOLD_WASM = {'), 'monolithic fixture must include the Manifold source');
const requests = [], denied = [], optionalMissing = [], errors = [];
const prefix = '/desktop-ticket/nasscad-browser-fixture/files/desktop/Apps/nasscad/';
const policy = fs.readFileSync('internal/server/server_routes_ui.go','utf8').match(/const desktopAppWorkspaceCSP = "([^"]+)"/)[1];
const server = http.createServer((req,res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
  if (!url.pathname.startsWith(prefix) || url.searchParams.has('desktop_token')) { denied.push(url.pathname); res.writeHead(403).end(); return; }
  const name = url.pathname.slice(prefix.length);
  if (!Object.hasOwn(manifest.files, name)) {
    if (name === 'opencascade.wasm.data.js') optionalMissing.push(name);
    else denied.push(name);
    res.writeHead(404).end();
    return;
  }
  requests.push(name);
  if (name === 'index.html') {
    const origin = 'http://' + req.headers.host;
    const csp = policy.replace("script-src ", "script-src " + origin + " ")
      .replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:8765 data:; worker-src blob:");
    res.setHeader('Content-Security-Policy', csp);
  }
  res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.html') ? 'text/html' : 'application/octet-stream');
  res.end(name === 'index.html' ? html : fs.readFileSync(path.join(root, name)));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
console.log('NASSCAD browser fixture: launching Chrome');
const browser = await chromium.launch({channel:'chrome',headless:true,timeout:30000});
console.log('NASSCAD browser fixture: Chrome launched');
try {
  const routeFixture = route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:' + server.address().port) return route.continue();
    if (url.origin === 'http://127.0.0.1:8765') return route.fulfill({status:503,body:'fixture: no native engine'});
    denied.push(url.origin);
    return route.abort();
  };
  const page = await browser.newPage({viewport:{width:1365,height:900}});
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => {errors.push(error.message);console.log('NASSCAD pageerror:', error.message);});
  page.on('console', message => {if(message.type()==='error')console.log('NASSCAD console error:', message.text());});
  await page.route('**/*', routeFixture);
  await page.goto(`http://127.0.0.1:${server.address().port}${prefix}index.html`);
  try { await page.waitForFunction(() => typeof addPrimitive === 'function' && typeof scene !== 'undefined'); }
  catch(error){console.log('NASSCAD app init diagnostics:', {errors,requests,denied});throw error;}
  console.log('NASSCAD browser fixture: app initialized');
  const manifoldState = await page.evaluate(() => ({
    has:!!globalThis._NASSCAD_MANIFOLD_WASM,
    type:typeof globalThis._NASSCAD_MANIFOLD_WASM,
    scriptCount:document.scripts.length,
    lastScript:document.scripts[document.scripts.length-1]?.textContent?.slice(0,100)
  }));
  assert.equal(manifoldState.has, true,
    'monolithic entry must provide the Manifold worker source before any CSG request: ' + JSON.stringify({manifoldState,errors,requests,denied}));
  assert(!requests.includes('nasscad-manifold-wasm.js'), 'monolithic entry must not fetch the Manifold sibling script');
  await page.waitForFunction(() => document.getElementById('idb-status')?.textContent.includes('Session Undo'));
  console.log('NASSCAD browser fixture: opaque IDB fallback ready');
  await page.waitForFunction(() => document.getElementById('csg-engine-tag')?.textContent === 'Manifold WASM', null, {timeout:5000});
  assert.equal(await page.evaluate(() => _wasmCsg), null,
    'the engine badge should settle before the lazy Manifold worker starts');
  const historyMode = await page.evaluate(() => ({origin:self.origin, idbReady:_idbReady, notice:document.getElementById('idb-status').title}));
  assert.equal(historyMode.origin, 'null', 'Undo fallback must be checked in the production-like opaque origin');
  assert.equal(historyMode.idbReady, false, 'fixture must exercise the no-IndexedDB path');
  assert.match(historyMode.notice, /clears when it closes/, 'temporary history must be explained');
  const describeScene = () => page.evaluate(() => objs.map(o => ({
    id:o.id, type:o.type, name:o.name,
    position:[o.mesh.position.x,o.mesh.position.y,o.mesh.position.z],
    rotation:[o.mesh.rotation.x,o.mesh.rotation.y,o.mesh.rotation.z],
    scale:[o.mesh.scale.x,o.mesh.scale.y,o.mesh.scale.z],
    size:new THREE.Box3().setFromObject(o.mesh).getSize(new THREE.Vector3()).toArray(),
    sphereRes:o.sphereRes, primRes:o.primRes, genType:o.genType, genParams:o.genParams
  })));
  const waitJournal = () => page.waitForFunction(() => !_journalBusy && !_journalQueue.length);
  assert.equal(await page.evaluate(() => {addPrimitive('cube'); return objs.length;}), 1);
  await waitJournal();
  const cubeState = await describeScene();
  assert.equal(cubeState[0].type, 'cube');
  assert(cubeState[0].size.every(size => Math.abs(size - 20) < 0.01), 'Undo fixture cube must be 20mm');
  assert.equal(await page.evaluate(() => {addPrimitive('sphere'); return objs.length;}), 2);
  await waitJournal();
  const twoBodies = await describeScene();
  assert.equal(twoBodies[1].type, 'sphere');
  assert(twoBodies[1].size.every(size => Math.abs(size - 20) < 0.01), 'Undo fixture sphere must be 20mm');
  assert.equal(await page.locator('#btn-undo').isDisabled(), false, 'Undo must enable without IndexedDB');
  await page.locator('#btn-undo').click();
  await page.waitForFunction(() => objs.length === 1 && _redoKeys.length === 1 && !_journalBusy);
  console.log('NASSCAD browser fixture: Undo one passed');
  assert.deepEqual(await describeScene(), cubeState, 'first Undo must restore the 20mm cube');
  await page.locator('#btn-undo').click();
  await page.waitForFunction(() => objs.length === 0 && _redoKeys.length === 2 && !_journalBusy);
  console.log('NASSCAD browser fixture: Undo two passed');
  await page.locator('#btn-redo').click();
  await page.waitForFunction(() => objs.length === 1 && _undoKeys.length === 1 && !_journalBusy);
  console.log('NASSCAD browser fixture: Redo one passed');
  assert.deepEqual(await describeScene(), cubeState, 'first Redo must restore the same cube parameters');
  await page.locator('#btn-redo').click();
  await page.waitForFunction(() => objs.length === 2 && _undoKeys.length === 2 && !_journalBusy);
  console.log('NASSCAD browser fixture: Redo two passed');
  assert.deepEqual(await describeScene(), twoBodies, 'second Redo must restore the same sphere and cube parameters');
  await page.evaluate(async () => {
    objs.forEach(o => {scene.remove(o.mesh);o.mesh.geometry.dispose();_matAll(o.mesh.material).forEach(m=>m.dispose());});
    objs=[];selObjs=[];objCnt=0;_csgTree.clear();
    if(typeof _msrDimsLoad === 'function') _msrDimsLoad(null);
    await idbJournalPurge();
    updProps();updOList();updStats();
  });
  await page.waitForFunction(() => objs.length === 0 && !_undoKeys.length && !_redoKeys.length);

  for (const viewport of [{width:1280,height:720},{width:359,height:640}]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => !document.getElementById('mbar-more')?.hidden);
    await page.evaluate(() => {document.getElementById('mbar').scrollLeft = 0;});
    const menuTargets = [
      '.mi[onclick="toggleLogWin()"]',
      '.mi[onclick="showScriptEditor()"]',
      '.mi[onclick="showHelp()"]',
      '#thm-btn'
    ];
    for (const selector of menuTargets) {
      const target = page.locator(selector);
      let rect = null;
      for (let attempt=0;attempt<10;attempt++) {
        rect = await target.boundingBox();
        if (rect && rect.x >= 0 && rect.x + rect.width <= viewport.width) break;
        const nav = page.locator(rect && rect.x < 0 ? '#mbar-prev' : '#mbar-more');
        assert.equal(await nav.isDisabled(), false, `${selector} is outside the scrollable menu at ${viewport.width}px`);
        await nav.click();
        await page.waitForTimeout(300);
      }
      rect = await target.boundingBox();
      assert(rect && rect.x >= 0 && rect.x + rect.width <= viewport.width,
        `${selector} must be reachable at ${viewport.width}px`);
    }
    await page.locator('.mi[onclick="showHelp()"]') .click();
    assert.equal(await page.locator('#help-overlay').evaluate(el => getComputedStyle(el).display), 'flex');
    await page.evaluate(() => hideHelp());
    const objectPanel = await page.locator('#opn').boundingBox();
    assert(objectPanel && objectPanel.x >= 0 && objectPanel.x + objectPanel.width <= viewport.width,
      `Objects panel must stay inside the app at ${viewport.width}px`);
    console.log(`NASSCAD browser fixture: menu and Objects panel passed at ${viewport.width}px`);
  }
  await page.setViewportSize({width:1365,height:900});
  await page.waitForFunction(() => document.getElementById('mbar').clientWidth > 1000);
  if (process.env.AURAGO_NASSCAD_FOCUS === '1') {
    console.log('NASSCAD focused browser passed opaque-origin session Undo/Redo and 1280px/359px menu and object-panel reachability');
  } else {
  assert.equal(await page.evaluate(() => {addPrimitive('cube'); return objs.length;}), 1);
  await waitJournal();
  await page.evaluate(() => _wasmCsgLoadScript());
  assert.equal(await page.evaluate(() => !!globalThis._NASSCAD_MANIFOLD_WASM), true);
  assert(!requests.includes('nasscad-manifold-wasm.js'), 'lazy Manifold load must reuse the inline source');
  await page.evaluate(() => {
    addPrimitive('sphere');
    objs[1].mesh.position.x = 10;
    objs[1].mesh.updateMatrixWorld(true);
    selObj(objs[0], true);
  });
  const failedCSG = await page.evaluate(async () => {
    const before = {undo:_undoKeys.length,redo:_redoKeys.length,objects:objs.length,objCnt};
    const original = _medusaRequire;
    _medusaRequire = async () => { throw new Error('fixture: CSG engine unavailable'); };
    try { await doCSG('subtract'); } finally { _medusaRequire = original; }
    await new Promise(resolve => {
      const poll = () => !_journalBusy && !_journalQueue.length ? resolve() : setTimeout(poll, 0);
      poll();
    });
    return {before,after:{undo:_undoKeys.length,redo:_redoKeys.length,objects:objs.length,objCnt}};
  });
  assert.deepEqual(failedCSG.after, failedCSG.before,
    'failed subtraction must preserve both source objects and Undo/Redo history');
  await page.evaluate(() => doCSG('subtract'));
  await page.waitForFunction(() => !_csgBusy);
  assert.equal(await page.evaluate(() => _undoKeys.length), failedCSG.after.undo + 1,
    'successful subtraction must add exactly one undo step');
  const opaqueCsg = await page.evaluate(() => ({
    origin: self.origin,
    engine: _csgEngine,
    badge: document.getElementById('csg-engine-tag')?.textContent,
    results: objs.filter(o => o.type === 'csg').map(o => ({
      name: o.name,
      vertices: o.mesh.geometry.attributes.position.count,
      faces: o.mesh.geometry.index ? o.mesh.geometry.index.count / 3 : o.mesh.geometry.attributes.position.count / 3
    })),
    status: document.getElementById('csg-info')?.textContent.trim()
  }));
  assert.equal(opaqueCsg.origin, 'null', 'CSG fallback must be checked in the production-like opaque origin');
  assert.equal(opaqueCsg.engine, 'wasm', 'opaque-origin CSG must select the bundled WASM engine when MEDUSA is unavailable: ' + JSON.stringify(opaqueCsg));
  assert.equal(opaqueCsg.badge, 'Manifold WASM', 'opaque-origin fallback must report the active engine');
  assert.equal(opaqueCsg.results.length, 1, 'opaque-origin subtraction must produce a geometry result');
  assert(opaqueCsg.results[0].vertices > 0 && opaqueCsg.results[0].faces > 0, 'opaque-origin subtraction result must contain geometry');
  await page.evaluate(() => _ifcGetApi());
  const downloads=[];page.on('download',item=>downloads.push(item.suggestedFilename()));
  const emailExports=await page.evaluate(async()=>{
    const rows=[];
    for(const format of ['project','stl','stl-ascii','3mf','glb','glb-draco','obj','ply','ifc']){
      const files=await AuraNasscadEmail.createFiles(format);
      if(files.length!==1)throw Error('missing '+format+' mail artifact');
      const file=files[0],bytes=new Uint8Array(await file.arrayBuffer());
      rows.push({format,name:file.name,type:file.type,size:file.size,head:Array.from(bytes.slice(0,32))});
    }
    return rows;
  });
  for(const format of ['step','svg','dxf']){
    await page.evaluate(format=>{window.emailTask=AuraNasscadEmail.createFiles(format);},format);
    const modal=page.locator(format==='step'?'#step-export-modal':'#sxdlg');
    await modal.waitFor({state:'visible'});
    if(format!=='step')await page.locator('#sxval').fill('5');
    const row=await page.evaluate(async format=>{
      if(format==='step')await doStepExport();else await _doSectionExp(format);
      const files=await window.emailTask;
      if(files.length!==1)throw Error('missing '+format+' mail artifact');
      const file=files[0],bytes=new Uint8Array(await file.arrayBuffer());
      return {format,name:file.name,type:file.type,size:file.size,head:Array.from(bytes.slice(0,32))};
    },format);
    emailExports.push(row);
  }
  await page.evaluate(()=>{window.emailTask=AuraNasscadEmail.createFiles('step');});
  await page.locator('#step-export-modal').waitFor({state:'visible'});
  await page.evaluate(()=>cancelStepExportModal());
  assert.equal(await page.evaluate(()=>window.emailTask),false,'cancelled export created files');
  assert.equal(emailExports.length,12);
  for(const row of emailExports)assert(row.size>0&&row.name&&row.type,'incomplete '+row.format+' artifact');
  const header=format=>Buffer.from(emailExports.find(row=>row.format===format).head);
  assert.equal(header('3mf').subarray(0,2).toString(),'PK');
  assert.equal(header('glb').subarray(0,4).toString(),'glTF');
  assert.equal(header('glb-draco').subarray(0,4).toString(),'glTF');
  assert.equal(header('ply').subarray(0,3).toString(),'ply');
  assert(header('ifc').toString().startsWith('ISO-10303-21;'));
  assert(header('step').toString().startsWith('ISO-10303-21;'));
  assert(header('svg').toString().startsWith('<?xml'));
  assert(header('dxf').toString().includes('SECTION'));
  assert(emailExports.find(row=>row.format==='svg').name.includes('Y5mm'));
  assert(!requests.includes('nasscad-openscad-worker.js'), 'OpenSCAD must load on demand');
  assert.equal(await page.evaluate(() => self.origin), 'null', 'Desktop frame must stay opaque');
  await page.locator('#oscad-mi').click();
  await page.waitForFunction(() => /Compile and preview finished|ERROR:/.test(document.body.innerText), null, {timeout: 60000});
  const result = await page.evaluate(async () => {
    const state = NASSOpenSCAD._state;
    const editor = document.querySelector('.osc-ed');
    const capture = () => ({
      vertices: state.obj?.mesh.geometry.getAttribute('position').count || 0,
      error: state.runErr, type: state.obj?.genType, mode: state.lastMode,
      log: document.body.innerText.split('\n').filter(s=>s.includes('ERROR:')).slice(-3)
    });
    const preview = capture();
    editor.value = 'include <BOSL2/std.scad>\ncuboid([12,8,4],rounding=1,$fn=16);';
    await NASSOpenSCAD.run('render');
    const render = capture();
    editor.value = 'linear_extrude(2) text("CAD",size=5);';
    await NASSOpenSCAD.run('render');
    return [preview,render,capture()];
  });
  for (const [i,row] of result.entries()) {
    assert(!row.error && row.type === 'openscad' && row.vertices > 0, 'OpenSCAD job ' + i + ': ' + JSON.stringify(row));
    assert.equal(row.mode,i === 0 ? 'preview' : 'render');
  }
  assert.notEqual(result[0].vertices,result[1].vertices,'BOSL2 did not change the preview');
  assert.notEqual(result[1].vertices,result[2].vertices,'OpenSCAD results did not change');
  page.once('dialog', dialog => dialog.accept());
  await page.evaluate(() => {
    const option = document.querySelector('option[value$="Basics/CSG"]');
    option.selected = true;
    option.closest('select').dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(() => NASSOpenSCAD._state.name === 'CSG');
  assert(requests.includes('nasscad-openscad-worker.js') && requests.includes('nasscad-openscad-examples.js'));
  assert.deepEqual(downloads,[],'preparing email must never start a browser download');
  for (const name of ['web-ifc-api-iife.js','nasscad-ifc-wasm.js']) assert(requests.includes(name), `${name} did not load`);
  assert(!requests.includes('nasscad-manifold-wasm.js'), 'Manifold loader must stay inline and avoid a sibling request');
  assert.deepEqual(denied, [], 'dynamic assets lost the workspace access token');
  assert(optionalMissing.every(name => name === 'opencascade.wasm.data.js'), 'unexpected optional asset request: ' + JSON.stringify(optionalMissing));
  assert.deepEqual(errors, [], 'NASSCAD raised browser errors');
  console.log('NASSCAD browser passed opaque-origin MEDUSA/WASM subtraction, startup, 12 attachment formats, cancellation, OpenSCAD preview, render, BOSL2, fonts, examples and ticketed assets');
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

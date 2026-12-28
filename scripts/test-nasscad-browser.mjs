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
// Exercise the monolithic workspace entry used by the Desktop seeder.
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
  (_, name) => `<script>\n${fs.readFileSync(path.join(root, name), 'utf8')}\n</script>`);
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
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const routeFixture = route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1:' + server.address().port) return route.continue();
    if (url.origin === 'http://127.0.0.1:8765') return route.fulfill({status:503,body:'fixture: no native engine'});
    denied.push(url.origin);
    return route.abort();
  };
  const page = await browser.newPage({viewport:{width:1365,height:900}});
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', routeFixture);
  await page.goto(`http://127.0.0.1:${server.address().port}${prefix}index.html`);
  await page.waitForFunction(() => typeof addPrimitive === 'function' && typeof scene !== 'undefined');
  assert.equal(await page.evaluate(() => {addPrimitive('cube'); return objs.length;}), 1);
  await page.evaluate(() => _wasmCsgLoadScript());
  assert.equal(await page.evaluate(() => !!globalThis._NASSCAD_MANIFOLD_WASM), true);
  await page.evaluate(() => {
    addPrimitive('sphere');
    objs[1].mesh.position.x = 10;
    objs[1].mesh.updateMatrixWorld(true);
    selObj(objs[0], true);
  });
  await page.evaluate(() => doCSG('subtract'));
  await page.waitForFunction(() => !_csgBusy);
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
  for (const name of ['nasscad-manifold-wasm.js','web-ifc-api-iife.js','nasscad-ifc-wasm.js']) assert(requests.includes(name), `${name} did not load`);
  assert.deepEqual(denied, [], 'dynamic assets lost the workspace access token');
  assert(optionalMissing.every(name => name === 'opencascade.wasm.data.js'), 'unexpected optional asset request: ' + JSON.stringify(optionalMissing));
  assert.deepEqual(errors, [], 'NASSCAD raised browser errors');
  console.log('NASSCAD browser passed opaque-origin MEDUSA/WASM subtraction, startup, 12 attachment formats, cancellation, OpenSCAD preview, render, BOSL2, fonts, examples and ticketed assets');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

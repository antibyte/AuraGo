// Build and open the standalone releases without a server or network access.
// Keep the HTML players and screen captures under ignored reports/ for manual review.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import path from 'node:path';
import { launchChrome } from '../wasbas-manual/chrome.mjs';
import { REPO_ROOT } from './node-host.mjs';

const ui = path.join(REPO_ROOT,'ui');
const reports = path.join(REPO_ROOT,'reports','wasbas-physics');
mkdirSync(reports,{recursive:true});
const labels = JSON.parse(readFileSync(path.join(ui,'lang/wasbas/de.json')));
const t = name => labels[name] || name;
globalThis.window = globalThis;
globalThis.WasBasIDE = {};
globalThis.fetch = async url => new Response(readFileSync(path.join(ui, new URL(url,'http://localhost').pathname)));
vm.runInThisContext(readFileSync(path.join(ui,'js/desktop/apps/wasbas/wasbas-export.js'),'utf8'));
const { runtime, application } = WasBasIDE.exportUtil;
async function pack(name) {
  const wasm = path.join(reports,name + '.wasm');
  const folder = 'internal/wasbas/examples/' + name.toLowerCase();
  execFileSync('go', ['run','./cmd/wasbas-dev','build','--profile','release','--passes','default,-simd','-o',wasm,folder],
    {cwd:REPO_ROOT,stdio:'inherit'});
  const bytes = readFileSync(wasm);
  unlinkSync(wasm);
  const imports = WebAssembly.Module.imports(await WebAssembly.compile(bytes)).map(x => x.module+'.'+x.name);
  const resources = await runtime(imports, new AbortController().signal, false, t);
  const scalar = {wasm_b64:bytes.toString('base64'), imports};
  const page = await application(name,'de',{scalar,simd:null,assets:{}},resources,t,s=>String(s)).text();
  const flat = name === 'Pinwheel' || name === 'Moonhop';
  assert.equal(resources.doc.includes('WasBasRapier2D='), flat);
  assert.equal(resources.doc.includes('WasBasThree='), !flat);
  assert.ok(resources.licenses.includes('@dimforge/rapier2d-compat'));
  const dest = path.join(reports,name+'.html');
  writeFileSync(dest,page);
  return pathToFileURL(dest).href;
}

async function check(browser, name) {
  const src = await pack(name);
  const page = await browser.newPage();
  await page.setViewport(1024,672);
  await page.call('Network.enable',{});
  await page.call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await page.navigate(src);
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const status = () => page.evaluate("document.getElementById('status').textContent");
  for (let i=0;i<100 && !(await status()).includes(t('wasbas.run.running'));i++) await wait(100);
  const capture = async suffix => {
    const {data} = await page.call('Page.captureScreenshot',{format:'png'});
    const bytes = Buffer.from(data,'base64');
    writeFileSync(path.join(reports,name+suffix+'.png'),bytes);
    assert.ok(bytes.length>8000, name+' is blank: '+await status());
    return data;
  };
  await wait(650);
  const before = await capture('');
  const click = async (x,y) => {
    for (const type of ['mousePressed','mouseReleased']) {
      await page.call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      await wait(100);
    }
  };
  await click(496,285);
  await wait(1350);
  assert.notEqual(await capture('-action'),before);
  await page.setViewport(390,844);
  await wait(400);
  await capture('-portrait');
  const state = await status();
  assert.ok(state.includes(t('wasbas.run.running')),name+' status '+state);
  assert.equal(page.errors.length,0,String(page.errors).slice(0,200));
  console.log(name, state, 'offline desktop and portrait OK');
}

const demos = ['Pinwheel','Breakwater','Moonhop','Starbowl'];
const selected = process.argv.slice(2);
for (const name of selected) assert.ok(demos.includes(name), 'unknown physics demo: '+name);
const browser = await launchChrome();
try {
  for (const name of selected.length ? selected : demos) await check(browser,name);
} finally { await browser.close(); }

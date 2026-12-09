// Screenshot stage of the handbook build (Part 0 §5.3, §9.5, H-17). Every graphics example whose
// img/ex-<hash>.png is not in ui/wasbas-manual yet is written to ctx.tmpDir, compiled with
// `<ctx.wasbasDev> build --profile release`, and run by shot.html in headless Chrome for exactly its frames. The
// canvas is stored in ctx.outputs as a PNG at the canvas size. Existing files are kept, because the image name
// hashes the files and the frame count. Errors are thrown as "<source>:<line>: <message>" (CR-M3-1).
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {launchChrome} from './chrome.mjs';
import {startServer} from './serve.mjs';

const IMAGE_RE = /^img\/ex-[0-9a-f]{16}\.png$/;
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.bas$/;
const SHOT_TIMEOUT_MS = 120000;
const COMPILE_TIMEOUT_MS = 120000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function examplesOf(ctx) {
  const examples = ctx.examples;
  if (Array.isArray(examples)) return examples;
  return examples && Array.isArray(examples.examples) ? examples.examples : [];
}

function where(example) {
  return (example.source || '?') + ':' + (example.line || 0);
}

function compile(ctx, example, projectDir, wasmPath, mapPath) {
  const args = ['build', '--profile', 'release', '-o', wasmPath, '--map', mapPath, projectDir];
  return new Promise((resolve, reject) => {
    execFile(ctx.wasbasDev, args, {windowsHide: true, timeout: COMPILE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024}, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(where(example) + ': example ' + example.id + ' does not compile for its screenshot: ' + String(stderr || err.message).trim()));
      } else {
        resolve();
      }
    });
  });
}

// renderScreenshots(ctx) → {rendered, kept}. It starts Chrome only when at least one image is missing.
export async function renderScreenshots(ctx) {
  const todo = [];
  const seen = new Set();
  let kept = 0;
  for (const example of examplesOf(ctx)) {
    if (example.mode !== 'graphics') continue;
    if (typeof example.image !== 'string' || !IMAGE_RE.test(example.image)) {
      throw new Error(where(example) + ': graphics example ' + example.id + ' has no image name of the form img/ex-<16 hex digits>.png');
    }
    if (seen.has(example.image)) continue;
    seen.add(example.image);
    if (fs.existsSync(path.join(ctx.outDir, example.image))) kept++;
    else todo.push(example);
  }
  if (todo.length === 0) return {rendered: 0, kept};
  if (!ctx.wasbasDev) throw new Error('screenshots: ctx.wasbasDev is not set');

  const server = await startServer(ctx);
  let browser = null;
  try {
    browser = await launchChrome({log: ctx.log});
    const page = await browser.newPage();
    await page.navigate(server.origin + '/__wbm/shot.html');
    const ready = await page.evaluate('typeof globalThis.wbmShot === "object" && typeof globalThis.WasBasRuntime === "object" && typeof globalThis.WasBasRuntime.createRunnerSession === "function"');
    if (ready !== true) {
      throw new Error('screenshots: shot.html did not load the WasBas runtime' + (page.errors.length ? ': ' + page.errors[0] : ''));
    }
    for (let n = 0; n < todo.length; n++) {
      const example = todo[n];
      const files = Array.isArray(example.files) ? example.files : [];
      if (files.length === 0) throw new Error(where(example) + ': graphics example ' + example.id + ' has no files');
      const dir = path.join(ctx.tmpDir, 'shots', String(n + 1));
      const project = path.join(dir, 'project');
      fs.mkdirSync(project, {recursive: true});
      for (const file of files) {
        if (typeof file.name !== 'string' || !FILE_RE.test(file.name)) {
          throw new Error(where(example) + ': example ' + example.id + ' has a bad file name ' + JSON.stringify(file.name));
        }
        fs.writeFileSync(path.join(project, file.name), String(file.text), 'utf8');
      }
      await compile(ctx, example, project, path.join(dir, 'prog.wasm'), path.join(dir, 'prog.map.json'));
      const base = '/__tmp/shots/' + (n + 1) + '/';
      const spec = {
        wasm: base + 'prog.wasm',
        map: base + 'prog.map.json',
        frames: example.frames > 0 ? example.frames : 1,
        stdin: typeof example.stdin === 'string' && example.stdin !== '' ? example.stdin.split('\n') : [],
        keys: typeof example.keys === 'string' ? example.keys : '',
        hold: Array.isArray(example.hold) ? example.hold : [],
        assets: '/__assets/',
      };
      const result = await page.evaluate('globalThis.wbmShot.run(' + JSON.stringify(spec) + ')', SHOT_TIMEOUT_MS);
      if (!result || result.ok !== true) {
        throw new Error(where(example) + ': screenshot of ' + example.id + ' failed: ' + (result && result.error ? result.error : 'no result'));
      }
      const png = Buffer.from(String(result.png), 'base64');
      if (png.length <= PNG_SIGNATURE.length || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        throw new Error(where(example) + ': screenshot of ' + example.id + ' is not a PNG');
      }
      ctx.outputs.set(example.image, png);
      ctx.log('screenshot ' + example.image + ': ' + example.id + ', ' + result.width + 'x' + result.height + ', ' + result.status + ' after ' + result.frames + ' frames');
    }
    return {rendered: todo.length, kept};
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}

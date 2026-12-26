// Opt-in local Chrome check. Build real Release programs and inspect each
// displayed frame, including an empty frame after a world render.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launchChrome } from '../wasbas-manual/chrome.mjs';
import { REPO_ROOT, RUNTIME_DIR, RUNTIME_FILES, VENDOR_DIR, runModule } from './node-host.mjs';

const tmp = mkdtempSync(path.join(tmpdir(), 'wasbas-effects-'));

function program(world, distortion = false) {
  const bas = path.join(tmp, 'main.bas');
  const wasm = path.join(tmp, 'main.wasm');
  const setup = world ? `Dim cam As Integer = CreateCamera(42)
PositionEntity cam, 1, 1.25, 4
LookAt cam, 0, 0, 0` : '';
  const draw = world ? `Effect3D EffectName3D(i), 0, 0, 0, 1.1, 0.39
    RenderWorld cam` : `Cls 0
    Effect2D EffectName2D(i), 128, 96, 72, 0.39`;
  // An opaque cube contains the entire reactor. Its image must be unchanged
  // by the queued effects. The 2D probes exercise draw order and state changes.
  const visibility = world ? `Dim box As Integer = CreateCube()
ScaleEntity box, 4, 4, 4
EntityEmissive box, &H2383A1, 1
RenderWorld cam
Flip
Effect3D "reactor", 0, 0, 0, 0.6, 0.39
RenderWorld cam
Flip` : `Effect2D "spellcast", 128, 96, 72, 0.39
Rect 0, 0, 256, 192, 0
Flip
Cls 0
Camera 3000, 3000, 1, 0
Effect2D "fire", 128, 96, 72, 0.39
CameraOff
SetAlpha 0
Effect2D "sparkles", 128, 96, 72, 0.39
SetAlpha 1
Flip`;
  writeFileSync(bas, distortion ? `Screen 256, 192
Sub Pattern()
    Cls &H0D2040
    For j As Integer = 0 To 19
        Line 0, j*13 - 56, 256, j*13 + 36, &H32E3CD
        Line j*15, 0, j*15 - 25, 192, &H3378B4
    Next
    Circle 132, 96, 54, &HFF9061, False
    Circle 93, 90, 22, &HF95965
    Circle 143, 111, 32, &H38D3CC
    TextSize 26
    DrawText 98, 79, "FX", &HFFFFFF
End Sub
For i As Integer = 31 To 50
    Pattern
    Effect2D EffectName2D(i), 128, 96, 88, 0.39
    Flip
Next
Pattern
Flip
SetAlpha 0
Effect2D "swirl", 128, 96, 88, 0.39
SetAlpha 1
Camera 3000, 3000, 1, 0
Effect2D "smudge", 128, 96, 88, 0.39
CameraOff
Flip
Camera 25, 35, 2, 0
Effect2D "swirl", 25, 35, 44, 0.39
CameraOff
Flip
Pattern
Effect2D "blur", 128, 96, 88, 0.39
Effect2D "swirl", 128, 96, 88, 0.39
Flip
Pattern
Effect2D "swirl", 128, 96, 88, 0.39
Effect2D "blur", 128, 96, 88, 0.39
Flip
Cls &H2C527A
Flip
For i As Integer = 31 To 50
    Effect2D EffectName2D(i), 128, 96, 88, 0.39, &HFF0000
Next
Flip
Cls 0
Effect2D "fire", 128, 96, 64, 0.39
Effect2D "wave", 128, 96, 88, 0.39
Rect 0, 0, 256, 192, 0
Flip
` : `Screen 256, 192
${setup}
For i As Integer = 1 To 30
    ${draw}
    Flip
Next
${world ? 'RenderWorld cam' : 'Cls 0'}
Flip
${visibility}
`);
  execFileSync('go', ['run', './cmd/wasbas-dev', 'build', '--profile', 'release', '-o', wasm, bas], { cwd: REPO_ROOT });
  return readFileSync(wasm);
}

async function render(base64, canvas2d, thumbnails, distortion) {
  const R = globalThis.WasBasRuntime;
  const canvas = document.createElement('canvas');
  const device = canvas2d ? R.createCanvasDevice(canvas) : R.createWebGLDevice(canvas);
  if (!device) throw new Error('WebGL2 required for the effects test');
  const host = R.createHost({ gfxDevice: device, fuel: 1000000 });
  const wasm = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const { instance } = await WebAssembly.instantiate(wasm, host.imports);
  const ex = instance.exports;
  host.bind(ex);
  ex.wb_set_fuel(host.fuel);
  const copy = document.createElement('canvas');
  copy.width = 256;
  copy.height = 192;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  const frames = [];
  const sheet = document.createElement('canvas');
  sheet.width = 5 * 96;
  sheet.height = (distortion ? 4 : 6) * 72;
  const tiles = sheet.getContext('2d');
  tiles.imageSmoothingQuality = 'high';
  let status = ex.wb_main();
  while (status === 1) {
    if (host.pending.kind === 'flip') {
      device.present();
      ctx.drawImage(canvas, 0, 0);
      const data = ctx.getImageData(0, 0, 256, 192).data;
      if (distortion && (frames.length === 25 || frames.length === 26)) {
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 44 || data[i+1] !== 82 || data[i+2] !== 122 || data[i+3] !== 255) {
            throw new Error('flat colour changed at pixel ' + i/4 + ' in frame ' + frames.length);
          }
        }
      }
      let lit = 0, checksum = 0, outside = 0;
      for (let i = 0; i < data.length; i += 4) {
        const rgb = data[i] + data[i + 1] + data[i + 2];
        if (rgb > 48) lit++;
        checksum = (Math.imul(checksum, 31) + rgb) | 0;
        if (distortion && ((i/4)%256-127.5)**2 + (Math.floor(i/1024)-95.5)**2 >= 88**2) {
          outside = (Math.imul(outside, 31) + rgb) | 0;
        }
      }
      if (thumbnails && frames.length < (distortion ? 20 : 30)) {
        tiles.drawImage(copy, (frames.length % 5) * 96, Math.floor(frames.length / 5) * 72, 96, 72);
      }
      frames.push({ lit, checksum, outside });
      if (!canvas2d && device.context().getError()) throw new Error('WebGL error at frame ' + frames.length);
    }
    await host.perform();
    ex.wb_set_fuel(host.fuel);
    status = ex.wb_resume();
  }
  if (host.g3d) R.g3dRender.dispose(host.g3d);
  return { frames, image: thumbnails && sheet.toDataURL('image/webp', 0.92) };
}

async function check(browser, bytes, label, canvas2d = false, distortion = false) {
  const page = await browser.newPage();
  try {
    const load = (dir, file) => page.evaluate(readFileSync(path.join(dir, file), 'utf8') + '\n;void 0');
    for (const file of RUNTIME_FILES) await load(RUNTIME_DIR, file);
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map(row => row.module);
    const list = await page.evaluate(`WasBasRuntime.scriptsFor(${JSON.stringify(imports)},true)`);
    assert.equal(list.some(row => row.file === 'effects.js'), true);
    assert.equal(list.some(row => row.dir === 'vendor'), label === '3D');
    for (const { dir, file } of list) await load(dir === 'vendor' ? VENDOR_DIR : RUNTIME_DIR, file);
    const thumbs = !canvas2d && (process.argv.includes('--thumbnails') || (distortion && process.argv.includes('--distortion-thumbnails')));
    const { frames, image } = await page.evaluate(`(${render})('${bytes.toString('base64')}',${canvas2d},${thumbs},${distortion})`, 120000);
    assert.deepEqual(page.errors, []);
    if (distortion) {
      assert.equal(frames.length, 28);
      assert.equal(new Set(frames.slice(0, 21).map(f => f.checksum)).size, 21, 'identical or empty distortion');
      assert.equal(new Set(frames.slice(0, 25).map(f => f.outside)).size, 1, 'pixels outside the lens changed');
      assert.deepEqual(frames[20], frames[21], 'camera or zero alpha');
      assert.deepEqual(frames[22], frames[6], 'camera did not scale and translate swirl');
      assert.notEqual(frames[23].checksum, frames[24].checksum, 'ignored layer order');
      assert.deepEqual(frames[25], frames[26], 'distortions must preserve a constant colour');
      assert.equal(frames[27].lit, 0, 'later draw was distorted');
      if (thumbs) writeFileSync(path.join(REPO_ROOT, 'ui/img/wasbas-effects-distort.webp'), Buffer.from(image.split(',')[1], 'base64'));
      console.log(label + ': 20 different, colourless lenses, clipped, ordered and camera-aware');
      return;
    }
    assert.equal(frames.length, 33);
    const [before, after] = frames.splice(31);
    if (label === '3D') {
      assert.ok(before.lit > 100, 'occluder is missing');
      assert.deepEqual(after, before, 'effect visible through the opaque cube');
    } else {
      assert.equal(before.lit, 0, label + ' drew over a later rectangle');
      assert.equal(after.lit, 0, label + ' ignored Camera or SetAlpha');
    }
    assert.equal(frames.pop().lit, 0, label + ' leaked into the next frame');
    frames.forEach(({ lit }, index) => assert.ok(lit > 8, label + ' blank preset ' + (index + 1)));
    assert.equal(new Set(frames.map(f => f.checksum)).size, 30, label + ' duplicate frames');
    if (thumbs) {
      assert.match(image, /^data:image\/webp;base64,/);
      const filename = label === '3D' ? 'wasbas-effects-3d.webp' : 'wasbas-effects-2d.webp';
      writeFileSync(path.join(REPO_ROOT, 'ui', 'img', filename), Buffer.from(image.split(',')[1], 'base64'));
    }
    console.log(label + ': 30 distinct effects, clean next frame and correct visibility');
  } finally {
    await page.close();
  }
}

// Drive the unmodified Release games on the headless 60 Hz clock. Check
// gameplay outcomes separately from the short command-by-command goldens.
async function playGame(id, lost, won) {
  const wasm = path.join(tmp, id + '.wasm');
  execFileSync('go', ['run', './cmd/wasbas-dev', 'build', '--profile', 'release', '-o', wasm,
    'internal/wasbas/examples/' + id], { cwd: REPO_ROOT });
  const bytes = readFileSync(wasm);
  const event = (frame, key, hold = 1) => ({ frame, key, hold });
  const play = async (maxFrames, ...events) => {
    const result = await runModule(bytes, {
      maxFrames, recordCommands: true, keyEvents: [event(0, 'ENTER'), ...events],
    });
    assert.equal(result.stop, 'frame_limit', id + ': ' + JSON.stringify(result.error || result.detail));
    return result.commands.last.filter(c => c.name === 'wb_gfx.draw_text').map(c => c.args[2]);
  };
  assert.ok((await play(20, event(5, 'P'))).includes('PAUSED'), id + ' did not pause');
  assert.ok((await play(1300)).includes(lost), id + ' should lose without input');
  const restarted = await play(1320, event(1302, 'ENTER'));
  assert.ok(!restarted.includes(lost) && restarted.includes('0'), id + ' did not reset the score');
  if (id === 'emberward') {
    const nova = Array.from({ length: 48 }, (_, i) => event(175 + 51 * i, 'SPACE'));
    const end = await play(2850, event(2, 'Z', 2800), event(2, 'RIGHT', 2800), ...nova);
    assert.ok(end.includes(won), 'lance and nova did not clear the three waves');
  } else {
    let lane = 0, seconds = 0;
    const turns = [];
    // Follow every cyan gate, including two-lane switches as speed increases.
    for (let n = 0; n < 32; n++) {
      const target = (n * 7 + Math.floor(n / 3) + 2) % 3 - 1;
      let frame = Math.round(seconds * 60) + 6;
      while (lane !== target) {
        turns.push(event(frame, lane < target ? 'RIGHT' : 'LEFT'));
        lane += Math.sign(target - lane);
        frame += 5;
      }
      seconds += 16 / (10.8 + n * 0.26);
    }
    const end = await play(2440, ...turns);
    assert.ok(end.includes(won) && end.includes('15000'), 'expected all 32 rings and the max combo score');
  }
  console.log(id + ': pause, defeat, restart and victory OK');
}

try {
  await playGame('emberward', 'CORE LOST', 'WARD SECURED');
  await playGame('riftrush', 'HULL BREACH', 'RIFT CLEARED');
  const two = program(false);
  const three = program(true);
  const lenses = program(false, true);
  const browser = await launchChrome();
  try {
    await check(browser, lenses, 'WebGL2', false, true);
    await check(browser, lenses, 'Canvas2D', true, true);
    await check(browser, two, 'WebGL2');
    await check(browser, two, 'Canvas2D', true);
    await check(browser, three, '3D');
  } finally {
    await browser.close();
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

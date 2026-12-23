#!/usr/bin/env node
/*
 * Renders the pictures of the System World plan map and arrival screen with the real city (the survey harness),
 * and writes them as webp with views.json into ui/3d/system-world/island/views/.
 *
 *   node scripts/render-system-world-views.mjs [--only map,arrival-night] [--raw <dir>] [--encode-only]
 *   --raw keeps the survey PNGs in <dir>; --encode-only converts the PNGs already there without rendering.
 *
 * The map camera comes from ui/js/desktop/apps/sysworld-hud-views.js, the arrival camera is the first key of
 * INTRO (sysworld-shots.js). Needs a GPU, Chrome and Python with Pillow. One survey at a time per machine.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { INTRO } from '../ui/js/desktop/apps/sysworld-shots.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'ui/3d/system-world/island/views');
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; };

const context = { window: {} };
vm.runInNewContext(await fs.readFile(path.join(root, 'ui/js/desktop/apps/sysworld-hud-views.js'), 'utf8'), context);
const { map, arrival } = context.window.SysWorld.views;
const plain = value => JSON.parse(JSON.stringify(value));

const pictures = [
  { name: 'map', width: map.width, height: map.height, render: 1.5, budget: 700_000, environment: 'day',
    position: plain(map.position), target: plain(map.target), fov: map.fov, sea: map.sea },
  ...['day', 'evening', 'night'].map(time => ({ name: 'arrival-' + time, width: arrival.width, height: arrival.height, render: 1.5,
    budget: 450_000, environment: time, position: [...INTRO.positions[0]], target: [...INTRO.targets[0]], fov: 45 })),
];
const only = option('only')?.split(',');
const chosen = pictures.filter(p => !only || only.includes(p.name));
assert.ok(chosen.length, 'Nothing to render; names: ' + pictures.map(p => p.name).join(', '));

const raw = path.resolve(option('raw') || await fs.mkdtemp(path.join(os.tmpdir(), 'sw-views-')));
await fs.mkdir(raw, { recursive: true });
if (!args.includes('--encode-only')) {
  // The harness canvas follows its host, so the host takes the picture's own size (larger than the window is fine).
  const scenes = chosen.map(p => ({
    name: p.name, position: p.position, target: p.target, fov: p.fov, environment: p.environment, weather: 'clear', frames: 40, waitMs: 400,
    eval: `const h=document.getElementById('host');h.style.width='${p.width * p.render}px';h.style.height='${p.height * p.render}px';await new Promise(r=>setTimeout(r,4000));`,
  }));
  const file = path.join(raw, 'scenes.json');
  await fs.writeFile(file, JSON.stringify(scenes, null, 1));
  const run = spawnSync(process.execPath, [path.join(root, 'scripts/system-world-survey.mjs'), '--out', raw, '--scenes', file, '--tier', 'ultra', '--timeout', '600'], { cwd: root, stdio: 'inherit' });
  assert.equal(run.status, 0, 'The survey run failed, see its output');
}

/* Downscale the supersampled frame, run the map's outer sea into one flat colour (the screen continues it) and
   encode with the best quality that fits the budget. */
const ENCODE = `
import io, json, sys
from PIL import Image, ImageChops, ImageEnhance, ImageStat
source, target, spec = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
w, h = spec['width'], spec['height']
image = Image.open(source).convert('RGB')
assert image.size == (round(w * spec['render']), round(h * spec['render'])), 'unexpected frame size %s' % (image.size,)
image = image.resize((w, h), Image.LANCZOS)
edge = None
if spec.get('sea'):
    image = ImageEnhance.Color(ImageEnhance.Contrast(image).enhance(1.07)).enhance(1.07)
    band = [image.crop(b) for b in ((0, 0, w // 25, h), (w - w // 25, 0, w, h), (0, h - h // 25, w, h))]
    edge = [sorted(ImageStat.Stat(b).median[c] for b in band)[1] for c in range(3)]
    def ramp(length, margin):
        row = Image.new('L', (length, 1))
        t = [min(1.0, max(0.0, (min(i, length - 1 - i) - 2) / margin)) for i in range(length)]
        row.putdata([round(255 * v * v * (3 - 2 * v)) for v in t])
        return row
    mask = ImageChops.multiply(ramp(w, w * .13).resize((w, h), Image.NEAREST), ramp(h, h * .08).transpose(Image.ROTATE_90).resize((w, h), Image.NEAREST))
    image = Image.composite(image, Image.new('RGB', (w, h), spec['sea']), mask)
low, high, best = 40, 92, None
while low <= high:
    quality = (low + high) // 2
    buffer = io.BytesIO()
    image.save(buffer, 'WEBP', quality=quality, method=6)
    if buffer.tell() <= spec['budget']:
        best, low = (quality, buffer.getvalue()), quality + 1
    else:
        high = quality - 1
assert best, 'no quality fits the budget'
open(target, 'wb').write(best[1])
print(json.dumps({'quality': best[0], 'edge': edge}))
`;

await fs.mkdir(out, { recursive: true });
const listFile = path.join(out, 'views.json');
const list = JSON.parse(await fs.readFile(listFile, 'utf8').catch(() => '{}'));
for (const p of chosen) {
  const target = path.join(out, p.name + '.webp');
  const python = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', ENCODE, path.join(raw, p.name + '.png'), target, JSON.stringify(p)], { encoding: 'utf8' });
  assert.equal(python.status, 0, p.name + ': ' + (python.stderr || python.error));
  const { quality, edge } = JSON.parse(python.stdout), bytes = await fs.readFile(target);
  list[p.name] = { camera: { position: p.position.map(n => +n.toFixed(2)), target: p.target, fov: p.fov, environment: p.environment },
    width: p.width, height: p.height, quality, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  console.log(p.name + ' ' + p.width + 'x' + p.height + ' q' + quality + ' ' + Math.round(bytes.length / 1024) + ' KB' + (edge ? ', sea at the edge rgb(' + edge + '), background ' + p.sea : ''));
}
await fs.writeFile(listFile, JSON.stringify(list, null, 1) + '\n');
if (!option('raw')) await fs.rm(raw, { recursive: true, force: true, maxRetries: 5 });

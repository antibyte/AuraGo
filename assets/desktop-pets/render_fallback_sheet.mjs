// Render an OpenPets fallback sheet (1536x1872, 8x9 cells of 192x208) for a model pet that has no 2D original.
// It draws the pet's own ui/3d/pets/<folder>/model.glb with its retargeted motions.json through the packaged
// three.js runtime, with the camera and lights of ui/js/desktop/core/pet-3d.js (frame widened by 1.14 so jumps and
// raised arms stay inside the 3 px transparent cell border).
//   AURAGO_PLAYWRIGHT=<.../playwright-core> AURAGO_CHROMIUM_EXECUTABLE=<chrome> node assets/desktop-pets/render_fallback_sheet.mjs --pet=<folder>
// Writes disposable/_<folder>-pet/fallback-sheet.png; encode it losslessly into the bundled sheet with
//   ffmpeg -i fallback-sheet.png -c:v libwebp -lossless 1 -compression_level 6 -pix_fmt bgra -map_metadata -1 \
//     internal/desktop/pets_assets/<pet id>/spritesheet.webp
import {createServer} from 'node:http';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.AURAGO_PLAYWRIGHT || 'playwright-core');
const pet = process.argv[2]?.replace(/^--pet=/, '');
const catalog = JSON.parse(await readFile(path.join(root, 'assets/desktop-pets/catalog.json'), 'utf8'));
if (!pet || !Object.hasOwn(catalog, pet) || catalog[pet].kind !== 'humanoid') throw new Error('Usage: --pet=<humanoid catalog key>');
// OpenPets rows: idle, running-right, running-left, waving, jumping, failed, waiting, running, review.
const ROWS = [['idle-a', 6, .12], ['walk-female', 8, 1.35], ['walk-female', 8, -1.35], ['greeting', 4, .12], ['jump-2', 5, .12],
    ['reject', 8, .12], ['idle-listening', 6, .12], ['interact', 6, .12], ['confused', 6, .12]];
const types = {'.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary'};
const server = createServer(async (req, res) => {
    try {
        const name = new URL(req.url, 'http://localhost').pathname;
        if (name === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><body>'); return; }
        const file = path.resolve(root, 'ui', '.' + name);
        if (!file.startsWith(path.join(root, 'ui') + path.sep)) throw new Error('path');
        res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
        res.end(await readFile(file));
    } catch { res.statusCode = 404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({headless: true, executablePath: process.env.AURAGO_CHROMIUM_EXECUTABLE || undefined, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.addScriptTag({url: '/js/vendor/aura-drift/three-runtime.js'});
    const data = await page.evaluate(async ({pet, ROWS}) => {
        const T = window.AuraDriftThree;
        const [binary, pack] = await Promise.all([fetch(`/3d/pets/${pet}/model.glb`).then(r => r.arrayBuffer()), fetch(`/3d/pets/${pet}/motions.json`).then(r => r.json())]);
        const clips = new Map(pack.clips.map(c => [c.id, T.AnimationClip.parse(c.clip)]));
        const model = (await new T.GLTFLoader().parseAsync(binary, '')).scene;
        const scene = new T.Scene();
        scene.add(model);
        const zoom = 1.14;
        const camera = new T.OrthographicCamera(-1.02 * zoom, 1.02 * zoom, 1.1 * zoom, -1.1 * zoom, .1, 20);
        camera.position.set(0, 1.1 * zoom, 4);
        camera.lookAt(0, 1.1 * zoom, 0);
        const renderer = new T.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true});
        renderer.setPixelRatio(1);
        renderer.setSize(384, 416);
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        renderer.setClearColor(0, 0);
        scene.add(new T.HemisphereLight(0xffffff, 0x798093, 2.8));
        const key = new T.DirectionalLight(0xfff3ee, 3.2); key.position.set(-2, 3, 4); scene.add(key);
        const rim = new T.DirectionalLight(0xe5d9ff, 2); rim.position.set(2, 3, -2); scene.add(rim);
        const mixer = new T.AnimationMixer(model);
        const canvas = document.createElement('canvas');
        canvas.width = 1536; canvas.height = 1872;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ROWS.forEach(([id, count, yaw], row) => {
            const duration = clips.get(id).duration;
            for (let c = 0; c < count; c++) {
                mixer.stopAllAction();
                mixer.clipAction(clips.get(id)).reset().play();
                mixer.setTime(duration * c / count);
                model.rotation.y = yaw;
                model.updateMatrixWorld(true);
                renderer.render(scene, camera);
                const x = c * 192, y = row * 208;
                ctx.drawImage(renderer.domElement, 0, 0, 384, 416, x, y, 192, 208);
                ctx.clearRect(x, y, 192, 3); ctx.clearRect(x, y + 205, 192, 3);
                ctx.clearRect(x, y, 3, 208); ctx.clearRect(x + 189, y, 3, 208);
            }
        });
        return canvas.toDataURL('image/png');
    }, {pet, ROWS});
    const out = path.join(root, 'disposable', `_${pet}-pet`);
    await mkdir(out, {recursive: true});
    await writeFile(path.join(out, 'fallback-sheet.png'), Buffer.from(data.split(',')[1], 'base64'));
    console.log(`${pet}: wrote disposable/_${pet}-pet/fallback-sheet.png`);
} finally {
    await browser.close();
    server.close();
}

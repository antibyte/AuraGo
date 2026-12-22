// Pre-render the animated Pet Picker previews of the model pets: ui/3d/pets/<folder>/preview.webp.
// Sheet: 2304x1248, 12x6 cells of 192x208, 72 frames at 12 fps (6 s loop), transparent. 'idle-a' runs
// exactly two cycles per loop and 'greeting' is crossfaded in once. The camera is fitted to the alpha
// bounds of all frames, with the packaged three.js runtime and the lights of ui/js/desktop/core/pet-3d.js.
//   node assets/desktop-pets/render_previews.mjs --pet=<folder>[,<folder>...] | --all
// Needs Chrome/Chromium (AURAGO_CHROMIUM_EXECUTABLE) and ffmpeg with libwebp on PATH. Writes review
// contact sheets (contact-<folder>.png, up to 8 pets each) to disposable/_pet-previews/.
import {createServer} from 'node:http';
import {spawn, execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile, writeFile, mkdir, mkdtemp, rm, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const catalog = JSON.parse(await readFile(path.join(root, 'assets/desktop-pets/catalog.json'), 'utf8'));
const args = process.argv.slice(2);
const pets = args.length === 1 && args[0] === '--all' ? Object.keys(catalog)
    : args.length === 1 && args[0].startsWith('--pet=') ? args[0].slice(6).split(',') : [];
if (!pets.length || pets.some(pet => !Object.hasOwn(catalog, pet))) {
    throw new Error('Usage: --pet=<catalog key>[,<catalog key>...] or --all');
}
const executable = process.env.AURAGO_CHROMIUM_EXECUTABLE
    || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '');
if (!executable || !existsSync(executable)) throw new Error('Chrome not found; set AURAGO_CHROMIUM_EXECUTABLE to a Chrome/Chromium binary');
const scratch = path.join(root, 'disposable/_pet-previews');
await mkdir(scratch, {recursive: true});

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

// Runs in the page. Returns the sheet and the contact row as PNG data URLs plus measurements.
async function renderPet(pet) {
    const T = window.AuraDriftThree;
    const W = 192, H = 208, COLS = 12, ROWS = 6, FRAMES = 72, LOOP = 6, FADE = .35, MARGIN = 4;
    const get = async name => { const r = await fetch(`/3d/pets/${pet}/${name}`); if (!r.ok) throw new Error(name + ' HTTP ' + r.status); return r; };
    const [binary, pack] = await Promise.all([get('model.glb').then(r => r.arrayBuffer()), get('motions.json').then(r => r.json())]);
    const clips = new Map(pack.clips.map(c => [c.id, T.AnimationClip.parse(c.clip)]));
    const model = (await new T.GLTFLoader().parseAsync(binary, '')).scene;
    const scene = new T.Scene();
    scene.add(model);
    model.rotation.y = .12;
    const renderer = new T.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true});
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setClearColor(0, 0);
    scene.add(new T.HemisphereLight(0xffffff, 0x798093, 2.8));
    const key = new T.DirectionalLight(0xfff3ee, 3.2); key.position.set(-2, 3, 4); scene.add(key);
    const rim = new T.DirectionalLight(0xe5d9ff, 2); rim.position.set(2, 3, -2); scene.add(rim);

    const idle = clips.get('idle-a'), greeting = clips.get('greeting');
    const length = Math.min(greeting.duration, LOOP - .4);
    if (greeting.duration / length > 1.2) throw new Error('greeting is too long for the loop');
    const start = (LOOP - length) / 2;
    const mixer = new T.AnimationMixer(model);
    const smooth = v => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
    function pose(frame) {
        const t = frame * LOOP / FRAMES;
        const weight = smooth((t - start) / FADE) * smooth((start + length - t) / FADE);
        mixer.stopAllAction();
        const base = mixer.clipAction(idle).reset().play();
        base.time = (frame * 2 / FRAMES % 1) * idle.duration;
        base.setEffectiveWeight(1 - weight);
        if (weight > 0) {
            const wave = mixer.clipAction(greeting).reset().play();
            wave.time = Math.min((t - start) * greeting.duration / length, greeting.duration - 1e-4);
            wave.setEffectiveWeight(weight);
        }
        mixer.update(0);
        model.updateMatrixWorld(true);
    }
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), {width, height});
    function view(cx, cy, width, height) {
        const camera = new T.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .1, 40);
        camera.position.set(cx, cy, 8);
        camera.lookAt(cx, cy, 0);
        return camera;
    }
    function bounds(data, width, x0, y0, w, h) {
        let left = w, right = -1, top = h, bottom = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            if (data[((y0 + y) * width + x0 + x) * 4 + 3] <= 8) continue;
            if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
        }
        return {left, right, top, bottom};
    }

    // Pass 1: wide camera, union of the alpha bounds of all frames.
    const WIDE = 768, SPAN = 6, CY = 1.2;
    renderer.setSize(WIDE, WIDE);
    const probe = canvas(WIDE, WIDE), probeCtx = probe.getContext('2d', {willReadFrequently: true});
    const wide = view(0, CY, SPAN, SPAN);
    probeCtx.globalCompositeOperation = 'source-over';
    for (let f = 0; f < FRAMES; f++) {
        pose(f);
        renderer.render(scene, wide);
        probeCtx.drawImage(renderer.domElement, 0, 0);
    }
    const union = bounds(probeCtx.getImageData(0, 0, WIDE, WIDE).data, WIDE, 0, 0, WIDE, WIDE);
    if (union.right < 0 || union.left === 0 || union.top === 0 || union.right === WIDE - 1 || union.bottom === WIDE - 1) throw new Error('pet leaves the measuring frame');
    const unit = SPAN / WIDE;
    const minX = union.left * unit - SPAN / 2, maxX = (union.right + 1) * unit - SPAN / 2;
    const maxY = CY + SPAN / 2 - union.top * unit, minY = CY + SPAN / 2 - (union.bottom + 1) * unit;

    // Pass 2: constant fitted camera, feet at the bottom.
    const scale = Math.min((W - 2 * MARGIN) / (maxX - minX), (H - 2 * MARGIN) / (maxY - minY));
    const camera = view((minX + maxX) / 2, minY + (H / 2 - MARGIN) / scale, W / scale, H / scale);
    renderer.setSize(W * 2, H * 2);
    const sheet = canvas(W * COLS, H * ROWS), ctx = sheet.getContext('2d', {willReadFrequently: true});
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    for (let f = 0; f < FRAMES; f++) {
        pose(f);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, 0, 0, W * 2, H * 2, (f % COLS) * W, Math.floor(f / COLS) * H, W, H);
    }

    // Checks: smallest transparent border of any cell and the size of every frame step, seam included.
    const data = ctx.getImageData(0, 0, sheet.width, sheet.height).data;
    let margin = W;
    for (let f = 0; f < FRAMES; f++) {
        const b = bounds(data, sheet.width, (f % COLS) * W, Math.floor(f / COLS) * H, W, H);
        margin = Math.min(margin, b.left, b.top, W - 1 - b.right, H - 1 - b.bottom);
    }
    const steps = [];
    for (let f = 0; f < FRAMES; f++) {
        const n = (f + 1) % FRAMES;
        let sum = 0;
        for (let y = 0; y < H; y++) {
            let a = ((Math.floor(f / COLS) * H + y) * sheet.width + (f % COLS) * W) * 4;
            let b = ((Math.floor(n / COLS) * H + y) * sheet.width + (n % COLS) * W) * 4;
            for (let x = 0; x < W * 4; x += 4) for (let c = 0; c < 4; c++) {
                const pa = c < 3 ? data[a + x + c] * data[a + x + 3] / 255 : data[a + x + 3];
                const pb = c < 3 ? data[b + x + c] * data[b + x + 3] / 255 : data[b + x + 3];
                sum += Math.abs(pa - pb);
            }
        }
        steps.push(sum / (W * H * 4));
    }
    const sorted = [...steps].sort((a, b) => a - b);

    const row = canvas(W * 7, H + 18), rowCtx = row.getContext('2d');
    rowCtx.fillStyle = '#808080'; rowCtx.fillRect(0, 0, row.width, row.height);
    rowCtx.font = 'bold 13px sans-serif'; rowCtx.textBaseline = 'top';
    [0, 12, 24, 36, 48, 60, 71].forEach((f, i) => {
        rowCtx.drawImage(sheet, (f % COLS) * W, Math.floor(f / COLS) * H, W, H, i * W, 18, W, H);
        rowCtx.fillStyle = '#000'; rowCtx.fillText(`${pet} #${f}`, i * W + 4, 2);
        rowCtx.strokeStyle = '#666'; rowCtx.strokeRect(i * W + .5, 18.5, W - 1, H - 1);
    });
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const result = {
        sheet: sheet.toDataURL('image/png'), row: row.toDataURL('image/png'), margin,
        seam: steps[FRAMES - 1], medianStep: sorted[FRAMES >> 1], maxStep: sorted[FRAMES - 1],
        gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''
    };
    renderer.dispose(); renderer.forceContextLoss();
    return result;
}

await new Promise(r => server.listen(0, '127.0.0.1', r));
const profile = await mkdtemp(path.join(scratch, 'profile-'));
const child = spawn(executable, ['--headless=new', '--no-first-run', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], {windowsHide: true, stdio: ['ignore', 'ignore', 'pipe']});
const exited = new Promise(r => child.once('exit', r));
let socket, call;
try {
    const debug = await new Promise((resolve, reject) => {
        let text = '';
        const timer = setTimeout(() => reject(new Error('Browser start timed out')), 30000);
        child.stderr.on('data', chunk => {
            text += chunk;
            const match = text.match(/DevTools listening on (ws:\/\/\S+)/);
            if (match) { clearTimeout(timer); resolve(match[1]); }
        });
        child.once('error', reject);
    });
    const target = await fetch('http://' + new URL(debug).host + '/json/new?about:blank', {method: 'PUT'}).then(r => r.json());
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, {once: true}); socket.addEventListener('error', reject, {once: true}); });
    let id = 0;
    const pending = new Map();
    socket.addEventListener('message', event => {
        const message = JSON.parse(event.data), waiter = pending.get(message.id);
        if (!waiter) return;
        pending.delete(message.id);
        message.error ? waiter.reject(new Error(JSON.stringify(message.error))) : waiter.resolve(message.result);
    });
    call = (method, params = {}) => new Promise((resolve, reject) => {
        const next = ++id;
        pending.set(next, {resolve, reject});
        socket.send(JSON.stringify({id: next, method, params}));
    });
    const evaluate = async expression => {
        const reply = await call('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
        if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
        return reply.result.value;
    };
    await call('Page.enable');
    await call('Page.navigate', {url: `http://127.0.0.1:${server.address().port}/`});
    for (let i = 0; !(await evaluate(`location.protocol === 'http:' && document.readyState === 'complete'`)); i++) {
        if (i > 200) throw new Error('Page load timed out');
        await new Promise(r => setTimeout(r, 50));
    }
    await evaluate(`new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = '/js/vendor/aura-drift/three-runtime.js'; s.onload = resolve; s.onerror = reject; document.head.appendChild(s); })`);
    const png = url => Buffer.from(url.split(',')[1], 'base64');
    const rows = [];
    for (const [index, pet] of pets.entries()) {
        const began = Date.now();
        const result = await evaluate(`(${renderPet})(${JSON.stringify(pet)})`);
        const source = path.join(scratch, pet + '-sheet.png');
        const out = path.join(root, 'ui/3d/pets', pet, 'preview.webp');
        const rendered = Date.now();
        await writeFile(source, png(result.sheet));
        // bgra input lets libwebp do the alpha-aware YUV conversion, which avoids dark fringes.
        // Highest quality that stays near the size budget; furry or large pets need the lower steps.
        for (const quality of [86, 80, 74]) {
            execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', source, '-c:v', 'libwebp', '-lossless', '0', '-q:v', String(quality),
                '-compression_level', '6', '-pix_fmt', 'bgra', '-map_metadata', '-1', out]);
            if ((await stat(out)).size <= 470000) break;
        }
        await rm(source);
        const webp = await readFile(out);
        const size = webp.toString('ascii', 12, 16) === 'VP8X' ? [webp.readUIntLE(24, 3) + 1, webp.readUIntLE(27, 3) + 1] : [];
        if (size[0] !== 2304 || size[1] !== 1248) throw new Error(pet + ': unexpected WebP layout ' + size.join('x'));
        console.log(`${pet}: ${webp.length} bytes, margin ${result.margin}px, step median ${result.medianStep.toFixed(2)} max ${result.maxStep.toFixed(2)} seam ${result.seam.toFixed(2)}, ${result.gpu}, render ${rendered - began} ms, encode ${Date.now() - rendered} ms`);
        if (result.margin < 1) console.warn(`${pet}: WARNING a frame touches its cell border`);
        rows.push({pet, url: result.row});
        if (rows.length === 8 || index === pets.length - 1) {
            const contact = await evaluate(`(async (urls) => {
                const images = await Promise.all(urls.map(async url => { const image = new Image(); image.src = url; await image.decode(); return image; }));
                const canvas = document.createElement('canvas');
                canvas.width = images[0].width; canvas.height = images[0].height * images.length;
                images.forEach((image, i) => canvas.getContext('2d').drawImage(image, 0, i * image.height));
                return canvas.toDataURL('image/png');
            })(${JSON.stringify(rows.map(row => row.url))})`);
            const file = path.join(scratch, `contact-${rows[0].pet}.png`);
            await writeFile(file, png(contact));
            console.log('contact sheet: ' + file);
            rows.length = 0;
        }
    }
} finally {
    if (call) call('Browser.close').catch(() => {});
    const timer = setTimeout(() => child.kill(), 10000);
    await exited;
    clearTimeout(timer);
    socket?.close();
    server.close();
    await rm(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}).catch(() => {});
}

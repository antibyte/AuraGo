// Makes what the dialog "New project" of Code Studio shows of each template, from the running template:
//   ui/img/code-studio/template-<id>-<light|dark>.webp        screenshots of the page and of the desktop app, 2x
//   ui/js/desktop/apps/code-studio/template-samples.js        the recorded output of the other three
//
//   node scripts/code-studio-template-samples.mjs [--templates <folder>] [--only <id>,<id>]
//
// Run it again after a change of a template: ui/code_studio_templates_contract_test.go compares the fingerprints in
// template-samples.js with the templates. It needs Go, Python 3 and Chrome (CHROME names another one) and downloads nothing.
// All servers listen on 127.0.0.1 only. The filled templates stay in ui/reports, which Git ignores.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const option = name => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : ''; };
const templates = path.resolve(option('templates') || path.join(root, 'internal/server/code_studio_templates'));
const only = option('only').split(',').filter(Boolean);
const work = path.join(root, 'ui/reports/code-studio-templates');
const pictures = path.join(root, 'ui/img/code-studio');
const samples = path.join(root, 'ui/js/desktop/apps/code-studio/template-samples.js');

const IDS = ['go-service', 'web-app', 'python', 'desktop-app', 'wasbas'];
const NAMES = { 'go-service': 'notes', 'web-app': 'habits', python: 'expenses', 'desktop-app': 'packing-list', wasbas: 'maze' };
const PICTURE = { width: 508, height: 200, scale: 2, maxBytes: 40 << 10 };
const NOON = Date.UTC(2026, 11, 25, 11); // A Friday. The page shows the days of this week, and the picture has to stay the same.

const sleep = ms => new Promise(done => setTimeout(done, ms));
const children = new Set();

function filesOf(folder) {
    return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)).sort();
}

// Of all files of a template with their names. Line ends do not count, a checkout on Windows has others.
function fingerprint(id) {
    const hash = createHash('sha256');
    const folder = path.join(templates, id);
    const names = filesOf(folder).map(file => path.relative(folder, file).replaceAll('\\', '/')).sort();
    for (const name of names) hash.update(name + '\0' + fs.readFileSync(path.join(folder, name), 'utf8').replaceAll('\r\n', '\n') + '\0');
    return hash.digest('hex').slice(0, 16);
}

// The same as Create in templates.go.
function fill(id) {
    const name = NAMES[id];
    const title = name.replaceAll('-', ' ').replace(/^./, letter => letter.toUpperCase());
    const put = text => text.replaceAll('{{name}}', name).replaceAll('{{title}}', title);
    const target = path.join(work, name);
    fs.rmSync(target, { recursive: true, force: true });
    for (const file of filesOf(path.join(templates, id))) {
        const to = path.join(target, put(path.relative(path.join(templates, id), file)).replace(/\.tmpl$/, ''));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, put(fs.readFileSync(file, 'utf8')));
    }
    return target;
}

function start(program, args, options) {
    const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    children.add(child);
    child.output = '';
    child.stdout.on('data', data => { child.output += data; });
    child.stderr.on('data', data => { child.output += data; });
    child.ended = new Promise(done => { child.once('error', error => done(error)); child.once('exit', code => { children.delete(child); done(code); }); });
    return child;
}

async function output(program, args, options) {
    const child = start(program, args, options);
    const code = await child.ended;
    if (code !== 0) throw new Error(`${program} ${args.join(' ')} ended with ${code}\n${child.output}`);
    return child.output.replaceAll('\r\n', '\n').trimEnd();
}

function freePort() {
    return new Promise((done, failed) => {
        const probe = net.createServer().on('error', failed).listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); });
    });
}

async function answers(url, child) {
    for (let turn = 0; turn < 300; turn += 1) {
        if (child && child.exitCode !== null) throw new Error('The server has ended:\n' + child.output);
        if (await fetch(url).then(answer => answer.ok, () => false)) return;
        await sleep(100);
    }
    throw new Error(url + ' does not answer');
}

/* ---- Recorded texts: { command } is what somebody types, { output } what the program answers ---- */

// The server has a free port for this, in the text stands its usual one.
async function recordService() {
    const folder = fill('go-service');
    const program = path.join(folder, process.platform === 'win32' ? 'notes.exe' : 'notes');
    await output('go', ['build', '-o', program, './cmd/notes'], { cwd: folder, env: { ...process.env, GOWORK: 'off', GOFLAGS: '-mod=mod', GOPROXY: 'off' } });
    const port = await freePort();
    const server = start(program, ['-addr', '127.0.0.1:' + port], { cwd: folder });
    try {
        const notes = `http://127.0.0.1:${port}/api/notes`;
        await answers(notes, server);
        const curl = async options => (await (await fetch(notes, options)).text()).trimEnd();
        const usual = 'http://127.0.0.1:8080/api/notes';
        const added = await curl({ method: 'POST', body: '{"text": "Water the plants"}' });
        return [{ command: `curl -d '{"text": "Water the plants"}' ${usual}` }, { output: added }, { command: 'curl ' + usual }, { output: await curl() }];
    } finally {
        server.kill();
        await server.ended;
    }
}

async function recordReport() {
    const python = process.platform === 'win32' ? 'python' : 'python3';
    return [{ command: 'python3 app/main.py' }, { output: await output(python, ['app/main.py'], { cwd: fill('python'), env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' } }) }];
}

async function recordMaze() {
    return [{ command: 'wasbas-dev run .' }, { output: await output('go', ['run', './cmd/wasbas-dev', 'run', fill('wasbas')], { cwd: root }) }];
}

function writeSamples(recorded) {
    const before = fs.existsSync(samples) ? fs.readFileSync(samples, 'utf8') : '';
    const kept = /const RECORDED = (\{[^]*?\n {4}\});/.exec(before);
    const all = { ...(kept ? JSON.parse(kept[1]) : {}), ...recorded };
    const list = value => JSON.stringify(Object.fromEntries(IDS.filter(id => id in value).map(id => [id, value[id]])), null, 4).replaceAll('\n', '\n    ');
    fs.writeFileSync(samples, `/* What the programs of the templates really print, recorded: TEMPLATE_SAMPLES[id]. The dialog for a new project shows it.
   Made by scripts/code-studio-template-samples.mjs from the running templates, do not edit it by hand.
   A sample is a list of { command } and { output }. TEMPLATE_PRINTS[id]: the template it was made from, also for the pictures. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTemplateSamples = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const RECORDED = ${list(all)};

    return {
        TEMPLATE_SAMPLES: Object.freeze(Object.fromEntries(Object.entries(RECORDED).filter(([, entry]) => entry.sample).map(([id, entry]) => [id, entry.sample]))),
        TEMPLATE_PRINTS: Object.freeze(Object.fromEntries(Object.entries(RECORDED).map(([id, entry]) => [id, entry.print])))
    };
});
`);
}

/* ---- Pictures ---- */

function chromePath() {
    const known = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    const found = known.find(file => file && fs.existsSync(file));
    if (!found) throw new Error('No Chrome found, name it in CHROME');
    return found;
}

async function openChrome() {
    const profile = fs.mkdtempSync(path.join(work, 'chrome-'));
    const chrome = start(chromePath(), ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--disable-breakpad', '--disable-crash-reporter', '--hide-scrollbars', '--force-color-profile=srgb', '--disable-features=IsolateSandboxedIframes', 'about:blank']);
    let address = '';
    for (let turn = 0; !address; turn += 1) {
        if (turn > 200) throw new Error('Chrome does not start:\n' + chrome.output);
        address = (/ws:\/\/\S+/.exec(chrome.output) || [''])[0];
        await sleep(100);
    }
    const socket = new WebSocket(address);
    await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed; });
    const waiting = new Map();
    const frames = new Map();
    let last = 0;
    socket.onmessage = message => {
        const { id, result, error, method, params, sessionId } = JSON.parse(message.data);
        if (method === 'Runtime.executionContextCreated') frames.set(sessionId, params.context.id); // of the app, which is made last
        if (!id) return;
        const [done, failed] = waiting.get(id);
        waiting.delete(id);
        if (error) failed(new Error(error.message));
        else done(result);
    };
    const send = (method, params = {}, sessionId = undefined) => new Promise((done, failed) => {
        waiting.set(last += 1, [done, failed]);
        socket.send(JSON.stringify({ id: last, method, params, sessionId }));
    });
    return {
        async page(url, { width, height, scale, dark }) {
            const { browserContextId } = await send('Target.createBrowserContext');
            const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
            const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
            const call = (method, params) => send(method, params, sessionId);
            await Promise.all([call('Page.enable'), call('Runtime.enable')]);
            await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
            await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
            await call('Emulation.setLocaleOverride', { locale: 'en-GB' });
            await call('Page.addScriptToEvaluateOnNewDocument', { source: `{const Real=Date;window.Date=class extends Real{constructor(...a){super(...(a.length?a:[${NOON}]))}static now(){return ${NOON}}}}` });
            await call('Page.navigate', { url });
            const run = async (code, frame) => {
                const answer = await call('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true, contextId: frame ? frames.get(sessionId) : undefined });
                if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.exception?.description || answer.exceptionDetails.text);
                return answer.result.value;
            };
            const until = async (code, what, frame) => {
                for (let turn = 0; turn < 150; turn += 1) {
                    if (await run(code, frame).catch(() => false)) return;
                    await sleep(100);
                }
                throw new Error('Waited in vain for ' + what);
            };
            return { call, run, until, close: () => send('Target.disposeBrowserContext', { browserContextId }) };
        },
        async close() {
            await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]);
            await Promise.race([chrome.ended, sleep(4000)]);
            chrome.kill();
            // On Windows its files stay locked for a moment after the last process has ended.
            for (let turn = 0; fs.existsSync(profile); turn += 1) {
                try { fs.rmSync(profile, { recursive: true, force: true }); } catch (error) {
                    if (turn > 40) throw error;
                    await sleep(250);
                }
            }
        }
    };
}

// The best quality that fits.
async function save(page, name, clip) {
    await page.run('await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));');
    for (let quality = 92; quality >= 40; quality -= 4) {
        const { data } = await page.call('Page.captureScreenshot', { format: 'webp', quality, clip: clip && { ...clip, scale: 1 } });
        const bytes = Buffer.from(data, 'base64');
        if (bytes.length > PICTURE.maxBytes) continue;
        fs.mkdirSync(pictures, { recursive: true });
        fs.writeFileSync(path.join(pictures, name + '.webp'), bytes);
        console.log(name, bytes.length, 'bytes, quality', quality);
        return;
    }
    throw new Error(name + ' does not get small enough');
}

// The page needs more room than the picture has, so it is shown a little smaller, as in the preview of the studio.
const SHRINK = 0.72;
const SHRINK_WINDOW = 0.62;

async function shootPage(chrome) {
    const folder = fill('web-app');
    const port = await freePort();
    const server = start(process.execPath, ['dev/server.mjs'], { cwd: folder, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) } });
    try {
        await answers(`http://127.0.0.1:${port}/`, server);
        for (const scheme of ['light', 'dark']) {
            const page = await chrome.page(`http://127.0.0.1:${port}/`, { width: Math.round(PICTURE.width / SHRINK), height: 600, scale: PICTURE.scale * SHRINK, dark: scheme === 'dark' });
            await page.until("return document.querySelectorAll('#habits tr').length === 3", 'the habits');
            await save(page, 'template-web-app-' + scheme, { x: 0, y: 22, width: PICTURE.width / SHRINK, height: PICTURE.height / SHRINK });
            await page.close();
        }
    } finally {
        server.kill();
        await server.ended;
    }
}

const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.html': 'text/html' };

const WALLPAPER = 'aurora';
const LIST = [['Passport', true], ['Charger', true], ['Rain jacket', false], ['A book for the train', false]];

// The shell of the desktop from this checkout, with the app installed and a disk that only knows its own file.
async function serveDesktop(app, scheme) {
    const id = NAMES['desktop-app'];
    const manifest = JSON.parse(fs.readFileSync(path.join(app, 'manifest.json'), 'utf8'));
    const channel = /desktopSDKChannelBootstrapScript = `([^]*?)`/.exec(fs.readFileSync(path.join(root, 'internal/server/desktop_sdk_channel.go'), 'utf8'))[1];
    const words = JSON.parse(fs.readFileSync(path.join(root, 'ui/lang/desktop/en.json'), 'utf8'));
    const disk = new Map();
    const settings = { 'appearance.theme': scheme === 'dark' ? 'standard' : 'fruity', 'appearance.fruity_mode': scheme, 'appearance.wallpaper': WALLPAPER, 'windows.restore_session': false, 'windows.animations': false };
    const boot = () => ({ enabled: true, allow_generated_apps: true, builtin_apps: [], apps: [], installed_apps: [manifest], widgets: [], shortcuts: [{ id: 'app-' + id, target_type: 'app', target_id: id }], desktop_files: [], settings, workspace: { directories: ['Documents'], max_file_size: 1 << 20 } });
    const server = http.createServer(async (request, response) => {
        const url = new URL(request.url, 'http://127.0.0.1');
        const say = (value, type = 'application/json', status = 200) => { response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); response.end(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); };
        const file = url.searchParams.get('path') || '';
        if (url.pathname === '/desktop') {
            const values = { Lang: 'en', TemplateDataJSON: JSON.stringify({ i18n: words }).replaceAll('<', '\\u003c') };
            const html = fs.readFileSync(path.join(root, 'ui/desktop.html'), 'utf8').replace(/\{\{\.?(\w*)[^}]*\}\}/g, (_, name) => values[name] || '');
            return say(html, 'text/html; charset=utf-8');
        }
        if (url.pathname === '/api/desktop/bootstrap') return say(boot());
        if (url.pathname === '/api/desktop/files') return say({ status: 'ok', path: file, files: [...disk.keys()].filter(name => path.posix.dirname(name) === file).map(name => ({ name: path.posix.basename(name), path: name, type: 'file' })) });
        if (url.pathname === '/api/desktop/file' && request.method === 'GET') return disk.has(file) ? say({ status: 'ok', path: file, ...disk.get(file) }) : say({ error: 'not found' }, undefined, 404);
        if (url.pathname === '/api/desktop/file') {
            let body = '';
            for await (const part of request) body += part;
            const { path: name, content } = JSON.parse(body);
            disk.set(name, { content, version: 'v' + createHash('sha256').update(content).digest('hex') });
            return say({ status: 'ok', path: name, version: disk.get(name).version });
        }
        if (url.pathname.startsWith('/api/')) return say({});
        const own = '/files/desktop/Apps/' + id + '/';
        const base = url.pathname.startsWith(own) ? app : path.join(root, 'ui');
        const target = path.resolve(base, '.' + decodeURIComponent(url.pathname.startsWith(own) ? '/' + url.pathname.slice(own.length) : url.pathname));
        if (!target.startsWith(base + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) return say('', 'text/plain', 404);
        const bytes = fs.readFileSync(target);
        const isPage = base === app && target.endsWith('.html');
        say(isPage ? String(bytes).replace(/<head[^>]*>/, head => head + channel) : bytes, TYPES[path.extname(target)] || 'application/octet-stream');
        return undefined;
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    return { server, url: `http://127.0.0.1:${server.address().port}/desktop`, disk };
}

async function shootApp(chrome) {
    const app = fill('desktop-app');
    const file = `Documents/${NAMES['desktop-app']}.md`;
    for (const scheme of ['light', 'dark']) {
        const { server, url, disk } = await serveDesktop(app, scheme);
        try {
            const page = await chrome.page(url, { width: 900, height: 640, scale: PICTURE.scale * SHRINK_WINDOW, dark: scheme === 'dark' });
            await page.until("return !!document.querySelector('.vd-icon[data-app-id]')", 'the desktop');
            await page.run("document.querySelector('.vd-icon[data-app-id]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))");
            await page.until("return document.querySelector('.ad-empty, .ad-empty-state')", 'the app', true);
            // Everything in the list was put there with the app itself, and its file has it.
            for (const [name] of LIST) {
                const before = disk.get(file)?.version;
                await page.run(`document.querySelector('input').value = ${JSON.stringify(name)}; document.querySelector('form').requestSubmit();`, true);
                for (let turn = 0; disk.get(file)?.version === before && turn < 50; turn += 1) await sleep(50);
            }
            for (const [index, [, done]] of LIST.entries()) if (done) await page.run(`document.querySelectorAll('.item input')[${index}].click()`, true);
            await sleep(600);
            if (LIST.some(([name, done]) => !disk.get(file).content.includes(`[${done ? 'x' : ' '}] ${name}`))) throw new Error('The app has not saved its list: ' + disk.get(file).content);
            const [width, height] = [PICTURE.width / SHRINK_WINDOW, PICTURE.height / SHRINK_WINDOW];
            const top = await page.run(`const frame = document.querySelector('.vd-window'); document.querySelector('.vd-icon').style.visibility = 'hidden';
                Object.assign(frame.style, { left: '${Math.round((width - 660) / 2)}px', width: '660px' }); return frame.getBoundingClientRect().top;`);
            await page.run('document.activeElement.blur()', true);
            await sleep(300);
            await save(page, 'template-desktop-app-' + scheme, { x: 0, y: top - 26, width, height });
            await page.close();
        } finally {
            server.close();
            server.closeAllConnections();
        }
    }
}

/* ---- All of it ---- */

const wanted = id => !only.length || only.includes(id);
const recorded = {};
fs.mkdirSync(work, { recursive: true });
try {
    for (const [id, record] of [['go-service', recordService], ['python', recordReport], ['wasbas', recordMaze]]) if (wanted(id)) recorded[id] = { print: fingerprint(id), sample: await record() };
    if (wanted('web-app') || wanted('desktop-app')) {
        const chrome = await openChrome();
        try {
            for (const [id, shoot] of [['web-app', shootPage], ['desktop-app', shootApp]]) {
                if (!wanted(id)) continue;
                await shoot(chrome);
                recorded[id] = { print: fingerprint(id) };
            }
        } finally {
            await chrome.close();
        }
    }
    writeSamples(recorded);
} finally {
    children.forEach(child => child.kill());
}

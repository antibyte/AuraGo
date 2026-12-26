// Unit tests for the WasBas desktop project store (ui/js/desktop/apps/wasbas/wasbas-project.js, Part 0 §8.3, P2-13,
// P2-14) against an in-memory fake of the desktop file API (GET /api/desktop/files, GET and PUT /api/desktop/file,
// POST /api/desktop/upload for the assets of a 3D demo, P6-15).
// Run: node scripts/wasbas/test-desktop-projects.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-project.js');
const MANIFEST_TEXT = '{\n  "entry": "src/main.bas"\n}\n';

function loadIDE(fetch) {
  const sandbox = { window: {}, FormData, Blob, atob, fetch };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(SOURCE, 'utf8'), sandbox, { filename: SOURCE });
  return sandbox.window.WasBasIDE;
}

// plain copies a value out of the vm realm, so deepStrictEqual compares data and not prototypes.
const plain = (value) => JSON.parse(JSON.stringify(value));

function httpError(status, body) {
  const err = new Error(body.error || `HTTP ${status}`);
  err.status = status;
  err.body = body;
  return err;
}

// fakeDesktop mimics the desktop file routes over a Map of workspace path → text. A missing directory or file is a
// 400 like the real handlers; a PUT whose If-None-Match: * meets an existing file, or whose If-Match is stale, is a
// 409 file_conflict.
function fakeDesktop(initial) {
  const files = new Map(Object.entries(initial || {}));
  const versions = new Map();
  const calls = [];
  let counter = 0;
  const bump = (p) => {
    versions.set(p, `v${++counter}`);
    return versions.get(p);
  };
  for (const p of files.keys()) bump(p);
  const isDir = (p) => p === '' || [...files.keys()].some((f) => f.startsWith(`${p}/`));

  async function api(url, options = {}) {
    const method = options.method || 'GET';
    const headers = { ...(options.headers || {}) };
    const call = { url, method, headers, body: typeof options.body === 'string' ? JSON.parse(options.body) : null };
    calls.push(call);
    const u = new URL(url, 'http://desktop.test');
    const p = u.searchParams.get('path') || '';
    if (u.pathname === '/api/desktop/files' && method === 'GET') {
      if (!isDir(p)) throw httpError(400, { error: 'not a directory' });
      const inside = [...files.keys()].filter((f) => p === '' || f.startsWith(`${p}/`)).sort();
      if (u.searchParams.get('recursive') === 'true') {
        const offset = Number(u.searchParams.get('offset') || 0);
        const limit = Number(u.searchParams.get('limit') || 500);
        const page = inside.slice(offset, offset + limit).map((f) => ({ name: f.slice(f.lastIndexOf('/') + 1), path: f, type: 'file', size: files.get(f).byteLength || 0 }));
        return { status: 'ok', files: page, offset, limit, has_more: offset + limit < inside.length };
      }
      const children = new Map();
      for (const f of inside) {
        const rest = p === '' ? f : f.slice(p.length + 1);
        const head = rest.split('/')[0];
        children.set(head, { name: head, path: p ? `${p}/${head}` : head, type: rest.includes('/') ? 'directory' : 'file' });
      }
      return { status: 'ok', files: [...children.values()] };
    }
    if (u.pathname === '/api/desktop/file' && method === 'GET') {
      if (!files.has(p)) throw httpError(400, { error: 'no such file' });
      return { status: 'ok', content: files.get(p), version: versions.get(p) };
    }
    if (u.pathname === '/api/desktop/file' && method === 'PUT') {
      const body = JSON.parse(options.body);
      if (headers['If-None-Match'] === '*' && files.has(body.path)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      if (headers['If-Match'] && headers['If-Match'] !== versions.get(body.path)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      files.set(body.path, body.content);
      return { status: 'ok', path: body.path, version: bump(body.path) };
    }
    if (u.pathname === '/api/desktop/upload' && method === 'POST') {
      const file = options.body.get('file');
      const target = `${options.body.get('path')}/${file.name}`;
      if (headers['If-None-Match'] === '*' && files.has(target)) throw httpError(409, { error: 'file_conflict', code: 'file_conflict' });
      files.set(target, new Uint8Array(await file.arrayBuffer()));
      call.upload = target;
      return { status: 'ok', path: target, version: bump(target) };
    }
    throw httpError(404, { error: `unexpected ${method} ${u.pathname}` });
  }
  return { api, files, calls, versions };
}

async function rejection(promise) {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected a rejection');
}

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

const IDE = loadIDE();
const t = (key) => key;
const puts = (ws) => ws.calls.filter((c) => c.method === 'PUT');

check('create writes the P2-13 layout, main.bas before wasbas.json, create-only', async () => {
  const ws = fakeDesktop();
  const store = IDE.createProjects({ api: ws.api, t, readonly: false });
  assert.deepEqual(plain(await store.create('  Hello World  ')), { root: 'WasBas/Hello World' });
  assert.equal(ws.files.get('WasBas/Hello World/src/main.bas'), `' Hello World\nPrint "Hello, WasBas!"\n`);
  assert.equal(ws.files.get('WasBas/Hello World/wasbas.json'), MANIFEST_TEXT);
  assert.deepEqual(puts(ws).map((c) => c.body.path), ['WasBas/Hello World/src/main.bas', 'WasBas/Hello World/wasbas.json']);
  for (const put of puts(ws)) {
    assert.equal(put.headers['If-None-Match'], '*');
    assert.equal(put.headers['If-Match'], undefined);
    assert.equal(put.headers['Content-Type'], 'application/json');
  }
});

check('create rejects bad names and existing projects (case-insensitive)', async () => {
  const ws = fakeDesktop({ 'WasBas/Demo/wasbas.json': MANIFEST_TEXT });
  const store = IDE.createProjects({ api: ws.api, t });
  for (const bad of ['', '.hidden', '-dash', 'trailing.', 'a/b', 'x'.repeat(65), 'semi;colon']) {
    assert.equal((await rejection(store.create(bad))).code, 'bad_name', bad);
  }
  const err = await rejection(store.create('demo'));
  assert.equal(err.code, 'exists');
  assert.equal(err.vars.name, 'demo');
  assert.equal(puts(ws).length, 0);
});

check('list returns only folders with wasbas.json, sorted, dot folders skipped', async () => {
  const ws = fakeDesktop({
    'WasBas/beta/wasbas.json': MANIFEST_TEXT,
    'WasBas/beta/src/main.bas': 'Print 1\n',
    'WasBas/Alpha/wasbas.json': MANIFEST_TEXT,
    'WasBas/notes/readme.txt': 'x',
    'WasBas/.trash/wasbas.json': MANIFEST_TEXT,
    'WasBas/loose.bas': 'Print 2\n',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.list()), [{ name: 'Alpha', path: 'WasBas/Alpha' }, { name: 'beta', path: 'WasBas/beta' }]);
  assert.deepEqual(plain(await IDE.createProjects({ api: fakeDesktop().api, t }).list()), []);
});

check('open reads a project folder: manifest first, entry next, hidden and non-.bas files skipped', async () => {
  const ws = fakeDesktop({
    'WasBas/Game/wasbas.json': '{ "entry": "src/game.bas" }\n',
    'WasBas/Game/src/game.bas': 'Print "game"\n',
    'WasBas/Game/src/util.bas': 'Sub Util\nEnd Sub\n',
    'WasBas/Game/a.bas': 'Print "a"\n',
    'WasBas/Game/.git/x.bas': 'ignored',
    'WasBas/Game/notes.txt': 'ignored',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('WasBas/Game'));
  assert.equal(project.root, 'WasBas/Game');
  assert.equal(project.single, false);
  assert.equal(project.entry, 'src/game.bas');
  assert.deepEqual(project.files.map((f) => f.path), ['wasbas.json', 'src/game.bas', 'a.bas', 'src/util.bas']);
  assert.equal(project.files[1].text, 'Print "game"\n');
  assert.equal(project.files[1].version, ws.versions.get('WasBas/Game/src/game.bas'));
  assert.equal(project.truncated, false);
  assert.deepEqual(plain(await store.open('WasBas/Game/wasbas.json')).files.map((f) => f.path), project.files.map((f) => f.path));
});

check('open falls back to src/main.bas, then to the only .bas file', async () => {
  const ws = fakeDesktop({
    'WasBas/One/wasbas.json': '{ "entry": "missing.bas" }\n',
    'WasBas/One/src/main.bas': 'Print 1\n',
    'WasBas/One/z.bas': 'Print 2\n',
    'WasBas/Two/only.bas': 'Print 3\n',
  });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.equal((await store.open('WasBas/One')).entry, 'src/main.bas');
  const two = plain(await store.open('WasBas/Two'));
  assert.equal(two.entry, 'only.bas');
  assert.deepEqual(two.files.map((f) => f.path), ['only.bas']);
});

check('a single .bas file opens as a one-file project without scanning its folder', async () => {
  const ws = fakeDesktop({ 'Documents/hello.bas': 'Print "hi"\n', 'Documents/other.bas': 'Print 2\n' });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('Documents/hello.bas'));
  assert.deepEqual(project, {
    root: 'Documents',
    single: true,
    entry: 'hello.bas',
    files: [{ path: 'hello.bas', text: 'Print "hi"\n', version: ws.versions.get('Documents/hello.bas') }],
    truncated: false,
  });
  assert.equal(ws.calls.some((c) => c.url.startsWith('/api/desktop/files')), false);
  assert.equal((await rejection(store.open('Documents/missing.bas'))).code, 'not_found');
  assert.equal((await rejection(store.open('WasBas/Nope'))).code, 'not_found');
  assert.equal((await rejection(store.open('../etc'))).code, 'not_found');
});

check('open pages through the recursive listing and keeps at most 200 .bas files, the entry included', async () => {
  const initial = { 'WasBas/Big/wasbas.json': '{ "entry": "zz.bas" }\n', 'WasBas/Big/zz.bas': 'Print 0\n' };
  for (let i = 0; i < 1100; i++) initial[`WasBas/Big/m${String(i).padStart(4, '0')}.bas`] = `Print ${i}\n`;
  const ws = fakeDesktop(initial);
  const project = plain(await IDE.createProjects({ api: ws.api, t }).open('WasBas/Big'));
  assert.equal(ws.calls.filter((c) => c.url.includes('recursive=true')).length, 2);
  assert.equal(project.files.length, 201);
  assert.equal(project.files[0].path, 'wasbas.json');
  assert.equal(project.files[1].path, 'zz.bas');
  assert.equal(project.files[2].path, 'm0000.bas');
  assert.equal(project.truncated, true);
  assert.equal(project.total, 1101);
});

check('save sends If-Match, a stale version is refused, a new file is create-only', async () => {
  const ws = fakeDesktop({ 'WasBas/P/wasbas.json': MANIFEST_TEXT, 'WasBas/P/src/main.bas': 'Print 1\n' });
  const store = IDE.createProjects({ api: ws.api, t });
  const project = plain(await store.open('WasBas/P'));
  const main = project.files.find((f) => f.path === 'src/main.bas');
  const saved = plain(await store.save('WasBas/P', 'src/main.bas', 'Print 2\n', main.version));
  assert.equal(ws.files.get('WasBas/P/src/main.bas'), 'Print 2\n');
  assert.deepEqual(saved, { version: ws.versions.get('WasBas/P/src/main.bas'), path: 'src/main.bas' });
  assert.equal(puts(ws).at(-1).headers['If-Match'], main.version);
  assert.equal(puts(ws).at(-1).headers['If-None-Match'], undefined);
  assert.equal((await rejection(store.save('WasBas/P', 'src/main.bas', 'Print 3\n', main.version))).status, 409);
  assert.equal(ws.files.get('WasBas/P/src/main.bas'), 'Print 2\n');
  const created = plain(await store.createFile('WasBas/P', 'src/util.bas', "' util\n"));
  assert.equal(created.path, 'src/util.bas');
  assert.equal(ws.files.get('WasBas/P/src/util.bas'), "' util\n");
  assert.equal(puts(ws).at(-1).headers['If-None-Match'], '*');
  assert.equal((await rejection(store.createFile('WasBas/P', 'src/UTIL.bas', ''))).code, 'file_exists');
  for (const bad of ['../x.bas', 'notes.txt', '.hidden.bas', 'a//', 'src/bad?.bas', 'dir./x.bas']) {
    assert.equal((await rejection(store.createFile('WasBas/P', bad, ''))).code, 'bad_path', bad);
  }
});

check('copyExample copies into WasBas/<id>, then <id>-2 …, manifest last, paths checked before writing', async () => {
  const detail = { id: 'mandelbrot', title: 'Mandelbrot', files: [{ path: 'wasbas.json', text: MANIFEST_TEXT }, { path: 'src/main.bas', text: 'Print "M"\n' }] };
  const ws = fakeDesktop({ 'WasBas/mandelbrot/wasbas.json': MANIFEST_TEXT });
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/mandelbrot-2' });
  assert.equal(ws.files.get('WasBas/mandelbrot-2/src/main.bas'), 'Print "M"\n');
  assert.equal(ws.files.get('WasBas/mandelbrot-2/wasbas.json'), MANIFEST_TEXT);
  assert.deepEqual(puts(ws).map((c) => c.body.path), ['WasBas/mandelbrot-2/src/main.bas', 'WasBas/mandelbrot-2/wasbas.json']);
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/mandelbrot-3' });
  assert.equal((await rejection(store.copyExample({ id: '../x', files: detail.files }))).code, 'bad_name');
  assert.equal((await rejection(store.copyExample({ id: 'evil', files: [{ path: 'src/main.bas', text: '' }, { path: '../escape.bas', text: '' }] }))).code, 'bad_path');
  assert.equal(puts(ws).some((c) => c.body.path.startsWith('WasBas/evil')), false);
});

check('explicit preview saves reject collisions, preserve edits and return save versions', async () => {
  const ws = fakeDesktop({ 'WasBas/Lab/wasbas.json': MANIFEST_TEXT });
  const store = IDE.createProjects({ api: ws.api, t });
  const files = [{ path: 'wasbas.json', text: MANIFEST_TEXT }, { path: 'src/main.bas', text: 'Print 23\n' }];
  assert.equal((await rejection(store.copyExample({ files }, 'lab'))).code, 'exists');
  assert.equal((await rejection(store.copyExample({ files }, '../Lab'))).code, 'bad_name');
  assert.equal((await rejection(store.manage('rename', 'WasBas/Lab', 'Lab'))).code, 'exists');
  assert.equal((await rejection(store.manage('trash', 'WasBas/Lab/src'))).code, 'bad_path');
  assert.equal(puts(ws).length, 0);
  const saved = await store.copyExample({ files }, 'New lab');
  assert.equal(saved.root, 'WasBas/New lab');
  assert.equal(ws.files.get(saved.root + '/src/main.bas'), 'Print 23\n');
  assert.ok(saved.versions.get('src/main.bas'));
  assert.ok(saved.versions.get('wasbas.json'));
});

check('copyExample uploads the checked assets first, create-only, then the files, wasbas.json last', async () => {
  const glb = Uint8Array.of(0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 255);
  const wav = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 0);
  const b64 = (bytes) => Buffer.from(bytes).toString('base64');
  const files = [{ path: 'wasbas.json', text: MANIFEST_TEXT }, { path: 'src/main.bas', text: 'Print "O"\n' }];
  const detail = { id: 'orrery', files, assets: [{ path: 'assets/orrery.glb', data: b64(glb) }, { path: 'assets/tick.wav', data: b64(wav) }] };
  const ws = fakeDesktop();
  const store = IDE.createProjects({ api: ws.api, t });
  assert.deepEqual(plain(await store.copyExample(detail)), { root: 'WasBas/orrery' });
  const writes = ws.calls.filter((c) => c.method !== 'GET').map((c) => c.upload || c.body.path);
  assert.deepEqual(writes, ['WasBas/orrery/assets/orrery.glb', 'WasBas/orrery/assets/tick.wav', 'WasBas/orrery/src/main.bas', 'WasBas/orrery/wasbas.json']);
  assert.deepEqual([...ws.files.get('WasBas/orrery/assets/orrery.glb')], [...glb]);
  assert.deepEqual([...ws.files.get('WasBas/orrery/assets/tick.wav')], [...wav]);
  for (const c of ws.calls.filter((c) => c.upload)) assert.equal(c.headers['If-None-Match'], '*');
  const pics = [{ path: 'assets/pic.png', data: b64(wav) }, { path: 'assets/photo-1.jpg', data: b64(wav) }];
  assert.deepEqual(plain(await store.copyExample({ id: 'pics', files, assets: pics })), { root: 'WasBas/pics' });
  assert.ok(ws.files.has('WasBas/pics/assets/photo-1.jpg'));
  const full = ['a.wav', 'b.wav', 'c.png', 'd.jpg'].map((n) => ({ path: 'assets/' + n, data: b64(new Uint8Array(512 * 1024)) }));
  assert.deepEqual(plain(await store.copyExample({ id: 'full', files, assets: full })), { root: 'WasBas/full' });
  const bad = [
    { path: 'assets/../x.glb', data: b64(glb) },
    { path: 'assets/x.exe', data: b64(glb) },
    { path: 'assets/x.gif', data: b64(wav) },
    { path: 'assets/x.jpeg', data: b64(wav) },
    { path: 'src/x.wav', data: b64(wav) },
    { path: 'assets/Tick.wav', data: b64(wav) },
    { path: 'assets/x.wav', data: 'not base64!' },
    { path: 'assets/x.wav', data: '' },
    { path: 'assets/x.wav', data: b64(new Uint8Array(512 * 1024 + 1)) },
  ];
  for (const asset of bad) {
    assert.equal((await rejection(store.copyExample({ id: 'evil', files, assets: [asset] }))).code, 'bad_path', asset.path);
  }
  const over = full.concat([{ path: 'assets/e.wav', data: b64(wav) }]);
  assert.equal((await rejection(store.copyExample({ id: 'evil', files, assets: over }))).code, 'bad_path');
  const twice = [{ path: 'assets/x.wav', data: b64(wav) }, { path: 'assets/x.wav', data: b64(wav) }];
  assert.equal((await rejection(store.copyExample({ id: 'evil', files, assets: twice }))).code, 'bad_path');
  assert.equal([...ws.files.keys()].some((p) => p.startsWith('WasBas/evil')), false);
});

check('a read-only store refuses every write with Error("readonly") and still opens', async () => {
  const ws = fakeDesktop({ 'WasBas/P/wasbas.json': MANIFEST_TEXT, 'WasBas/P/src/main.bas': 'Print 1\n' });
  const store = IDE.createProjects({ api: ws.api, t, readonly: true });
  const attempts = [
    () => store.create('New'),
    () => store.manage('rename', 'WasBas/P', 'Other'),
    () => store.manage('duplicate', 'WasBas/P', 'Other'),
    () => store.manage('trash', 'WasBas/P'),
    () => store.save('WasBas/P', 'src/main.bas', 'x', 'v1'),
    () => store.createFile('WasBas/P', 'b.bas', ''),
    () => store.copyExample({ id: 'demo', files: [{ path: 'src/main.bas', text: '' }] }),
  ];
  for (const attempt of attempts) {
    const err = await rejection(attempt());
    assert.equal(err.message, 'readonly');
    assert.equal(err.code, 'readonly');
  }
  assert.equal(puts(ws).length, 0);
  assert.equal((await store.open('WasBas/P')).entry, 'src/main.bas');
});

check('projectUtil: names, new-file paths, templates and freeName', () => {
  const u = IDE.projectUtil;
  assert.equal(u.validName('My program'), true);
  assert.equal(u.validName('My program.'), false);
  assert.equal(u.validNewFile('src/util.bas'), true);
  assert.equal(u.validNewFile('src/util.txt'), false);
  assert.equal(u.mainText('X'), `' X\nPrint "Hello, WasBas!"\n`);
  assert.equal(u.MANIFEST_TEXT, MANIFEST_TEXT);
  assert.equal(u.freeName('My program', ['my program', 'My program 2']), 'My program 3');
  assert.equal(u.freeName('Fresh', []), 'Fresh');
});

const png = 'assets/gm-123456abcdef-ship.png';
const notice = 'assets/gm-123456abcdef-license.txt';
const project = 'WasBas/Space';
const catalog = (ide = IDE) => ide.projectUtil.catalogAssets({ [png]: 'AQID', [notice]: 'BA==' });

check('a failed notice upload cannot strand a required image in a saved project', async () => {
  const ws = fakeDesktop({ [project + '/wasbas.json']: MANIFEST_TEXT });
  const api = (url, opts) => {
    if (opts?.body?.get('file').name.endsWith('.txt')) throw httpError(403, { error: 'readonly' });
    return ws.api(url, opts);
  };
  const store = IDE.createProjects({ api, t, readonly: false });
  await assert.rejects(store.importAssets(project, catalog(), new AbortController().signal), { status: 403 });
  assert.equal(ws.files.has(project + '/' + png), false);
});

check('an import cannot force the next export over its locked file budget', async () => {
  const ws = fakeDesktop({ [project + '/wasbas.json']: MANIFEST_TEXT });
  for (let i = 0; i < 4; i++) ws.files.set(project + '/assets/gm-111111111111-p' + i + '.png', { byteLength: 16 * 1024 * 1024 });
  const store = IDE.createProjects({ api: ws.api, t, readonly: false });
  await assert.rejects(store.importAssets(project, catalog(), new AbortController().signal), { code: 'asset_limit' });
  assert.equal(ws.calls.some(c => c.method === 'POST'), false);
});

check('changed project assets are protected before any write, while equal files can be reused', async () => {
  const ws = fakeDesktop({ [project + '/' + png]: new Uint8Array([9]) });
  const ide = loadIDE(async url => ({
    ok: true, arrayBuffer: async () => ws.files.get(new URL(url, 'http://desktop.test').searchParams.get('path')).buffer,
  }));
  const store = ide.createProjects({ api: ws.api, t, readonly: false });
  const insert = () => store.importAssets(project, catalog(ide), new AbortController().signal);
  const conflict = await rejection(insert());
  assert.equal(conflict.code, 'file_exists');
  assert.deepEqual(plain(conflict.vars), { path: png });
  assert.equal(ws.calls.some(c => c.method === 'POST'), false);
  ws.files.set(project + '/' + png, new Uint8Array([1, 2, 3]));
  await insert();
  await insert();
  assert.deepEqual(ws.calls.filter(c => c.upload).map(c => c.upload), [project + '/' + notice]);
  assert.equal(ide.projectUtil.catalogPath.test('assets/gm-123456abcdef-private.txt'), false);
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    await fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n  ${err && err.stack ? err.stack : err}`);
  }
}
if (failed) {
  console.error(`wasbas desktop projects: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas desktop projects: ${checks.length} checks OK`);

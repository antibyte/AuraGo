/* WasBas projects: the workspace side of the IDE (Part 0 §8.3). A project is a folder WasBas/<name>/ with wasbas.json
   and its .bas files (P2-13); a .bas file anywhere else opens as a one-file project whose folder is not scanned
   (P2-14). All I/O goes through the desktop api(): GET /api/desktop/files (also recursive), GET, PUT and PATCH
   /api/desktop/file, and POST /api/desktop/{copy,trash,upload} for folder actions and demo assets. A save sends
   If-Match with the version that was read and a new file If-None-Match: *, so a change
   made elsewhere is never overwritten silently (the desktop then asks whether to replace it or keep both; "keep both"
   writes another path, which save and createFile return). Rejections carry .code (readonly, bad_name, exists,
   bad_path, file_exists, not_found) and .vars for the message.
   Publishes WasBasIDE.createProjects({api, t, readonly}) and WasBasIDE.projectUtil (pure helpers). */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const ROOT = 'WasBas';
    const MANIFEST = 'wasbas.json';
    const MANIFEST_TEXT = '{\n  "entry": "src/main.bas"\n}\n';
    const MAIN_PATH = 'src/main.bas';
    const MAX_BAS = 200;
    const LIST_LIMIT = 1000;
    const LIST_PAGES = 5;
    const READ_CONCURRENCY = 6;
    const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$/;
    const SEGMENT_RE = /^[A-Za-z0-9_][A-Za-z0-9 _.-]{0,63}$/;
    const BAS_RE = /\.bas$/i;
    // Gallery models, sound files, music and pictures (PNG, JPEG): 1 byte to 512 KiB each, together at most
    // 2 MiB and 32 files. The server's examples package enforces the same limits.
    const ASSET_RE = /^assets\/[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav|mid|midi|mod|bfxr|png|jpg)$/;
    const BASE64_RE = /^[A-Za-z0-9+\/]*={0,2}$/;
    const MAX_ASSET_BYTES = 512 * 1024;
    const MAX_DEMO_ASSET_BYTES = 2 * 1024 * 1024;
    const MAX_DEMO_ASSETS = 32;

    function mainText(name) {
        return "' " + name + '\nPrint "Hello, WasBas!"\n';
    }

    function validName(name) {
        return typeof name === 'string' && NAME_RE.test(name) && !/[. ]$/.test(name);
    }

    function normalize(path) {
        return String(path == null ? '' : path).replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '');
    }

    // safeRel accepts a relative path without empty, "." or ".." segments and without control or reserved characters.
    function safeRel(path) {
        if (typeof path !== 'string' || !path || path.length > 1024 || /[\0-\x1f\x7f:*?"<>|\\]/.test(path)) return false;
        return path.split('/').every(seg => seg !== '' && seg !== '.' && seg !== '..');
    }

    function validNewFile(path) {
        if (!safeRel(path) || path.length > 240 || !BAS_RE.test(path)) return false;
        return path.split('/').every(seg => SEGMENT_RE.test(seg) && !/[. ]$/.test(seg));
    }

    function dirname(path) {
        const at = path.lastIndexOf('/');
        return at < 0 ? '' : path.slice(0, at);
    }

    function basename(path) {
        return path.slice(path.lastIndexOf('/') + 1);
    }

    function joinPath(dir, rel) {
        return dir ? dir + '/' + rel : rel;
    }

    function relativeTo(root, path) {
        return root && path.startsWith(root + '/') ? path.slice(root.length + 1) : path;
    }

    function hidden(rel) {
        return rel.split('/').some(seg => seg.startsWith('.'));
    }

    function byName(a, b) {
        return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);
    }

    // freeName returns base, or "base 2", "base 3", … up to 99: the first one no name in taken uses (case-insensitive).
    function freeName(base, taken) {
        const used = new Set((taken || []).map(name => String(name).toLowerCase()));
        for (let n = 1; n <= 99; n++) {
            const candidate = n === 1 ? base : base + ' ' + n;
            if (!used.has(candidate.toLowerCase())) return candidate;
        }
        return base;
    }

    function codeError(code, vars) {
        const err = new Error(code);
        err.code = code;
        err.vars = vars || {};
        return err;
    }

    // exampleAssets checks and decodes detail.assets ([{path, data}], data in base64) before anything is written. A bad
    // or repeated path, bad base64 or a size over a cap rejects the whole copy with bad_path.
    function exampleAssets(detail) {
        const list = detail ? detail.assets : null;
        if (list == null) return [];
        if (!Array.isArray(list) || list.length > MAX_DEMO_ASSETS) throw codeError('bad_path', { path: 'assets' });
        const seen = new Set();
        let total = 0;
        return list.map(asset => {
            const rel = asset && typeof asset.path === 'string' ? asset.path : '';
            const data = asset && typeof asset.data === 'string' ? asset.data : '';
            const size = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
            total += size;
            if (!ASSET_RE.test(rel) || seen.has(rel) || data.length % 4 !== 0 || size < 1 || size > MAX_ASSET_BYTES
                || total > MAX_DEMO_ASSET_BYTES || !BASE64_RE.test(data)) throw codeError('bad_path', { path: rel || 'assets' });
            seen.add(rel);
            const raw = atob(data);
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
            return { name: rel.slice(rel.indexOf('/') + 1), bytes };
        });
    }

    // Catalog files use the project and export budgets. The tighter gallery
    // limits above continue to apply to every example received from the server.
    const catalogPath = /^assets\/gm-([a-f0-9]{12})-(?:[a-z0-9_-]+\.(?:png|glb|wav)|license\.txt)$/;
    const licensePath = key => 'assets/gm-' + key + '-license.txt';

    function catalogAssets(encoded) {
        const files = new Map();
        let total = 0;
        for (const [path, data] of Object.entries(encoded || {})) {
            const match = catalogPath.exec(path);
            if (!match || typeof data !== 'string' || data.length > 24 * 1024 * 1024 ||
                !Object.hasOwn(encoded, licensePath(match[1]))) throw codeError('bad_path', { path });
            const raw = atob(data);
            total += raw.length;
            if (!raw.length || raw.length > 16 * 1024 * 1024 || total > 64 * 1024 * 1024) throw codeError('bad_path', { path });
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
            files.set(path, bytes);
        }
        return files;
    }

    function projectAssets(map) {
        const files = [];
        for (const [path, bytes] of map) {
            if ((!catalogPath.test(path) && !ASSET_RE.test(path)) || !(bytes instanceof Uint8Array)) throw codeError('bad_path', { path });
            files.push({ name: path.slice(7), bytes });
        }
        return files;
    }

    async function mapLimit(items, limit, fn) {
        const out = new Array(items.length);
        let next = 0;
        async function worker() {
            while (next < items.length) {
                const index = next++;
                out[index] = await fn(items[index], index);
            }
        }
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
        return out;
    }

    function createProjects(options) {
        const opts = options || {};
        const api = opts.api;
        const readonly = !!opts.readonly;
        if (typeof api !== 'function') throw new TypeError('createProjects needs the desktop api');

        function guardWrite() {
            if (readonly) throw codeError('readonly');
        }

        async function listDir(path) {
            try {
                const body = await api('/api/desktop/files?path=' + encodeURIComponent(path));
                return Array.isArray(body && body.files) ? body.files : [];
            } catch (err) {
                if (err && (err.status === 400 || err.status === 404)) return [];
                throw err;
            }
        }

        async function hasEntry(dir, name) {
            const lower = name.toLowerCase();
            return (await listDir(dir)).some(entry => String((entry && entry.name) || '').toLowerCase() === lower);
        }

        async function readFile(path) {
            const body = await api('/api/desktop/file?path=' + encodeURIComponent(path));
            return { text: typeof (body && body.content) === 'string' ? body.content : '', version: String((body && body.version) || '') };
        }

        async function writeFile(path, text, version) {
            const headers = { 'Content-Type': 'application/json' };
            if (version) headers['If-Match'] = version;
            else headers['If-None-Match'] = '*';
            const body = await api('/api/desktop/file', { method: 'PUT', headers, body: JSON.stringify({ path, content: String(text) }) });
            return { version: String((body && body.version) || ''), path: String((body && body.path) || path) };
        }

        async function list() {
            const dirs = (await listDir(ROOT)).filter(entry => entry && entry.type === 'directory' && entry.name && !String(entry.name).startsWith('.'));
            const found = await mapLimit(dirs, READ_CONCURRENCY, async entry => {
                const path = joinPath(ROOT, String(entry.name));
                const inner = await listDir(path);
                return inner.some(item => item && item.type !== 'directory' && item.name === MANIFEST) ? { name: String(entry.name), path } : null;
            });
            return found.filter(Boolean).sort((a, b) => byName(a.name, b.name));
        }

        async function create(name, initialSource) {
            guardWrite();
            const clean = String(name == null ? '' : name).trim();
            if (!validName(clean)) throw codeError('bad_name', { name: clean });
            if (await hasEntry(ROOT, clean)) throw codeError('exists', { name: clean });
            const root = joinPath(ROOT, clean);
            // main.bas first: a folder without wasbas.json is not listed, so an interrupted create leaves no project.
            for (const [rel, text] of [[MAIN_PATH, initialSource ?? mainText(clean)], [MANIFEST, MANIFEST_TEXT]]) {
                const target = joinPath(root, rel);
                const saved = await writeFile(target, text, '');
                if (saved.path !== target) throw codeError('exists', { name: clean });
            }
            return { root };
        }

        async function open(target) {
            const path = normalize(target);
            if (!safeRel(path)) throw codeError('not_found', { path: String(target == null ? '' : target) });
            if (basename(path) === MANIFEST) return openFolder(dirname(path));
            if (BAS_RE.test(path)) return openSingle(path);
            return openFolder(path);
        }

        async function openSingle(path) {
            let file;
            try {
                file = await readFile(path);
            } catch (err) {
                if (err && (err.status === 400 || err.status === 404)) throw codeError('not_found', { path });
                throw err;
            }
            const name = basename(path);
            return { root: dirname(path), single: true, entry: name, files: [{ path: name, text: file.text, version: file.version }], truncated: false };
        }

        async function listTree(root, requireComplete = false) {
            const found = [];
            for (let page = 0, offset = 0; page < LIST_PAGES; page++) {
                let body;
                try {
                    body = await api('/api/desktop/files?path=' + encodeURIComponent(root) + '&recursive=true&limit=' + LIST_LIMIT + '&offset=' + offset);
                } catch (err) {
                    if (err && (err.status === 400 || err.status === 404)) throw codeError('not_found', { path: root });
                    throw err;
                }
                const files = Array.isArray(body && body.files) ? body.files : [];
                found.push(...files);
                if (!body.has_more) break;
                if (requireComplete && (!files.length || page + 1 === LIST_PAGES)) throw codeError('too_large', { path: root });
                if (!files.length) break;
                offset += files.length;
            }
            return found;
        }

        // Only offer visible program assets. Never collect source buffers, editor metadata or project saves.
        async function listAssets(root) {
            const assets = [];
            for (const item of await listTree(root, true)) {
                if (!item || item.type === 'directory' || !String(item.path).startsWith(root + '/assets/')) continue;
                const path = item.path.slice(root.length + 1);
                if (!safeRel(path) || hidden(path) || BAS_RE.test(path) || basename(path) === MANIFEST) continue;
                assets.push({ path, size: Number(item.size) || 0 });
            }
            return assets.sort((a, b) => a.path.localeCompare(b.path));
        }

        async function openFolder(root) {
            if (!root) throw codeError('not_found', { path: root });
            const prefix = root + '/';
            let manifest = false;
            const bas = [];
            for (const item of await listTree(root)) {
                if (!item || item.type === 'directory') continue;
                const full = normalize(item.path || '');
                const rel = full.startsWith(prefix) ? full.slice(prefix.length) : full;
                if (!safeRel(rel) || hidden(rel)) continue;
                if (rel === MANIFEST) manifest = true;
                else if (BAS_RE.test(rel)) bas.push(rel);
            }
            bas.sort(byName);
            let wanted = '';
            let manifestFile = null;
            if (manifest) {
                manifestFile = await readFile(joinPath(root, MANIFEST));
                try {
                    const parsed = JSON.parse(manifestFile.text);
                    if (parsed && typeof parsed.entry === 'string') wanted = normalize(parsed.entry);
                } catch {
                    wanted = '';
                }
            }
            const entry = [wanted, MAIN_PATH, 'main.bas'].find(candidate => candidate && bas.includes(candidate)) || (bas.length === 1 ? bas[0] : '');
            const ordered = entry ? [entry].concat(bas.filter(rel => rel !== entry)) : bas.slice();
            const kept = ordered.slice(0, MAX_BAS);
            const texts = await mapLimit(kept, READ_CONCURRENCY, rel => readFile(joinPath(root, rel)));
            const files = kept.map((rel, i) => ({ path: rel, text: texts[i].text, version: texts[i].version }));
            if (manifestFile) files.unshift({ path: MANIFEST, text: manifestFile.text, version: manifestFile.version });
            return { root, single: false, entry, files, truncated: ordered.length > MAX_BAS, total: ordered.length };
        }

        async function save(root, path, text, version) {
            guardWrite();
            const rel = normalize(path);
            if (!safeRel(rel)) throw codeError('bad_path', { path: String(path == null ? '' : path) });
            const target = joinPath(root || '', rel);
            const saved = await writeFile(target, text == null ? '' : text, version || '');
            return { version: saved.version, path: relativeTo(root || '', saved.path) };
        }

        async function createFile(root, path, text) {
            guardWrite();
            const rel = normalize(path);
            if (!validNewFile(rel)) throw codeError('bad_path', { path: String(path == null ? '' : path) });
            const target = joinPath(root || '', rel);
            if (await hasEntry(dirname(target), basename(target))) throw codeError('file_exists', { path: rel });
            const saved = await writeFile(target, text == null ? '' : text, '');
            return { version: saved.version, path: relativeTo(root || '', saved.path) };
        }

        // uploadAsset writes one decoded asset create-only into dir (POST /api/desktop/upload) and returns the saved path.
        async function uploadAsset(dir, asset, signal) {
            const form = new FormData();
            form.set('path', dir);
            form.set('file', new Blob([asset.bytes]), asset.name);
            const body = await api('/api/desktop/upload', { method: 'POST', signal, headers: { 'If-None-Match': '*' }, body: form });
            return String((body && body.path) || '');
        }

        // Reusing the same pack must never replace a file edited by the user.
        async function importAssets(root, files, signal) {
            guardWrite();
            // Mandatory catalog files must still fit in a future offline export.
            // Other project assets can be deselected in the export dialog.
            const locked = (await listAssets(root)).filter(item => catalogPath.test(item.path));
            const existing = new Set(locked.map(item => item.path));
            let total = locked.reduce((sum, item) => sum + item.size, 0);
            const uploads = [];
            for (const asset of projectAssets(files)) {
                const path = 'assets/' + asset.name;
                if (!catalogPath.test(path)) throw codeError('bad_path', { path });
                if (!existing.has(path)) {
                    total += asset.bytes.byteLength;
                    uploads.push(asset);
                    continue;
                }
                const res = await fetch('/api/wasbas/asset?path=' + encodeURIComponent(root + '/' + path),
                    { signal, credentials: 'same-origin', cache: 'no-store' });
                const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
                if (!bytes || bytes.length !== asset.bytes.length || !bytes.every((b, i) => b === asset.bytes[i])) {
                    throw codeError('file_exists', { path });
                }
            }
            if (total > 64 * 1024 * 1024) throw codeError('asset_limit');
            // If interrupted, a reusable notice is harmless. A media file
            // without its required notice would prevent subsequent exports.
            uploads.sort((a, b) => Number(b.name.endsWith('.txt')) - Number(a.name.endsWith('.txt')));
            for (const asset of uploads) {
                signal.throwIfAborted();
                const path = 'assets/' + asset.name;
                if (await uploadAsset(root + '/assets', asset, signal) !== root + '/' + path) {
                    throw codeError('file_exists', { path });
                }
            }
        }

        async function copyExample(detail, requestedName, snapshot) {
            guardWrite();
            const id = requestedName === undefined ? String((detail && detail.id) || '') : String(requestedName).trim();
            const files = Array.isArray(detail && detail.files) ? detail.files.filter(file => file && typeof file.path === 'string') : [];
            if (!validName(id) || !files.length) throw codeError('bad_name', { name: id });
            for (const file of files) {
                const rel = normalize(file.path);
                if (!safeRel(rel) || hidden(rel)) throw codeError('bad_path', { path: file.path });
            }
            const assets = snapshot ? projectAssets(snapshot) : exampleAssets(detail);
            const used = new Set((await listDir(ROOT)).map(entry => String((entry && entry.name) || '').toLowerCase()));
            let name = '';
            for (let n = 1; n <= (requestedName === undefined ? 99 : 1) && !name; n++) {
                const candidate = n === 1 ? id : id + '-' + n;
                if (!used.has(candidate.toLowerCase())) name = candidate;
            }
            if (!name) throw codeError('exists', { name: id });
            const root = joinPath(ROOT, name);
            // Assets first and wasbas.json last: a folder without wasbas.json is not listed, so an interrupted copy
            // leaves no half project.
            const assetDir = joinPath(root, 'assets');
            for (const asset of assets) {
                if (await uploadAsset(assetDir, asset) !== assetDir + '/' + asset.name) throw codeError('exists', { name });
            }
            const versions = new Map();
            const isManifest = file => normalize(file.path) === MANIFEST;
            for (const file of files.filter(f => !isManifest(f)).concat(files.filter(isManifest))) {
                const target = joinPath(root, normalize(file.path));
                const saved = await writeFile(target, typeof file.text === 'string' ? file.text : '', '');
                if (saved.path !== target) throw codeError('exists', { name });
                versions.set(file.path, saved.version);
            }
            return requestedName === undefined ? { root } : { root, versions };
        }

        // Only direct project folders from a fresh listing are eligible for whole-folder actions.
        async function manage(action, path, name) {
            guardWrite();
            if (!(await list()).some(item => item.path === path && !/[\\/]/.test(item.name))) throw codeError('bad_path');
            const headers = { 'Content-Type': 'application/json' };
            if (action === 'trash') {
                const result = await api('/api/desktop/trash', { method: 'POST', headers, body: JSON.stringify({ paths: [path] }) });
                if (!result?.moves?.length) throw codeError('bad_path');
                return result;
            }
            if (action !== 'rename' && action !== 'duplicate') throw codeError('bad_path');
            const clean = String(name || '').trim();
            if (!validName(clean)) throw codeError('bad_name');
            if (await hasEntry(ROOT, clean)) throw codeError('exists', { name: clean });
            const dest = joinPath(ROOT, clean);
            const rename = action === 'rename';
            const body = rename ? { old_path: path, new_path: dest } : { source_path: path, dest_path: dest };
            headers['If-None-Match'] = '*';
            const result = await api('/api/desktop/' + (rename ? 'file' : 'copy'), {
                method: rename ? 'PATCH' : 'POST', headers, body: JSON.stringify(body)
            });
            return { root: result.path || dest };
        }

        return { list, create, open, save, createFile, copyExample, listAssets, importAssets, manage };
    }

    IDE.createProjects = createProjects;
    // sourceFiles keeps the valid, distinct .bas files of a manual example or generated program.
    function sourceFiles(source) {
        const list = source && Array.isArray(source.files) ? source.files : [];
        const seen = new Set();
        const files = [];
        for (const file of list) {
            if (!file || files.length >= MAX_BAS) continue;
            const path = normalize(String(file.path || file.name || ''));
            if (!validNewFile(path) || seen.has(path.toLowerCase())) continue;
            seen.add(path.toLowerCase());
            files.push({ path, text: String(file.text == null ? '' : file.text), version: '' });
        }
        return files;
    }

    IDE.projectUtil = { ROOT, MANIFEST, MANIFEST_TEXT, MAIN_PATH, MAX_BAS, mainText, validName, validNewFile, safeRel, normalize, dirname, basename, joinPath, freeName, sourceFiles, exampleAssets, catalogAssets, catalogPath, licensePath };
})();

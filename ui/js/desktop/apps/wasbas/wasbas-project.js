/* WasBas projects: the workspace side of the IDE (Part 0 §8.3). A project is a folder WasBas/<name>/ with wasbas.json
   and its .bas files (P2-13); a .bas file anywhere else opens as a one-file project whose folder is not scanned
   (P2-14). All I/O goes through the desktop api(): GET /api/desktop/files (also recursive), GET and PUT
   /api/desktop/file. A save sends If-Match with the version that was read and a new file If-None-Match: *, so a change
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

        async function create(name) {
            guardWrite();
            const clean = String(name == null ? '' : name).trim();
            if (!validName(clean)) throw codeError('bad_name', { name: clean });
            if (await hasEntry(ROOT, clean)) throw codeError('exists', { name: clean });
            const root = joinPath(ROOT, clean);
            // main.bas first: a folder without wasbas.json is not listed, so an interrupted create leaves no project.
            for (const [rel, text] of [[MAIN_PATH, mainText(clean)], [MANIFEST, MANIFEST_TEXT]]) {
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

        async function listTree(root) {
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
                if (!body.has_more || !files.length) break;
                offset += files.length;
            }
            return found;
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

        async function copyExample(detail) {
            guardWrite();
            const id = String((detail && detail.id) || '');
            const files = Array.isArray(detail && detail.files) ? detail.files.filter(file => file && typeof file.path === 'string') : [];
            if (!validName(id) || !files.length) throw codeError('bad_name', { name: id });
            for (const file of files) {
                const rel = normalize(file.path);
                if (!safeRel(rel) || hidden(rel)) throw codeError('bad_path', { path: file.path });
            }
            const used = new Set((await listDir(ROOT)).map(entry => String((entry && entry.name) || '').toLowerCase()));
            let name = '';
            for (let n = 1; n <= 99 && !name; n++) {
                const candidate = n === 1 ? id : id + '-' + n;
                if (!used.has(candidate.toLowerCase())) name = candidate;
            }
            if (!name) throw codeError('exists', { name: id });
            const root = joinPath(ROOT, name);
            const isManifest = file => normalize(file.path) === MANIFEST;
            for (const file of files.filter(f => !isManifest(f)).concat(files.filter(isManifest))) {
                const target = joinPath(root, normalize(file.path));
                const saved = await writeFile(target, typeof file.text === 'string' ? file.text : '', '');
                if (saved.path !== target) throw codeError('exists', { name });
            }
            return { root };
        }

        return { list, create, open, save, createFile, copyExample };
    }

    IDE.createProjects = createProjects;
    IDE.projectUtil = { ROOT, MANIFEST, MANIFEST_TEXT, MAIN_PATH, MAX_BAS, mainText, validName, validNewFile, safeRel, normalize, dirname, basename, joinPath, freeName };
})();

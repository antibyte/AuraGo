// The files of two workspaces for TestCodeStudioFilesBrowser. It answers like the server: nothing that has the name already is
// replaced without "replace", a replaced or deleted text goes to the history, a folder goes with all that is in it. Every save is
// a version of the local history. A file that is no text is a Uint8Array.
(() => {
    const W = '/workspace';
    const parent = path => path.slice(0, path.lastIndexOf('/'));
    const json = (value, status) => new Response(JSON.stringify(value), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
    const refuse = (status, code, more) => json({ error: 'refused: ' + code, code, ...more }, status);
    const before = window.fetch;
    // A download is a link that is clicked. Here it is only noted.
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute('download')) lab.downloads.push([this.getAttribute('download'), new URL(this.href).search]);
        else click.call(this);
    };
    const hash = '1'.repeat(40);
    const project = {
        'go.mod': 'module orbit\n', 'README.md': '# Orbit\n', 'cmd/orbit/main.go': 'package main\n',
        'internal/store/store.go': 'package store\n\ntype Store struct {\n}\n\nfunc (s *Store) Put(id string) {\n\tprintln(id)\n}\n\nfunc Open() *Store {\n\treturn nil\n}\n',
        'internal/store/store_test.go': 'package store\n', 'internal/api/router.go': 'package api\n', 'docs/store.go': 'an old text\n', 'docs/guide.md': '# Guide\n'
    };
    // times: when a file was written, for those that are newer than the project.
    const tree = files => ({ files: new Map(Object.entries(files).map(([name, text]) => [W + '/' + name, text])), folders: new Set([W]), times: new Map(), versions: [] });
    const lab = window.lab = {
        trees: { local: tree(project), 'ws-2': tree({ 'other.txt': 'the other computer\n', 'go.mod': 'module other\n' }) },
        committed: 'as it was committed\n', tracked: null, branch: 'main', differs: [], stashes: [], limit: 4 << 20, recording: true, skipped: {}, // of the local history: { path: reason }
        copying: {}, // more for the answer of a copy: { skipped, changed, left }; with { status, code } it is refused
        downloads: [], // [name, query] of the links that were clicked
        lost: [], // methods and routes whose next answer gets lost after the thing was done: 'PATCH file'
        refusing: null, // { method, route, status, code }: every such request is refused, and nothing is done
        sent: [], hold: null, changes: [{ path: 'internal/store/store.go', index: ' ', worktree: 'M' }, { path: 'docs/guide.md', index: '?', worktree: '?' }],
        wait: (label, check, ms) => csWait(check, ms || 9000).catch(() => { throw Error('waited in vain for ' + label); }),
        get: selector => csRoot().querySelector(selector), all: selector => [...csRoot().querySelectorAll(selector)],
        row: name => csRoot().querySelector('.cs-tree-item[data-file-path="' + W + '/' + name + '"]'),
        // The tree as text: dots for the depth, + and - for folders.
        lines: () => lab.all('.cs-tree-rows > .cs-row').map(row => '.'.repeat(row.getAttribute('aria-level') - 1) + (row.querySelector('.cs-file-name') || row).textContent.trim()
            + ({ true: ' +', false: ' -' }[row.getAttribute('aria-expanded')] || '')),
        key: (name, init) => { const row = lab.row(name); row.focus(); csKey(row, typeof init === 'string' ? { key: init } : init); },
        type(element, value) { element.focus(); element.value = value; element.dispatchEvent(new Event('input', { bubbles: true })); },
        field: () => lab.wait('the name field', () => lab.get('[data-tree-name]')),
        async name(text) { const field = await lab.field(); lab.type(field, text); csKey(field, { key: 'Enter' }); return field; },
        choose: async id => { const button = await lab.wait('the choice ' + id, () => document.querySelector('[data-choice="' + id + '"]')); button.click(); },
        notice: () => lab.wait('a notice', () => document.querySelector('.cs-notice')),
        undo: async () => (await lab.wait('Undo', () => document.querySelector('.cs-notice .cs-btn'))).click(),
        // A text of the app: from the locale, or in English until the locale has it.
        word: (key, english) => (t(key) === key ? english : t(key)),
        text: (name, workspace) => lab.trees[workspace || 'local'].files.get(W + '/' + name),
        take: (method, route) => { const mine = lab.sent.filter(item => item.method === method && item.route === route); lab.sent = lab.sent.filter(item => !mine.includes(item)); return mine; },
        pause(method, route) { const gate = { method, route, reached: false }; gate.open = new Promise(resolve => { gate.release = resolve; }); return lab.hold = gate; },
        go: id => CodeStudioApp.command('switchWorkspace', id === 'local' ? ['local'] : [id, { connected: true, workspace: { id, kind: 'ssh', device_name: 'Build box', host: '10.0.0.5', port: 22, user: 'dev', root: '/home/dev', capabilities: { git: true, grep: true, lsp: {} } } }], csState().windowId),
        transfer: files => { const data = new DataTransfer(); files.forEach(([name, text]) => data.items.add(new File([text], name))); return data; },
        drag(type, element, data) { const box = element.getBoundingClientRect(); const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: box.left + 60, clientY: box.top + box.height / 2 }); element.dispatchEvent(event); return event; }
    };
    const foldersOf = ({ files, folders }) => {
        const all = new Set(folders);
        files.forEach((_text, path) => { for (let at = parent(path); at.length >= W.length; at = parent(at)) all.add(at); });
        return all;
    };
    const bytesOf = text => (typeof text === 'string' ? new TextEncoder().encode(text) : text);
    const keep = (at, path, text, source, label) => {
        const id = 'v' + (at.versions.length + 1);
        at.versions.push({ id, path, text, sha: 'sha:' + text, size: bytesOf(text).length, source: source || 'save', label: label || '', created_at: new Date(Date.now() - 1000 + at.versions.length).toISOString() });
        return { path, id, sha: '' };
    };
    // What has the name: 'file', 'folder' or ''.
    // What Git says: a file of lab.changes that is not there any more is deleted, a new one that is gone is nothing. With
    // lab.tracked, the names Git knows, every other file is new.
    const gitChanges = at => {
        const there = name => at.files.has(W + '/' + name);
        const listed = lab.changes.map(item => (there(item.path) || item.worktree === '?' ? item : { ...item, worktree: 'D' })).filter(item => there(item.path) || item.worktree !== '?');
        const fresh = lab.tracked ? [...at.files.keys()].map(name => name.slice(W.length + 1)).filter(name => !lab.tracked.has(name) && !listed.some(item => item.path === name)) : [];
        const gone = lab.tracked ? [...lab.tracked].filter(name => !there(name) && !listed.some(item => item.path === name)) : [];
        return [...listed, ...gone.map(path => ({ path, index: ' ', worktree: 'D' })), ...fresh.map(path => ({ path, index: '?', worktree: '?' }))];
    };
    const thing = (at, path) => (at.files.has(path) ? 'file' : foldersOf(at).has(path) ? 'folder' : '');
    const taken = (at, path) => refuse(409, 'file_exists', { type: thing(at, path) });
    // "kept" and "not_kept" of an answer. .env stands for everything that the history does not take.
    const keepReplaced = (at, path, sha) => {
        if (!at.files.has(path)) return { kept: [], not_kept: { count: 0, paths: [] } };
        if (path.endsWith('/.env')) return { kept: [], not_kept: { count: 1, paths: [path], reasons: { [path]: 'secret' } } };
        return { kept: [{ ...keep(at, path, at.files.get(path)), sha }], not_kept: { count: 0, paths: [] } };
    };

    window.fetch = async (url, options = {}) => {
        const at = lab.lost.indexOf((options.method || 'GET') + ' ' + new URL(String(url), location.origin).pathname.replace('/api/code-studio/', ''));
        if (at < 0) return answer(url, options);
        lab.lost.splice(at, 1);
        await answer(url, options);
        return refuse(502, 'bad_gateway');
    };

    async function answer(url, options) {
        const target = new URL(String(url), location.origin);
        const route = target.pathname.replace('/api/code-studio/', '');
        if (route === target.pathname) return before(url, options);
        const method = options.method || 'GET';
        const workspace = (options.headers || {})['X-Code-Studio-Workspace'] || 'local';
        const at = lab.trees[workspace];
        const body = options.body instanceof FormData ? Object.fromEntries(options.body) : options.body ? JSON.parse(options.body) : {};
        lab.sent.push({ method, route, workspace, body, path: target.searchParams.get('path'), query: target.search });
        const gate = lab.hold;
        if (gate && gate.method === method && gate.route === route) {
            lab.hold = null;
            gate.reached = true;
            await gate.open;
        }
        const no = lab.refusing;
        if (no && no.method === method && no.route === route) return refuse(no.status, no.code);
        const path = target.searchParams.get('path');
        const inside = folder => [...at.files.keys()].filter(name => name === folder || name.startsWith(folder + '/'));
        if (route === 'files') {
            const folders = foldersOf(at);
            if (!folders.has(path)) return refuse(400, 'no_folder');
            const entry = (name, type, size) => ({ name: name.split('/').pop(), path: name, type, size, modified: at.times.get(name) || '2026-12-20T10:00:00Z' });
            return json({ status: 'ok', files: [...[...folders].filter(name => name !== path && parent(name) === path).map(name => entry(name, 'directory', 0)),
                ...[...at.files].filter(([name]) => parent(name) === path).map(([name, text]) => entry(name, 'file', bytesOf(text).length))] });
        }
        if (route === 'file' && method === 'GET') {
            const text = at.files.get(path);
            if (text === undefined) return refuse(404, 'file_not_found');
            const size = bytesOf(text).length;
            if (size > lab.limit) return json({ error: 'too large', code: 'file_too_large', size, limit: lab.limit }, 413);
            return json(typeof text === 'string' ? { status: 'ok', path, content: text, sha: 'sha:' + text } : { status: 'ok', path, content: '', binary: true, size });
        }
        if (route === 'download') return at.files.has(path) ? new Response(bytesOf(at.files.get(path)), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytesOf(at.files.get(path)).length) } }) : refuse(404, 'file_not_found');
        if (route === 'file' && method === 'PUT') {
            if (body.expected_sha && body.expected_sha !== 'sha:' + at.files.get(body.path)) return refuse(409, 'file_changed');
            if (body.create_only && thing(at, body.path)) return taken(at, body.path);
            if (at.files.has(body.path) && !at.versions.some(item => item.path === body.path)) keep(at, body.path, at.files.get(body.path), 'baseline');
            at.files.set(body.path, body.content);
            at.times.set(body.path, new Date().toISOString());
            keep(at, body.path, body.content);
            return json({ status: 'ok', sha: 'sha:' + body.content });
        }
        if (route === 'file' && method === 'PATCH') {
            const moving = inside(body.old_path);
            const found = thing(at, body.new_path);
            if (found && (!body.replace || found !== 'file' || !at.files.has(body.old_path))) return taken(at, body.new_path);
            const { kept, not_kept } = keepReplaced(at, body.new_path, '');
            moving.forEach(name => { at.files.set(body.new_path + name.slice(body.old_path.length), at.files.get(name)); at.files.delete(name); });
            if (at.folders.delete(body.old_path)) at.folders.add(body.new_path);
            return json({ status: 'ok', old_path: body.old_path, new_path: body.new_path, kept, not_kept });
        }
        // All of it or nothing. A copy keeps the times of its files. When the page has left meanwhile, there is no copy.
        if (route === 'file/copy') {
            const found = thing(at, body.new_path);
            if (body.path === body.new_path || body.new_path.startsWith(body.path + '/')) return refuse(400, 'invalid_path');
            if (!thing(at, body.path)) return refuse(404, 'file_not_found');
            if (options.signal && options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            if (found && (!body.replace || found !== 'file' || !at.files.has(body.path))) return taken(at, body.new_path);
            if (lab.copying.code) {
                const { status, ...answer } = lab.copying;
                return json({ error: 'refused: ' + answer.code, ...answer }, status);
            }
            const type = thing(at, body.path);
            const { kept, not_kept } = keepReplaced(at, body.new_path, 'sha:' + at.files.get(body.path));
            const sub = [...at.folders].filter(name => name === body.path || name.startsWith(body.path + '/'));
            inside(body.path).forEach(name => {
                const to = body.new_path + name.slice(body.path.length);
                at.files.set(to, at.files.get(name));
                if (at.times.has(name)) at.times.set(to, at.times.get(name));
                else at.times.delete(to);
            });
            sub.forEach(name => at.folders.add(body.new_path + name.slice(body.path.length)));
            const none = { count: 0, paths: [] };
            return json({ status: 'ok', path: body.path, new_path: body.new_path, type, skipped: none, changed: none, kept, not_kept, ...lab.copying });
        }
        if (route === 'file' && method === 'DELETE') {
            const kept = inside(path).map(name => { const version = keep(at, name, at.files.get(name)); at.files.delete(name); return version; });
            at.folders.delete(path);
            return json({ status: 'ok', kept, not_kept: { count: 0, paths: [] } });
        }
        if (route === 'directory') {
            if (at.files.has(body.path)) return taken(at, body.path);
            at.folders.add(body.path);
            return json({ status: 'ok' });
        }
        if (route === 'upload') {
            const name = body.path + '/' + body.file.name;
            if (thing(at, name) && (body.create_only === 'true' || thing(at, name) !== 'file')) return taken(at, name);
            const text = await body.file.text();
            const { kept, not_kept } = keepReplaced(at, name, 'sha:' + text);
            at.files.set(name, text);
            return json({ status: 'ok', path: name, sha: 'sha:' + text, kept, not_kept });
        }
        if (route === 'history' && method === 'DELETE') {
            const kept = at.versions.filter(item => path && item.path !== path);
            const deleted = at.versions.length - kept.length;
            at.versions = kept;
            return json({ status: 'ok', path: path || '', deleted });
        }
        if (route === 'history') return json({ status: 'ok', path, enabled: lab.recording, versions: at.versions.filter(item => item.path === path).map(({ text, ...version }) => version).reverse(), skipped: lab.skipped[path] || '' });
        if (route.startsWith('history/') && method === 'GET') {
            const version = at.versions.find(item => item.id === route.slice(8));
            return version ? json({ status: 'ok', ...version, text: undefined, content: version.text }) : refuse(404, 'history_not_found');
        }
        if (route === 'history/restore') {
            const version = at.versions.find(item => item.id === body.id);
            const now = at.files.get(version.path);
            if ((now === undefined ? '' : 'sha:' + now) !== body.expected_sha) return refuse(409, 'file_changed');
            at.files.set(version.path, version.text);
            keep(at, version.path, version.text, 'restore', version.created_at);
            return json({ status: 'ok', path: version.path, sha: version.sha, size: version.size });
        }
        if (route === 'files/list') {
            const paths = [...at.files.keys()].map(name => name.slice(W.length + 1)).sort();
            const end = { status: 'ok', path: W, count: paths.length, complete: true, repositories: [''], unreadable: { count: 0, paths: [] }, invalid_names: 0 };
            return new Response([{ paths }, end].map(line => JSON.stringify(line) + '\n').join(''), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
        }
        if (route === 'git/discard') {
            const kept = body.paths.map(name => W + '/' + name).filter(name => at.files.has(name)).map(name => ({ ...keep(at, name, at.files.get(name)), sha: 'sha:' + lab.committed }));
            body.paths.forEach(name => at.files.set(W + '/' + name, lab.committed));
            lab.changes = lab.changes.filter(item => !body.paths.includes(item.path));
            return json({ status: 'ok', kept, not_kept: { count: 0, paths: [] } });
        }
        // The other branch has another text in lab.differs and one file more.
        if (route === 'git/branch') {
            if (method === 'GET') return json({ status: 'ok', current: lab.branch, branches: ['main', 'feature'] });
            lab.branch = body.name;
            const extra = W + '/docs/feature.md';
            if (lab.branch === 'feature') at.files.set(extra, '# Feature\n');
            else at.files.delete(extra);
            lab.differs.forEach(name => at.files.set(W + '/' + name, 'on ' + lab.branch + '\n'));
            if (lab.tracked) lab.tracked[lab.branch === 'feature' ? 'add' : 'delete']('docs/feature.md');
            return json({ status: 'ok', current: lab.branch, branches: ['main', 'feature'] });
        }
        if (route === 'git/stash') {
            if (method === 'GET') return json({ status: 'ok', stashes: lab.stashes.map(({ texts, changes, ...entry }) => entry) });
            const entry = lab.stashes.find(item => item.hash === body.hash);
            if (body.action === 'save') {
                const open = gitChanges(at);
                const texts = open.map(({ path: name }) => [W + '/' + name, at.files.get(W + '/' + name)]);
                lab.stashes.unshift({ hash: 'ab'.repeat(20), message: 'WIP on main: 1111111 Add the store', date: '2026-12-20T10:00:00Z', ref: 'stash@{0}', texts, changes: lab.changes });
                open.forEach(item => { if (item.worktree === '?') at.files.delete(W + '/' + item.path); else at.files.set(W + '/' + item.path, lab.committed); });
                lab.changes = [];
            } else if (body.action === 'apply') {
                entry.texts.forEach(([name, text]) => { if (text === undefined) at.files.delete(name); else at.files.set(name, text); });
                lab.changes = entry.changes;
            } else lab.stashes = lab.stashes.filter(item => item !== entry);
            return json({ status: 'ok' });
        }
        if (route === 'git/file') {
            const known = !lab.tracked || lab.tracked.has(path);
            const blob = known ? '2'.repeat(40) : '';
            return json({ status: 'ok', path, ref: target.searchParams.get('ref'), commit: hash, blob, index_blob: blob, mode: known ? '100644' : '', size: known ? lab.committed.length : 0, content: known ? lab.committed : '',
                binary: false, truncated: false, missing: !known, unchanged: false, submodule: false, conflicted: false });
        }
        if (route === 'git/repositories') return json({ status: 'ok', repositories: workspace === 'local' ? [{ path: '', branch: 'main', head: hash }] : [], truncated: false });
        if (route === 'git/status') return json({ status: 'ok', is_repo: workspace === 'local', branch: lab.branch, changes: workspace === 'local' ? gitChanges(at) : [], tracking: { remotes: [], upstream: '', ahead: 0, behind: 0 },
            log: [{ hash, short: '1111111', author: 'Ada', date: '2026-12-01T10:00:00Z', message: 'Add the store' }] });
        if (route === 'git/graph') return json({ status: 'ok', more: false, commits: [{ hash, short: '1111111', author: 'Ada', date: '2026-12-01T10:00:00Z', subject: 'Add the store', parents: [], refs: [] }] });
        return before(url, options);
    }
})();

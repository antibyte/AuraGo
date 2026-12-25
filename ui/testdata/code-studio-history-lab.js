// A repository of 1,307 commits for TestCodeStudioGitHistoryBrowser. It answers like internal/server/code_studio_git_*.go: pages
// with a revision that changes with every ref, refusals with their codes, and a commit that is only changed when it is still
// the last one and on no server.
(() => {
    const json = (value, status) => new Response(JSON.stringify(value), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
    const refuse = (status, code) => json({ error: 'refused: ' + code, code }, status);
    const before = window.fetch;
    let made = 0;
    const newHash = () => (Math.imul(++made, 0x9E3779B1) >>> 0).toString(16).padStart(8, '0') + made.toString(16).padStart(32, '0');
    const evil = '<img src=x onerror="window.injected=1">';
    const authors = ['Ada Lovelace', 'محمد علي', evil];

    // Newest first. "name:parents", each parent further down.
    const names = 'map3:map2 main3:main2 map2:map1 main2:old0,fix1 fix1:old0 map1:old0'.split(' ');
    for (let index = 0; index < 1300; index++) names.push(`old${index}:${index < 1299 ? 'old' + (index + 1) : ''}`);
    const hashes = new Map(names.map(text => [text.split(':')[0], newHash()]));
    const start = Date.parse('2026-12-20T12:00:00Z');
    const commits = names.map((text, index) => {
        const [name, parents] = text.split(':');
        return {
            hash: hashes.get(name), parents: parents ? parents.split(',').map(parent => hashes.get(parent)) : [],
            author: authors[index % 3], email: 'mail@example.com', date: new Date(start - index * 3600000).toISOString(),
            subject: name === 'main2' ? `Merge ${evil}` : `Work on ${name}`, body: name === 'map3' ? 'Why it was needed.' : ''
        };
    });
    const at = name => hashes.get(name);
    const refs = [
        { type: 'branch', name: 'feature/map', hash: at('map3') }, { type: 'branch', name: 'main', hash: at('main3') },
        { type: 'remote', name: 'origin/main', hash: at('main2') }, { type: 'branch', name: 'fix<b>bold</b>', hash: at('fix1') },
        { type: 'tag', name: 'v1.0', hash: at('old0') }
    ];
    const lab = window.lab = {
        commits, refs, at, branch: 'feature/map', failFrom: 0, sent: [], remotes: [{ name: 'origin', url: 'https://example.com/orbit.git', push_url: '', redacted: false }],
        changes: [{ path: 'internal/store.go', index: 'M', worktree: ' ' }, { path: 'docs/guide.md', index: ' ', worktree: 'M' }],
        head: () => refs.find(ref => ref.name === lab.branch).hash,
        get: selector => csRoot().querySelector(selector), all: selector => [...csRoot().querySelectorAll(selector)],
        // Also counts what is only there for a moment, so nothing has to be caught in time.
        wait: (label, check, ms) => csWait(check, ms || 12000).catch(() => { throw Error('waited in vain for ' + label); }),
        run: (id, ...args) => CodeStudioApp.command(id, args, csState().windowId),
        history: () => csState().gitReview.history,
        still: () => lab.wait('the history', () => !lab.history().loading && !csState().gitReview.busy),
        rows: () => lab.all('[data-git-commit-hash]').sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top),
        row: name => lab.get(`[data-git-commit-hash="${at(name)}"]`),
        posts: route => lab.sent.filter(item => item.method === 'POST' && item.route === route).map(item => item.body),
        type(element, value) { element.focus(); element.value = value; element.dispatchEvent(new Event('input', { bubbles: true })); },
        dialog: selector => lab.wait('the dialog ' + selector, () => document.querySelector('.cs-modal ' + selector)),
        // Somebody else commits: in the terminal, or Aura.
        commitElsewhere(subject) {
            const hash = newHash();
            commits.unshift({ hash, parents: [lab.head()], author: 'Ada Lovelace', email: 'mail@example.com', date: '2026-12-21T12:00:00Z', subject, body: '' });
            refs.find(ref => ref.name === lab.branch).hash = hash;
            return hash;
        }
    };

    const reachable = from => {
        const parents = new Map(commits.map(commit => [commit.hash, commit.parents]));
        const seen = new Set([from]);
        seen.forEach(hash => (parents.get(hash) || []).forEach(parent => seen.add(parent)));
        return seen;
    };
    const published = () => refs.some(ref => ref.type === 'remote' && reachable(ref.hash).has(lab.head()));
    const revision = () => JSON.stringify([lab.branch, refs]);
    const refsOf = hash => refs.filter(ref => ref.hash === hash).map(({ type, name }) => ({ type, name, current: type === 'branch' && name === lab.branch })).sort((a, b) => b.current - a.current);
    const own = lines => lines.map(line => line + '\n').join('');
    const diff = own(['diff --git a/internal/store.go b/internal/store.go', '--- a/internal/store.go', '+++ b/internal/store.go', '@@ -1,2 +1,3 @@', ' package store', '-old', '+new', '+more',
        'diff --git a/docs/old.md b/docs/guide.md', 'similarity index 90%', 'rename from docs/old.md', 'rename to docs/guide.md', '--- a/docs/old.md', '+++ b/docs/guide.md', '@@ -1 +1 @@', '-# Old', '+# Guide']);

    function graph(query) {
        const number = name => Number(query.get(name) || 0);
        const [limit, skip, text, author, path] = [number('limit') || 200, number('skip'), (query.get('q') || '').toLowerCase(), (query.get('author') || '').toLowerCase(), query.get('path')];
        if (skip > 20000) return refuse(400, 'git_graph_end');
        if (lab.failFrom && skip >= lab.failFrom) return refuse(504, 'git_timeout');
        const members = query.get('scope') === 'head' || path ? reachable(lab.head()) : null;
        const list = commits.filter((commit, index) => (!members || members.has(commit.hash)) && (!path || index % 100 === 0)
            && (`${commit.subject}\n${commit.body}`.toLowerCase().includes(text) || commit.hash.startsWith(text)) && commit.author.toLowerCase().includes(author));
        const page = list.slice(skip, skip + Math.min(limit, 500)).map(({ body: _body, ...commit }) => ({ ...commit, refs: refsOf(commit.hash), ...(path && { path }) }));
        return json({
            status: 'ok', commits: page, head: lab.head(), branch: lab.branch, default_hash: members ? lab.head() : refs.find(ref => ref.name === 'main').hash,
            revision: revision(), more: list.length > skip + page.length, next_skip: skip + page.length, refs_truncated: false
        });
    }

    function status() {
        const last = commits.find(commit => commit.hash === lab.head());
        return json({
            status: 'ok', is_repo: true, status_failed: false, branch: lab.branch, changes: lab.changes,
            log: [{ hash: last.hash, short: last.hash.slice(0, 7), author: last.author, date: last.date, message: last.subject }],
            tracking: { remotes: lab.remotes.map(remote => remote.name), upstream: '', ahead: 0, behind: 0, gone: false }
        });
    }

    // Amend and undo: only the last commit, and only while no server has it.
    function rewrite(body, change) {
        if (body.head !== lab.head()) return refuse(409, 'git_head_changed');
        if (published()) return refuse(409, 'git_commit_published');
        const index = commits.findIndex(commit => commit.hash === body.head);
        const old = commits[index];
        const next = change(old);
        if (next) commits[index] = next;
        else commits.splice(index, 1);
        const hash = next ? next.hash : old.parents[0];
        refs.find(ref => ref.name === lab.branch).hash = hash;
        return next ? json({ status: 'ok', head: hash, hash: hash.slice(0, 7), amended: true })
            : json({ status: 'ok', head: hash, message: old.body ? `${old.subject}\n\n${old.body}` : old.subject });
    }

    function tag(body) {
        const known = refs.findIndex(ref => ref.type === 'tag' && ref.name === body.name);
        if (body.action === 'create') {
            if (known >= 0) return refuse(409, 'git_tag_exists');
            refs.push({ type: 'tag', name: body.name, hash: body.hash });
        } else if (known < 0) return refuse(404, 'git_tag_not_found');
        else if (body.action === 'delete') refs.splice(known, 1);
        return json({ status: 'ok', name: body.name, hash: body.hash || '' });
    }

    window.fetch = async (url, options = {}) => {
        const target = new URL(String(url), location.origin);
        const route = target.pathname.replace('/api/code-studio/', '');
        if (route === target.pathname) return before(url, options);
        const method = options.method || 'GET';
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : {};
        lab.sent.push({ method, route, body, query: target.searchParams });
        if (route === 'exec' && (body.args || body.command || []).includes('--is-shallow-repository')) return json({ status: 'ok', exit_code: 0, output: 'false\n' });
        if (route === 'git/repositories') return json({ status: 'ok', repositories: [{ path: '', branch: lab.branch, head: lab.head() }], truncated: false });
        if (route === 'git/status') return status();
        if (route === 'git/stash') return json({ status: 'ok', stashes: [] });
        if (route === 'git/graph') return graph(target.searchParams);
        if (route === 'git/show') {
            const commit = commits.find(item => item.hash === target.searchParams.get('hash'));
            return commit ? json({ status: 'ok', ...commit, short: commit.hash.slice(0, 7), diff, truncated: false, files: [{ path: 'internal/store.go', status: 'M' }, { path: 'docs/guide.md', status: 'R', old_path: 'docs/old.md' }] }) : refuse(404, 'git_ref_not_found');
        }
        if (route === 'git/file') {
            const [path, ref] = [target.searchParams.get('path'), target.searchParams.get('ref')];
            const old = ref.endsWith('^');
            const content = { 'internal/store.go': own(['package store', ...(old ? ['old'] : ['new', 'more'])]), 'docs/old.md': old ? '# Old\n' : undefined, 'docs/guide.md': old ? undefined : '# Guide\n' }[path];
            const known = { status: 'ok', path, ref, commit: ref.replace('^', ''), index_blob: '', mode: '100644', binary: false, truncated: false, unchanged: false, submodule: false, conflicted: false };
            return json({ ...known, blob: content ? (path + content).length.toString(16).padStart(40, '0') : '', size: (content || '').length, content: content || '', missing: content === undefined });
        }
        if (route === 'git/commit' && body.amend) {
            const [subject, ...rest] = body.message.split('\n\n');
            const answer = rewrite(body, old => ({ ...old, hash: newHash(), subject, body: rest.join('\n\n') }));
            if (answer.ok) lab.changes = lab.changes.filter(item => item.index === ' ' && !body.add_all);
            return answer;
        }
        if (route === 'git/undo-commit') return rewrite(body, () => null);
        if (route === 'git/tag') return method === 'POST' ? tag(body) : json({ status: 'ok', truncated: false, tags: refs.filter(ref => ref.type === 'tag').map(ref => ({ name: ref.name, hash: ref.hash, annotated: false, date: '2026-12-01T10:00:00Z', subject: 'A release' })) });
        if (route === 'git/remote') return json({ status: 'ok', remotes: lab.remotes });
        return before(url, options);
    };
})();

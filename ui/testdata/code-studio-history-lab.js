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
        // A clone without its older commits, and what a merge, a rebase or a cherry-pick comes to: one entry for each request.
        shallow: false, outcomes: [], operation: null,
        // What the status says about the programs of the repository, and refusals of any route: { route, code, more }, once each.
        programs: null, refusals: [],
        // Answers that get lost: { route, done }, once each. done: the thing happened all the same.
        lost: [],
        // How many times the view has shown a status, counted from the first look() on. A request in sent says how many came before it.
        told: null,
        // Further repositories of the workspace, those that have no files, and those with their files in another folder: paths.
        others: [], bare: [], elsewhere: [],
        // Git shows nothing before the programs are allowed.
        blocked: () => !!lab.programs && !!lab.programs.programs_blocked && lab.programs.programs_state !== 'allowed',
        // What another commit than usual changes: hash -> { diff, files, truncated }.
        patches: new Map(),
        head: () => refs.find(ref => ref.name === lab.branch).hash,
        get: selector => csRoot().querySelector(selector), all: selector => [...csRoot().querySelectorAll(selector)],
        // Also counts what is only there for a moment, so nothing has to be caught in time.
        wait: (label, check, ms) => csWait(check, ms || 12000).catch(() => { throw Error('waited in vain for ' + label); }),
        run: (id, ...args) => CodeStudioApp.command(id, args, csState().windowId),
        // Reads again until the view shows an answer that was asked for from now on: the one on its way can be from before.
        async look() {
            if (lab.told === null) {
                lab.told = 0;
                csInner('on')('git-status', () => { lab.told += 1; });
            }
            const had = lab.sent.length;
            lab.run('git-refresh');
            const asked = await lab.wait('the look', () => lab.sent.slice(had).findLast(item => item.route === 'git/status'));
            await lab.wait('what it shows', () => lab.told > asked.told);
            await lab.free();
            await csFrame();
        },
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
        const branch = query.get('branch'), named = refs.find(ref => (ref.type === 'branch' || ref.type === 'remote') && ref.name === branch);
        if (branch && query.get('scope')) return refuse(400, 'invalid_scope');
        if (branch && !named) return refuse(404, 'git_branch_not_found');
        const members = named ? reachable(named.hash) : query.get('scope') === 'head' || path ? reachable(lab.head()) : null;
        const list = commits.filter((commit, index) => (!members || members.has(commit.hash)) && (!path || index % 100 === 0)
            && (`${commit.subject}\n${commit.body}`.toLowerCase().includes(text) || commit.hash.startsWith(text)) && commit.author.toLowerCase().includes(author));
        const page = list.slice(skip, skip + Math.min(limit, 500)).map(({ body: _body, ...commit }) => ({ ...commit, refs: refsOf(commit.hash), ...(path && { path }) }));
        return json({
            status: 'ok', commits: page, head: lab.head(), branch: lab.branch, default_hash: members ? lab.head() : refs.find(ref => ref.name === 'main').hash,
            revision: revision(), more: list.length > skip + page.length, next_skip: skip + page.length, refs_truncated: false, shallow: lab.shallow
        });
    }

    function status() {
        const last = commits.find(commit => commit.hash === lab.head());
        const below = commits.find(commit => commit.hash === last.parents[0]);
        const blocked = lab.blocked();
        return json({
            status: 'ok', is_repo: true, status_failed: blocked, branch: blocked ? '' : lab.branch, changes: blocked ? [] : lab.changes, ...lab.programs, programs_blocked: blocked,
            log: blocked ? [] : [last, below].filter(Boolean).map(item => ({ hash: item.hash, short: item.hash.slice(0, 7), author: item.author, date: item.date, message: item.subject })),
            tracking: { remotes: lab.remotes.map(remote => remote.name), upstream: '', ahead: 0, behind: 0, gone: false }
        });
    }

    // A request may say which branch it is for.
    const elsewhere = body => !!body.branch && body.branch !== lab.branch;

    // Amend and undo: only the last commit, and only while no server has it.
    function rewrite(body, change) {
        if (elsewhere(body)) return refuse(409, 'git_branch_changed');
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

    const listed = paths => ({ count: paths.length, paths });
    // One step of a merge, rebase, cherry-pick or revert. It is done unless the test says otherwise.
    function operate(body) {
        const { kind, action } = body, previous = lab.head();
        if (action === 'start' ? lab.operation : !lab.operation) return refuse(409, action === 'start' ? 'git_operation_running' : 'git_operation_missing');
        if (action === 'start' && elsewhere(body)) return refuse(409, 'git_branch_changed');
        if (body.head !== previous) return refuse(409, 'git_head_changed');
        const source = commits.find(commit => commit.hash === (body.hash || (refs.find(ref => ref.name === body.ref) || {}).hash));
        if (action === 'start' && !source) return refuse(404, 'git_ref_not_found');
        if (source && source.parents.length > 1 && !body.parent && (kind === 'cherry-pick' || kind === 'revert')) return refuse(409, 'git_parent_required');
        const outcome = action === 'start' || action === 'continue' ? lab.outcomes.shift() || {} : {};
        if (outcome.refuse) return json({ error: 'refused: ' + outcome.refuse, code: outcome.refuse, ...outcome.more }, outcome.status || 409);
        const answer = more => json({ status: 'ok', kind, action, result: 'done', previous, operation: '', head: lab.head(), branch: lab.branch, step: 0, steps: 0, conflicts: listed([]), kept: [], not_kept: { count: 0, paths: [] }, ...more });
        if (outcome.conflicts) {
            lab.operation = { kind, source, clean: lab.changes };
            lab.changes = outcome.conflicts.map(path => ({ path, index: 'U', worktree: 'U' }));
            return answer({ result: 'conflicts', operation: kind, conflicts: listed(outcome.conflicts) });
        }
        if (outcome.nothing) return answer({ result: 'nothing' });
        const from = source || lab.operation.source;
        if (lab.operation) lab.changes = lab.operation.clean;
        lab.operation = null;
        if (action === 'abort') return answer({ kept: outcome.kept || [] });
        if (action !== 'skip') lab.commitElsewhere({ merge: `Merge ${body.ref}`, revert: `Revert "${from.subject}"` }[kind] || from.subject);
        return answer();
    }
    // What is running, and how far the named branch is from here.
    function operationNow(query) {
        const running = lab.operation, ref = refs.find(item => item.name === query.get('ref'));
        const own = reachable(lab.head()), other = ref ? reachable(ref.hash) : new Set();
        return json({
            status: 'ok', operation: running ? running.kind : '', head: lab.head(), branch: lab.branch, step: 0, steps: 0, commit: running ? running.source.hash : '', message: running ? running.source.subject : '',
            conflicts: listed(lab.changes.filter(item => item.index === 'U').map(item => item.path)),
            ...(ref && { target: { hash: ref.hash, ahead: [...own].filter(hash => !other.has(hash)).length, behind: [...other].filter(hash => !own.has(hash)).length, remote_contains: published() } })
        });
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
        const route = new URL(String(url), location.origin).pathname.replace('/api/code-studio/', '');
        const at = (options.method || 'GET') === 'POST' ? lab.lost.findIndex(item => item.route === route) : -1;
        if (at < 0) return answer(url, options);
        const [{ done }] = lab.lost.splice(at, 1);
        if (done) await answer(url, options);
        else lab.sent.push({ method: 'POST', route, body: JSON.parse(options.body), query: new URLSearchParams(), told: lab.told });
        return refuse(502, 'bad_gateway');
    };

    async function answer(url, options) {
        const target = new URL(String(url), location.origin);
        const route = target.pathname.replace('/api/code-studio/', '');
        if (route === target.pathname) return before(url, options);
        const method = options.method || 'GET';
        const body = typeof options.body === 'string' ? JSON.parse(options.body) : {};
        lab.sent.push({ method, route, body, query: target.searchParams, told: lab.told, workspace: (options.headers || {})['X-Code-Studio-Workspace'] || 'local' });
        const gate = lab.hold;
        if (gate && gate.method === method && gate.route === route) {
            lab.hold = null;
            // early: what Git had seen before something else happened.
            const early = gate.early && status();
            gate.reached = true;
            await gate.open;
            if (early) return early;
        }
        const refusal = method === 'POST' ? lab.refusals.findIndex(item => item.route === route) : -1;
        if (refusal >= 0) {
            const [{ code, more }] = lab.refusals.splice(refusal, 1);
            return json({ error: 'refused: ' + code, code, ...more }, 409);
        }
        if (route === 'git/repositories') return json({ status: 'ok', repositories: [{ path: '', branch: lab.branch, head: lab.head() }, ...lab.others.map(path => ({ path, branch: lab.branch, head: lab.head() }))], truncated: false });
        const repo = target.searchParams.get('repo') || '';
        if (route.startsWith('git/') && lab.bare.includes(repo)) return refuse(409, 'git_bare_repository');
        if (route.startsWith('git/') && lab.elsewhere.includes(repo)) return refuse(409, 'git_files_elsewhere');
        if (route === 'git/programs') {
            if (!lab.programs || body.programs_id !== lab.programs.programs_id) return refuse(409, 'git_programs_changed');
            lab.programs = { ...lab.programs, programs_state: body.allow ? 'allowed' : 'refused' };
            return json({ status: 'ok', ...lab.programs });
        }
        if (route === 'git/status') return status();
        if (route.startsWith('git/') && lab.blocked()) return refuse(409, 'git_programs_blocked');
        if (route === 'git/stage') {
            lab.changes = lab.changes.map(item => (body.paths.includes(item.path) ? { ...item, index: 'M', worktree: ' ' } : item));
            return json({ status: 'ok' });
        }
        if (route === 'git/discard') {
            lab.changes = lab.changes.filter(item => !body.paths.includes(item.path));
            return json({ status: 'ok', kept: [], not_kept: { count: 0, paths: [] } });
        }
        if (route === 'git/branch' && method === 'GET') {
            const named = type => refs.filter(ref => ref.type === type).map(ref => (type === 'remote' ? 'remotes/' : '') + ref.name).sort();
            return json({ status: 'ok', current: lab.branch, branches: [...named('branch'), ...named('remote')] });
        }
        if (route === 'git/operation') return method === 'POST' ? operate(body) : operationNow(target.searchParams);
        if (route === 'git/fetch') {
            if (body.unshallow) lab.shallow = false;
            return json({ status: 'ok', remote: 'origin', shallow: lab.shallow });
        }
        if (route === 'git/stash') return json({ status: 'ok', stashes: [] });
        if (route === 'git/graph') return graph(target.searchParams);
        if (route === 'git/show') {
            const commit = commits.find(item => item.hash === target.searchParams.get('hash'));
            return commit ? json({ status: 'ok', ...commit, short: commit.hash.slice(0, 7), diff, truncated: false, files: [{ path: 'internal/store.go', status: 'M' }, { path: 'docs/guide.md', status: 'R', old_path: 'docs/old.md' }], ...lab.patches.get(commit.hash) }) : refuse(404, 'git_ref_not_found');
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
        if (route === 'git/commit') {
            if (elsewhere(body)) return refuse(409, 'git_branch_changed');
            lab.operation = null;
            lab.changes = lab.changes.filter(item => (body.paths && body.paths.length ? !body.paths.includes(item.path) : item.index === ' ' && !body.add_all));
            const hash = lab.commitElsewhere(body.message);
            return json({ status: 'ok', hash: hash.slice(0, 7) });
        }
        if (route === 'git/undo-commit') return rewrite(body, () => null);
        if (route === 'git/tag') return method === 'POST' ? tag(body) : json({ status: 'ok', truncated: false, tags: refs.filter(ref => ref.type === 'tag').map(ref => ({ name: ref.name, hash: ref.hash, annotated: false, date: '2026-12-01T10:00:00Z', subject: 'A release' })) });
        if (route === 'git/remote') return json({ status: 'ok', remotes: lab.remotes });
        return before(url, options);
    }
})();

/* Source control of Code Studio: what the answers of the Git routes mean, without DOM access and without texts. Groups of
   changes, numbers of a patch, the repository of a file, what Commit and Sync will do. Runs in the code-studio bundle
   (window.CodeStudioGitModel) and under node (git-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioGitModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const WORKSPACE = '/workspace';
    const CONFLICTS = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'];
    const PATHS_PER_REQUEST = 1000; // the limit of stage, unstage and discard

    /* ---- Changes ---- */

    // One entry of the status with the porcelain characters for the index (X) and the work tree (Y). An entry without
    // them is derived from status and staged.
    function normalizeChange(raw) {
        const change = raw || {};
        const status = String(change.status || '');
        const letter = value => (typeof value === 'string' && value.length === 1 ? value : '');
        let index = letter(change.index);
        let worktree = letter(change.worktree);
        if (!index || !worktree) {
            const staged = change.staged === true || change.staged === 'true';
            if (status === '??') index = worktree = '?';
            else {
                index = staged ? status.charAt(0) || 'M' : ' ';
                worktree = staged ? ' ' : status.charAt(0) || 'M';
            }
        }
        return { path: String(change.path || ''), original: change.original_path || '', index, worktree, conflict: CONFLICTS.includes(index + worktree) };
    }

    // A file that is staged and changed again afterwards is in both groups.
    function changeGroups(list) {
        const groups = { conflicts: [], staged: [], changes: [] };
        (Array.isArray(list) ? list : []).forEach(raw => {
            const change = normalizeChange(raw);
            if (!change.path) return;
            if (change.conflict) {
                groups.conflicts.push(change);
                return;
            }
            if (change.index !== ' ' && change.index !== '?') groups.staged.push(change);
            if (change.worktree !== ' ') groups.changes.push(change);
        });
        return groups;
    }

    // The status as it will be once Git has staged or unstaged these paths. moves: [{ stage, paths }]. In the order of Git:
    // by path, new files at the end.
    function moveChanges(list, moves) {
        if (!moves || !moves.length) return list;
        let changes = list;
        moves.forEach(({ stage, paths }) => {
            const named = new Set(paths);
            changes = changes.flatMap(raw => (named.has(raw.path) ? movedChange(raw, stage) : [raw]));
        });
        const rank = raw => (raw.index === '?' ? 1 : 0);
        return changes.slice().sort((a, b) => rank(a) - rank(b) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    }

    function movedChange(raw, stage) {
        const { index, worktree, original, conflict } = normalizeChange(raw);
        const entry = (x, y, path = raw.path) => ({ path, index: x, worktree: y, status: (x + y).trim(), staged: x !== ' ' && x !== '?' });
        if (conflict) return [raw];
        if (stage) {
            if (worktree === ' ') return [raw];
            if (index === '?') return [entry('A', ' ')];
            if (worktree === 'D') return index === 'A' ? [] : [entry('D', ' ')];
            return [{ ...raw, ...entry(index === ' ' ? worktree : index, ' ') }];
        }
        if (index === ' ' || index === '?') return [raw];
        if (index === 'A') return worktree === 'D' ? [] : [entry('?', '?')];
        if (index === 'R' && original) return [entry(' ', 'D', original), entry('?', '?')];
        return [entry(' ', worktree === ' ' ? index : worktree)];
    }

    function isUntracked(change) { return change.index === '?' && change.worktree === '?'; }

    // The letter of a file in the group "staged" or in the group "changes".
    function statusCode(change, staged) {
        if (change.conflict) return '!';
        if (isUntracked(change)) return 'U';
        return staged ? change.index : change.worktree;
    }

    function statusKind(code) {
        return { '!': 'conflict', U: 'untracked', '??': 'untracked', M: 'modified', A: 'added', D: 'deleted' }[code] || 'renamed';
    }

    // What the two sides did to a file in conflict: 'both', 'ours-deleted', 'theirs-deleted', 'both-deleted'.
    function conflictKind(change) {
        const code = change.index + change.worktree;
        if (code === 'DD') return 'both-deleted';
        if (code === 'DU' || code === 'UA') return 'ours-deleted';
        if (code === 'UD' || code === 'AU') return 'theirs-deleted';
        return 'both';
    }

    // Folder and name of a path. A nested repository is listed with a slash at the end.
    function splitPath(path) {
        const clean = String(path).replace(/\/+$/, '');
        const slash = clean.lastIndexOf('/');
        return { name: clean.slice(slash + 1) + (clean.length < path.length ? '/' : ''), folder: slash > 0 ? clean.slice(0, slash) : '' };
    }

    function inChunks(list, size = PATHS_PER_REQUEST) {
        const chunks = [];
        for (let at = 0; at < list.length; at += size) chunks.push(list.slice(at, at + size));
        return chunks;
    }

    /* ---- Numbers of a patch ---- */

    // Git quotes a path with special characters like a C string, with one octal escape for each byte.
    function unquotePath(text) {
        if (!text.startsWith('"') || !text.endsWith('"')) return text;
        const bytes = [];
        const plain = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11 };
        const inner = text.slice(1, -1);
        for (let i = 0; i < inner.length; i += 1) {
            if (inner[i] !== '\\') {
                bytes.push(...new TextEncoder().encode(String.fromCodePoint(inner.codePointAt(i))));
                if (inner.codePointAt(i) > 0xffff) i += 1;
                continue;
            }
            const octal = /^[0-7]{3}/.exec(inner.slice(i + 1));
            if (octal) {
                bytes.push(parseInt(octal[0], 8));
                i += 3;
            } else {
                i += 1;
                bytes.push(plain[inner[i]] || inner.charCodeAt(i));
            }
        }
        return new TextDecoder().decode(new Uint8Array(bytes));
    }

    // Lines added and removed for each file of a patch: Map(path => { added, removed, binary }). The last file of a patch
    // that was cut off is left out, because its numbers would be wrong.
    function patchNumbers(patch, truncated) {
        const files = new Map();
        let entry = null;
        let path = '';
        let hunk = false;
        const close = () => { if (entry && path) files.set(path, entry); };
        const side = (line, prefix) => {
            // Git ends a name with spaces in it with a tab.
            const name = unquotePath(line.slice(4).replace(/\t$/, ''));
            return name === '/dev/null' ? '' : name.startsWith(prefix) ? name.slice(2) : name;
        };
        String(patch || '').split('\n').forEach(line => {
            if (line.startsWith('diff --')) {
                close();
                entry = { added: 0, removed: 0, binary: false };
                hunk = false;
                // Enough for a file without a hunk: "diff --git a/name b/name", both halves are the same.
                const names = line.slice(11);
                const half = names.slice(0, (names.length - 1) / 2);
                path = unquotePath(half);
                path = path.startsWith('a/') ? path.slice(2) : '';
            } else if (!entry) {
                return;
            } else if (line.startsWith('@@ ')) {
                hunk = true;
            } else if (hunk) {
                if (line[0] === '+') entry.added += 1;
                else if (line[0] === '-') entry.removed += 1;
            } else if (line.startsWith('--- ')) {
                path = side(line, 'a/') || path;
            } else if (line.startsWith('+++ ')) {
                path = side(line, 'b/') || path;
            } else if (line.startsWith('rename to ')) {
                path = unquotePath(line.slice(10));
            } else if (line.startsWith('Binary files ') || line.startsWith('GIT binary patch')) {
                entry.binary = true;
            }
        });
        if (!truncated) close();
        return files;
    }

    /* ---- Several repositories in one workspace ---- */

    // The answer of /git/repositories. A server without the route, or without an answer, means one repository: the root.
    function normalizeRepositories(payload) {
        const list = payload && Array.isArray(payload.repositories) ? payload.repositories : [];
        return list.filter(item => item && typeof item.path === 'string')
            .map(item => ({ path: item.path.replace(/^\/+|\/+$/g, ''), branch: String(item.branch || ''), head: String(item.head || ''), detached: !!item.detached }));
    }

    // The innermost repository a file of the workspace lies in; null when it lies in none.
    function repositoryOf(path, repositories) {
        const value = String(path || '');
        let found = null;
        repositories.forEach(repository => {
            const root = repository.path ? WORKSPACE + '/' + repository.path : WORKSPACE;
            if (value !== root && !value.startsWith(root + '/')) return;
            if (!found || repository.path.length > found.path.length) found = repository;
        });
        return found;
    }

    // Which one the panel shows: the one of the active file, else the one it showed before, else the first.
    function chooseRepository(repositories, current, activePath) {
        if (!repositories.length) return '';
        const own = activePath && repositoryOf(activePath, repositories);
        if (own) return own.path;
        return (repositories.find(item => item.path === current) || repositories[0]).path;
    }

    function workspacePath(repository, path) {
        return [WORKSPACE, repository, path].filter(Boolean).join('/');
    }

    /* ---- An operation that waits: merge, rebase ... ---- */

    // names: what lies in the .git folder.
    function runningOperation(names) {
        const has = name => names.includes(name);
        if (has('rebase-merge') || has('rebase-apply')) return 'rebase';
        if (has('MERGE_HEAD')) return 'merge';
        if (has('CHERRY_PICK_HEAD')) return 'cherry-pick';
        if (has('REVERT_HEAD')) return 'revert';
        return '';
    }

    // The message Git prepared, without its comment lines.
    function preparedMessage(text) {
        return String(text || '').split('\n').filter(line => !line.startsWith('#')).join('\n').trim();
    }

    /* ---- What the buttons will do ---- */

    // what: 'conflicts' | 'finish' | 'staged' | 'all' | 'nothing'
    function commitPlan(groups, operation) {
        if (groups.conflicts.length) return { what: 'conflicts', count: groups.conflicts.length };
        if (operation === 'rebase') return { what: 'continue', count: groups.staged.length };
        // A merge ends with a commit even when nothing is left to commit.
        if (operation) return { what: 'finish', count: groups.staged.length };
        if (groups.staged.length) return { what: 'staged', count: groups.staged.length };
        if (groups.changes.length) return { what: 'all', count: groups.changes.length, untracked: groups.changes.filter(isUntracked).length };
        return { what: 'nothing', count: 0 };
    }

    function remoteOf(tracking, preferred) {
        const remotes = tracking && tracking.remotes || [];
        const upstream = tracking && tracking.upstream || '';
        if (preferred && remotes.includes(preferred)) return preferred;
        return remotes.filter(name => upstream.startsWith(name + '/')).sort((a, b) => b.length - a.length)[0]
            || (remotes.includes('origin') ? 'origin' : remotes[0] || '');
    }

    // What Sync has to do. kind: 'none' (no remote) | 'fetch' | 'publish' | 'sync'. blocked says why it cannot run now:
    // 'offline'. pull and push tell what is known to wait; ahead and behind are the numbers.
    function syncPlan({ tracking, branch, head, offline, preferred }) {
        const remote = remoteOf(tracking, preferred);
        const upstream = tracking && tracking.upstream || '';
        const plan = { kind: 'none', remote, upstream, branch: branch || '', head: head || '', ahead: 0, behind: 0, target: '', blocked: '', pull: false, push: false };
        if (!remote) return plan;
        if (offline) plan.blocked = 'offline';
        if (!branch || !head) return { ...plan, kind: 'fetch' };
        if (!upstream) return { ...plan, kind: 'publish', push: true, target: remote + '/' + branch };
        plan.target = upstream;
        // A branch can follow another branch of the same repository; there is nothing to push then.
        if (!upstream.startsWith(remote + '/')) return { ...plan, kind: 'fetch' };
        plan.ahead = Number(tracking.ahead) || 0;
        plan.behind = Number(tracking.behind) || 0;
        // The branch is gone on the other side: pushing creates it again.
        if (tracking.gone) return { ...plan, kind: 'publish', push: true, gone: true };
        return { ...plan, kind: 'sync', pull: plan.behind > 0, push: plan.ahead > 0 };
    }

    // The routes for sync answer with a code as the message and without the field "code".
    function errorCode(err) {
        const code = err && err.code ? String(err.code) : '';
        if (code) return code;
        const message = String(err && err.message || '');
        return /^[a-z]+(?:_[a-z0-9]+)+$/.test(message) ? message : '';
    }

    // Git names a stash "On main: words" or, without words, "WIP on main: 1a2b3c4 subject of the last commit".
    function stashName(message) {
        const text = String(message || '');
        const [, wip, rest] = /^(WIP on|On) [^:]+: (.+)$/.exec(text) || [];
        return !rest ? text : wip === 'On' ? rest : 'WIP: ' + rest.replace(/^[0-9a-f]{7,40} /, '');
    }

    // "diff --git a/x b/x" as the path, a renamed file as "old → new".
    function patchFile(line) {
        const text = line.replace(/^diff --git /, '');
        const half = (text.length - 1) / 2;
        if (text.slice(2, half) === text.slice(half + 3)) return text.slice(2, half);
        const names = /^("?)a\/(.+?)\1 ("?)b\/(.+?)\3$/.exec(text);
        if (!names) return text;
        const [from, to] = [names[2], names[4]];
        return from === to ? to : `${from} → ${to}`;
    }

    return {
        PATHS_PER_REQUEST, normalizeChange, changeGroups, moveChanges, isUntracked, statusCode, statusKind, conflictKind, splitPath, inChunks, unquotePath,
        patchNumbers, normalizeRepositories, repositoryOf, chooseRepository, workspacePath, runningOperation, preparedMessage, commitPlan,
        remoteOf, syncPlan, errorCode, stashName, patchFile
    };
});

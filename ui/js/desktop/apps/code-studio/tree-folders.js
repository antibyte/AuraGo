    // The folders of the file tree: reading and refreshing them, unfolding them and bringing a file into sight. How the rows
    // look and what the keys do is in file-tree.js. For the other parts:
    //   refreshFiles(folder)      reads the tree again. Another folder than before becomes the only one it shows
    //   revealInTree(path)        unfolds the way to a file and brings its row into sight
    //   revealFileInTree(path)    the same for somebody who asked for it: ends the filter, leaves a folder shown alone

    const TREE_MODEL = window.CodeStudioTreeModel;
    const TREE_READS = 6;            // folders that are read at the same time
    const TREE_STALE_MS = 4000;      // an older listing is read again when its folder is unfolded
    const TREE_CHAIN_LOOKS = 24;     // folders that are read ahead to find out whether they hold one folder only

    // What the tree knows about the workspace of the window. After a change of the workspace it starts anew.
    function fileTree(instance = state) {
        const { workspaceId } = instance;
        if (!instance.fileTree || instance.fileTree.workspaceId !== workspaceId) {
            if (instance.fileTree && instance.fileTree.edit) instance.fileTree.edit.resolve(null);
            instance.fileTree = {
                workspaceId, loading: new Map(), failed: new Map(), readAt: new Map(), withGit: new Set(), looked: new Set(), chains: null, looking: new Set(), followed: new Set(),
                query: '', toggled: new Set(), hits: null, finder: null, findTimer: 0, edit: null, drop: null, revealed: ''
            };
        }
        return instance.fileTree;
    }

    // Reads a folder into treeCache. Resolves with its entries, or with null when it could not be read; the reason is in
    // fileTree().failed then. fresh: an answer that is on its way already does not count, something was changed meanwhile.
    // The newest request wins, also when an older answer arrives after it. quiet: nobody waits for it, so a failure says nothing.
    function readTreeFolder(path, { fresh = false, quiet = false } = {}) {
        const target = state;
        const tree = fileTree(target);
        const ask = requestsOf(target);
        const running = tree.loading.get(path);
        if (running && !fresh && (quiet || !running.quiet)) return running;
        const read = ask(() => apiClient.files(path)).then(result => {
            const entries = TREE_MODEL.sortEntries(result.files);
            if (tree.loading.get(path) !== read) return entries;
            target.treeCache[path] = entries;
            tree.failed.delete(path);
            tree.readAt.set(path, Date.now());
            const git = (result.files || []).some(entry => entry.name === '.git');
            // Once for each change: not every .git is a repository.
            if (git !== tree.withGit.has(path) && gitIsNews(target, path, git)) lookForGitRepositories(target);
            tree.withGit[git ? 'add' : 'delete'](path);
            if (path === target.currentPath) {
                target.files = entries.slice();
                target.filesLoaded = true;
                target.treeError = '';
            }
            return entries;
        }, err => {
            if (err.code === 'workspace_changed' || tree.loading.get(path) !== read || quiet) return null;
            if (!isLiveInstance(target)) return null;
            const text = runWithInstance(target, () => errorText(err));
            tree.failed.set(path, text);
            if (path === target.currentPath) target.treeError = text;
            return null;
        }).finally(() => { if (tree.loading.get(path) === read) tree.loading.delete(path); });
        read.quiet = quiet;
        tree.loading.set(path, read);
        return read;
    }

    function sortTreeEntries(entries) {
        return TREE_MODEL.sortEntries(entries);
    }

    // Runs work(item) for all items, a few at the same time, and stops when here() says that the window is elsewhere.
    async function treeInParallel(items, here, work, most = TREE_READS) {
        const waiting = items.slice();
        await Promise.all(Array.from({ length: Math.min(most, waiting.length) }, async () => {
            while (waiting.length && here()) await work(waiting.shift());
        }));
    }

    async function refreshFiles(path) {
        const target = state;
        if (!target) return;
        const folder = normalizeCodeStudioPath(path || WORKSPACE_ROOT);
        const same = sameWorkspace(target);
        const here = () => same() && target.currentPath === folder;
        if (target.currentPath !== folder) {
            target.currentPath = target.selectedDir = folder;
            target.files = (target.treeCache[folder] || []).slice();
            target.filesLoaded = !!target.treeCache[folder];
            target.treeError = '';
            renderTree();
            renderTreeScope();
        }
        await readTreeFolder(folder, { fresh: true });
        if (!here()) return;
        runWithInstance(target, filesChanged);
        await refreshOpenFolders(target, folder, here);
        if (here()) runWithInstance(target, filesChanged);
    }

    // The unfolded folders below, level by level: what a folder no longer holds needs no question.
    async function refreshOpenFolders(target, folder, here) {
        const levels = new Map();
        target.expandedDirs.forEach(dir => {
            if (!target.treeCache[dir] || !TREE_MODEL.isInside(dir, folder)) return;
            const level = dir.split('/').length;
            levels.set(level, [...(levels.get(level) || []), dir]);
        });
        for (const level of Array.from(levels.keys()).sort((a, b) => a - b)) {
            if (!here()) return;
            const dirs = levels.get(level).filter(dir => {
                const above = target.treeCache[parentPath(dir)];
                if (!above || above.some(entry => entry.path === dir)) return true;
                forgetTreeFolder(target, dir);
                return false;
            });
            await treeInParallel(dirs, here, dir => runAsyncStep(target, () => readTreeFolder(dir, { fresh: true })));
        }
    }

    // The folder is gone, and with it everything the tree knew about it.
    function forgetTreeFolder(target, folder) {
        const gone = path => path === folder || TREE_MODEL.isInside(path, folder);
        Object.keys(target.treeCache).filter(gone).forEach(path => { delete target.treeCache[path]; });
        target.expandedDirs.forEach(path => { if (gone(path)) target.expandedDirs.delete(path); });
        if (gone(target.selectedDir)) target.selectedDir = parentPath(folder);
    }

    // Reads folders again that the tree shows or has read before. For a folder it has never read those above it are read, too, up
    // to one that it knows: that one may have to show it now.
    async function reloadTreeFolders(folders) {
        const target = state;
        const here = sameWorkspace(target);
        const wanted = new Set();
        folders.forEach(folder => {
            for (let at = normalizeCodeStudioPath(folder); ; at = parentPath(at)) {
                const known = !!target.treeCache[at];
                if (known || at === target.currentPath || target.expandedDirs.has(at)) wanted.add(at);
                if (known || at === target.currentPath || at === WORKSPACE_ROOT) break;
            }
        });
        await treeInParallel(Array.from(wanted), here, folder => runAsyncStep(target, () => readTreeFolder(folder, { fresh: true })));
        if (here()) runWithInstance(target, filesChanged);
    }

    // Git names files the tree does not know: something else has made or deleted them, a command in the terminal or Aura.
    // Each folder is read once for the same finding, whatever comes back. What the tree is reading now it may know in a moment.
    on('git-status', (_detail, target) => {
        renderTree();
        const { files } = state.gitReview;
        const here = sameWorkspace(target);
        treeIsRead().then(() => { if (here() && target.gitReview.files === files) runWithInstance(target, followGitFiles); });
    });

    function followGitFiles() {
        const tree = fileTree();
        const stale = new Set();
        const found = new Set();
        state.gitReview.files.forEach((change, path) => {
            const folder = parentPath(path);
            const entries = state.treeCache[folder];
            if (!entries || change.conflict) return;
            const listed = entries.some(entry => entry.path === path);
            const there = change.worktree !== 'D' && !(change.index === 'D' && change.worktree === ' ');
            if (listed === there) return;
            found.add(path + there);
            if (!tree.followed.has(path + there)) stale.add(folder);
        });
        tree.followed = found;
        if (stale.size) reloadTreeFolders(Array.from(stale));
    }

    // A folder that is still there is read itself, too: something was unpacked into it.
    on('files-changed', change => {
        const tree = fileTree();
        const { paths, gone } = change;
        const reading = paths ? reloadTreeFolders([...paths.map(parentPath), ...textsToRead(change).filter(path => !gone.includes(path) && state.treeCache[path])]) : refreshFiles(state.currentPath);
        tree.reading = Promise.allSettled([tree.reading, reading]);
    });

    function treeIsRead() { return fileTree().reading || Promise.resolve(); }

    /* ---- Unfolding ---- */

    async function toggleTreeFolder(path) {
        const tree = fileTree();
        const row = tree.query && TREE_MODEL.rowOfPath(state.treeView.rows, path);
        if (row) {
            if (!tree.toggled.delete(path)) tree.toggled.add(path);
            if (!row.expanded) await openTreeFolder(path);
            else renderTree();
            return;
        }
        if (!state.expandedDirs.has(path)) {
            await openTreeFolder(path);
            return;
        }
        // The folders above in the same row would be left open when the row falls apart.
        const shown = TREE_MODEL.rowOfPath(state.treeView ? state.treeView.rows : [], path);
        (shown ? shown.parts.map(part => part.path) : [path]).forEach(folder => state.expandedDirs.delete(folder));
        renderTree();
    }

    // Unfolds a folder and, as long as there is only one folder in it, that one too.
    async function openTreeFolder(path) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const here = sameWorkspace(target);
        const tree = fileTree(target);
        const asked = tree.query ? tree.toggled : target.expandedDirs;
        const shown = TREE_MODEL.rowOfPath(target.treeView ? target.treeView.rows : [], path);
        if (!tree.query) (shown ? shown.parts.map(part => part.path) : [path]).forEach(folder => target.expandedDirs.add(folder));
        tree.failed.delete(path);
        renderTree();
        let folder = path;
        for (let deep = 0; deep < 32; deep += 1) {
            const known = target.treeCache[folder];
            const old = known && Date.now() - (tree.readAt.get(folder) || 0) > TREE_STALE_MS;
            // A known folder is shown at once. Whether something has changed in it turns out a moment later.
            if (old) runAsyncStep(target, () => readTreeFolder(folder)).then(() => { if (here()) runWithInstance(target, renderTree); });
            const entries = known || await runAsyncStep(target, () => readTreeFolder(folder));
            if (!here()) return;
            if (!entries || entries.length !== 1 || entries[0].type !== 'directory' || !asked.has(folder)) break;
            folder = entries[0].path;
            if (!tree.query) target.expandedDirs.add(folder);
            else asked.add(folder);
        }
        runWithInstance(target, renderTree);
    }

    function collapseAllDirectories() {
        state.expandedDirs.clear();
        state.selectedDir = state.currentPath;
        renderTree();
    }

    // Looks into collapsed folders that seem to hold one folder and nothing else, so that they share a row before anybody
    // opens them, as in "cmd/orbit".
    function scheduleTreeChains() {
        clearTimeout(state.treeChainTimer);
        if (!state.booted || fileTree().query || !projectFiles().length || projectIndex().growing) return;
        state.treeChainTimer = setTimeout(bind(findTreeChains), 250);
    }

    async function findTreeChains() {
        const target = state;
        const { treeView } = target;
        if (!treeView) return;
        const { tree } = treeView;
        const { looked, looking } = tree;
        const here = sameWorkspace(target);
        const names = projectFiles();
        // The same list of files says the same about a folder each time.
        if (!tree.chains || tree.chains.names !== names) tree.chains = { names, asked: new Set() };
        const { asked } = tree.chains;
        const unknown = treeView.rows.filter(row => row.type === 'directory' && !row.expanded && !target.treeCache[row.path] && !looked.has(row.path) && !asked.has(row.path)).map(row => row.path);
        if (!unknown.length) return;
        unknown.forEach(folder => asked.add(folder));
        const finder = TREE_MODEL.chainFinder(unknown, WORKSPACE_ROOT);
        const rest = workInPieces();
        for (let at = 0; at < names.length; at += 1) {
            finder.add(names[at]);
            if (at % 1000 === 999) await rest();
        }
        if (!here()) return;
        const found = finder.found();
        const folders = found.slice(0, TREE_CHAIN_LOOKS);
        folders.forEach(folder => looked.add(folder));
        found.slice(TREE_CHAIN_LOOKS).forEach(folder => asked.delete(folder)); // They come next.
        await treeInParallel(folders, here, async folder => {
            // The row stays as it is until the end is known: a name that grows piece by piece would be restless.
            looking.add(folder);
            let at = folder;
            for (let next = folder; next && here();) {
                at = next;
                const entries = await runAsyncStep(target, () => readTreeFolder(at, { quiet: true }));
                next = entries && entries.length === 1 && entries[0].type === 'directory' ? entries[0].path : '';
            }
            looking.delete(folder);
            // Somebody has unfolded it meanwhile.
            if (here() && target.expandedDirs.has(folder)) for (let way = at; TREE_MODEL.isInside(way, folder); way = parentPath(way)) target.expandedDirs.add(way);
        });
        if (folders.length && here()) runWithInstance(target, renderTree);
    }

    // The list of all files is on its way when a workspace opens, see project-index.js.
    on('workspace', () => {
        const target = state;
        const here = sameWorkspace(target);
        clearTimeout(target.treeIndexTimer);
        target.treeIndexTimer = setTimeout(() => {
            if (!here()) return;
            const index = projectIndex(target);
            Promise.resolve(index.loading || (!index.files && runWithInstance(target, () => refreshProjectIndex()))).then(() => { if (here()) runWithInstance(target, renderTree); });
        }, 1800);
    });

    /* ---- Finding a file ---- */

    // Resolves true when the row is there.
    async function revealInTree(path) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const file = normalizeCodeStudioPath(path);
        const root = target.currentPath;
        if (!TREE_MODEL.isInside(file, root)) return false;
        const same = sameWorkspace(target);
        const here = () => same() && target.currentPath === root;
        const folders = [];
        for (let at = parentPath(file); at !== root; at = parentPath(at)) folders.push(at);
        folders.forEach(folder => target.expandedDirs.add(folder));
        const holds = target.treeCache[parentPath(file)];
        const missing = folders.filter(folder => !target.treeCache[folder]);
        // A listing that does not know the file is older than the file.
        if (holds && baseName(file) !== '-' && !holds.some(entry => entry.path === file)) missing.push(parentPath(file));
        await treeInParallel(missing, here, folder => runAsyncStep(target, () => readTreeFolder(folder)));
        if (!here()) return false;
        return runWithInstance(target, () => {
            folders.forEach(folder => {
                if (target.treeCache[folder]) return;
                target.expandedDirs.delete(folder);
                fileTree().failed.delete(folder);
            });
            renderTree();
            return showTreeRow(file);
        });
    }

    async function revealFileInTree(path) {
        const target = state;
        if (!path) return;
        showView('files');
        if (fileTree().query) setTreeFilter('');
        if (!TREE_MODEL.isInside(path, state.currentPath)) await refreshFiles(WORKSPACE_ROOT);
        const found = await runAsyncStep(target, () => revealInTree(path));
        if (isLiveInstance(target)) runWithInstance(target, () => {
            if (found) focusTreeRow(path);
            else flashStatus(tr('codeStudio.notInTree', '{{name}} is not in the file tree.', { name: baseName(path) }), 5000);
        });
    }

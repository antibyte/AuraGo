    // The ways into a comparison. Every one names two versions; the same pair again brings its tab to the front.

    // preview: the tab gives way to the next comparison that is only looked at. reuse: this tab shows the new pair. reveal: where
    // it opens ({ line, side }, 'first', 'last'). fields: what the tab is for others, as the lists that mark its row.
    function openDiff(left, right, { title = '', path = right.path || left.path, preview = false, reveal = null, reuse = null, ...fields } = {}) {
        const key = DIFF.pairKey(left, right);
        const tabs = state.openTabs.filter(tab => tab.kind === 'diff');
        const open = tabs.find(tab => tab.key === key);
        revealGitEditor();
        if (open && open.diff && open === activeTab()) {
            if (!preview) keepTab(open);
            if (reveal) open.diff.reveal(reveal);
            open.kindHandle.focus();
            return open;
        }
        const slot = open ? null : reuse || (preview && tabs.find(tab => tab.preview && !tab.pinned)) || null;
        if (slot) Object.assign(slot, { key, diffKept: null, diffPlace: undefined });
        // The same objects for the same pair: openEditorKind() builds the tab again when a field is another one.
        const tab = openEditorKind('diff', {
            key, title, path, left: open ? open.left : left, right: open ? open.right : right, reveal,
            preview: open ? !!open.preview && preview : slot && reuse ? !!slot.preview : preview,
            repository: undefined, gitPath: '', staged: null, commitHash: '', parents: null, fromLastTime: false, ...fields
        });
        refreshGitRows();
        return tab;
    }

    /* ---- Git ---- */

    function gitSide(ref, repository, file, more) {
        return { type: 'git', ref, repository, path: GIT_MODEL.workspacePath(repository, file), ...more };
    }

    function gitDiffSides(id, repository, file) {
        const change = gitChangesOf(repository).find(item => item.path === file);
        const original = change && (change.original || change.original_path);
        const path = GIT_MODEL.workspacePath(repository, file);
        // Its text is the one that the file had under its old name.
        const head = () => gitSide('HEAD', repository, original || file, original ? { renamed: true } : {});
        if (id === 'staged') return [head(), gitSide(':0', repository, file)];
        return [id === 'head' ? head() : gitSide(':0', repository, file), { type: 'file', path }];
    }

    // What is staged of a file, or what is not. path is relative to the repository.
    function openGitDiff(path, staged = false, { repository = state.gitRepository, ...options } = {}) {
        return openDiff(...gitDiffSides(staged ? 'staged' : 'unstaged', repository, path), { ...options, repository, gitPath: path, staged: !!staged });
    }

    // The same file, other versions: what the button in the head of the comparison offers.
    function switchDiffPair(tab, id) {
        const { repository } = tab.left;
        const file = gitFileIn(repository, tab.path);
        return openDiff(...gitDiffSides(id, repository, file), { reuse: tab, repository, gitPath: file, staged: id === 'head' ? null : id === 'staged' });
    }

    // One file of a commit: what it was before, and after it. A merge has several commits before it; the first one counts unless
    // parent names another.
    function openGitCommitFile(commit, file, { preview = false, reveal = null, parent = '', reuse = null } = {}) {
        const { hash, parents = [] } = commit;
        const repository = state.gitRepository;
        const old = file.old_path || file.path;
        const before = parent && parent !== parents[0] ? parent : hash + '^';
        const left = gitSide(before, repository, old, { ...(old !== file.path ? { renamed: true } : {}), ...(parents.length ? {} : { first: true }) });
        return openDiff(left, gitSide(hash, repository, file.path), {
            preview, reveal, reuse, title: `${baseName(file.path)} (${hash.slice(0, 7)})`, repository, commitHash: hash, gitPath: file.path, parents
        });
    }

    // A merge has several commits before it: which one the file is compared with.
    function diffParentMenu(tab) {
        const { commitHash: hash, parents, left, gitPath } = tab;
        if (!hash || !parents || parents.length < 2 || left.type !== 'git') return [];
        const file = { path: gitPath, old_path: gitFileIn(left.repository, left.path) };
        return parents.map((parent, index) => ({
            type: 'radio', label: tr('codeStudio.diffAgainstParent', 'Against parent {{number}} ({{hash}})', { number: index + 1, hash: parent.slice(0, 7) }), checked: left.ref === parent || (!index && left.ref === hash + '^'),
            run: () => openGitCommitFile({ hash, parents }, file, { parent, reuse: tab })
        }));
    }

    /* ---- Files ---- */

    function compareWithSaved(tab) {
        return openDiff({ type: 'disk', path: tab.path }, { type: 'file', path: tab.path });
    }

    function compareFiles(from, to) {
        return openDiff({ type: 'file', path: from }, { type: 'file', path: to });
    }

    // Both versions of a file with conflicts, whole. Without a conflict in Git (marks somebody has committed) only the lines of
    // the two sides can be compared.
    function compareConflict(tab, view, block) {
        const { ours, theirs } = conflictNames(block, tab);
        const { doc } = view.state;
        const lines = docLines(doc, block.ours.from, block.ours.to);
        if (tab.gitBase && tab.gitBase.conflicted) {
            const { repository, file } = tab.gitBase;
            return openDiff(gitSide(':2', repository, file, { name: ours }), gitSide(':3', repository, file, { name: theirs }), { reveal: { side: 'a', text: lines.join('\n') } });
        }
        const side = (name, part) => ({ type: 'text', path: tab.path, text: docLines(doc, part.from, part.to).join('\n'), name, label: `${tab.path}\n${part.from}\n${name}` });
        return openDiff(side(ours, block.ours), side(theirs, block.theirs), { path: tab.path, title: tr('codeStudio.conflictCompareTab', '{{name}} (both versions)', { name: baseName(tab.path) }) });
    }

    // Where these lines stand in a text, from zero; the first line when they are not to be found.
    function placeOfLines(text, part) {
        const at = part ? `\n${text}\n`.indexOf(`\n${part}\n`) : -1;
        return at < 0 ? 0 : text.slice(0, at).split('\n').length - (at ? 0 : 1);
    }

    /* ---- Files that move ---- */

    // The file lies at another path now. Git still knows its old one, and what was typed belongs to the tab, which has moved.
    // true when a comparison on the screen has to be built again.
    function diffsFollowFile(from, to) {
        const moved = path => (FILE_MOVES.isWithin(path, from) ? FILE_MOVES.movedPath(path, from, to) : path);
        let shown = false;
        state.openTabs.filter(tab => tab.kind === 'diff').forEach(tab => {
            const follow = source => (['file', 'disk', 'history'].includes(source.type) && moved(source.path) !== source.path ? { ...source, path: moved(source.path) } : source);
            const [left, right] = [follow(tab.left), follow(tab.right)];
            if (left === tab.left && right === tab.right) return;
            if (tab.diff && tab.kindHandle) {
                shown = true;
                unmountEditorKind(tab); // It keeps its place under the old name first.
            }
            const key = DIFF.pairKey(left, right);
            if (tab.diffKept) tab.diffKept.key = key;
            Object.assign(tab, { left, right, key, path: right.path || left.path });
        });
        return shown;
    }

    // Files that are gone, or back: a comparison that shows them reads them again.
    function diffsLookAgain(meant) {
        state.openTabs.forEach(({ kind, left, right, diff }) => {
            if (kind === 'diff' && diff && [left, right].some(source => (source.type === 'file' || source.type === 'disk') && meant(source.path))) diff.load({ quiet: true });
        });
    }

    /* ---- Tabs that come back ---- */

    // For the memory of the window: the comparisons with their place among the tabs that come back.
    function storedDiffs() {
        const back = state.openTabs.map(tab => [tab, tab.kind === 'diff' ? DIFF.storedTab(tab) : null]).filter(([tab, stored]) => stored || isSourceTab(tab) || isBesideTab(tab));
        return back.flatMap(([tab, stored], at) => (stored
            ? [{ ...stored, at, active: tab === activeTab(), preview: !!tab.preview, title: tab.title || '', commit: tab.commitHash || '', parents: tab.parents && tab.parents.length > 1 ? tab.parents : [] }] : []));
    }

    // Puts them back among the files that are open again.
    function restoreDiffs(list) {
        (list || []).forEach(item => {
            const tab = restoredDiff(item);
            if (!tab || state.openTabs.some(other => other.kind === 'diff' && other.key === tab.key)) return;
            const at = Math.max(0, Math.min(state.openTabs.length, Number.isInteger(item.at) ? item.at : state.openTabs.length));
            state.openTabs.splice(at, 0, tab);
            if (item.active === true) state.activeTabIndex = at;
            else if (state.activeTabIndex >= at || state.activeTabIndex < 0) state.activeTabIndex += 1;
        });
    }

    function restoredDiff(item) {
        const stored = DIFF.storedTab(item);
        if (!stored) return null;
        const { left, right, pinned = false } = stored;
        const kind = DIFF.pairKind(left, right);
        const inGit = kind === 'unstaged' || kind === 'staged';
        const { repository } = left.type === 'git' ? left : right;
        const hashes = (Array.isArray(item.parents) ? item.parents : []).filter(DIFF.isHash);
        return {
            kind: 'diff', key: DIFF.pairKey(left, right), title: typeof item.title === 'string' ? item.title.slice(0, 400) : '', path: right.path || left.path, language: '', content: '', modified: false, view: null, views: [],
            left, right, pinned, preview: item.preview === true, repository, commitHash: DIFF.isHash(item.commit) ? item.commit : '', staged: inGit ? kind === 'staged' : null,
            gitPath: typeof repository === 'string' ? gitFileIn(repository, right.path || left.path) : '', parents: hashes, reveal: null, fromLastTime: true
        };
    }

    // The history was cleared since last time, or the version was too old to be kept.
    function dropLostVersion(tab) {
        closeTab(state.openTabs.indexOf(tab), true);
        flashStatus(tr('codeStudio.diffVersionDropped', 'A version of {{name}} is no longer in the local history, its tab is closed.', { name: baseName(tab.path) }), 10000);
    }

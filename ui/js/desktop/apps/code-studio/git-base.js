    // What Git has of the files that are open in an editor: their text in HEAD and in the index. The marks of changed lines,
    // the blame of a line and the conflicts all start from here.
    //
    //   tab.gitBase = { repository, file, commit, state, head, index, conflicted, renamedFrom }
    //     state   'ready'      both texts are here and can be compared
    //             'conflict'   a merge left several versions
    //             'none'       untracked, ignored, binary, too large, a link, a submodule or in no repository
    //     head, index   { blob, raw, doc, missing }; the same object when both have the same text. raw is what Git has, doc has "\n"
    //   gitBaseChanged(tab, { text, commit })   is called with every new one
    //
    // Read for the tabs that are shown, again when the state of Git was read. A text that is known already is not sent again.
    // Nobody asked for these requests, so a failure is silent: what was known stays, and the next look at Git tries again.

    const CHANGES = window.CodeStudioChangeModel;
    const GIT_BASE_RETRY_MS = 4000;
    const GIT_BASE_PATIENCE_MS = 15000; // a request without an answer for so long holds up nobody

    // The repository a file belongs to, null for a file outside of all of them.
    function gitBaseRepository(path) {
        const { list } = state.gitReview.found;
        // Without the list only the shown repository is known, and that it exists.
        const known = list.length ? list : state.gitIsRepo ? [{ path: state.gitRepository }] : [];
        const own = GIT_MODEL.repositoryOf(path, known);
        return own ? own.path : null;
    }

    function gitFileIn(repository, path) {
        return path.slice(GIT_MODEL.workspacePath(repository, '').length + 1);
    }

    // The changes Git lists for a repository, also for one that is not the shown one.
    function gitChangesOf(repository) {
        if (repository === state.gitRepository) return state.gitChanges;
        const shot = state.gitReview.found.shots.get(repository);
        return shot ? shot.changes : [];
    }

    function gitBaseSide(answer) {
        const cm = state.cmModule;
        const raw = answer.missing ? '' : String(answer.content || '');
        return { blob: answer.missing ? '' : answer.blob, raw, doc: cm.Text.of(raw.replace(/\r\n/g, '\n').split('\n')), missing: !!answer.missing };
    }

    async function loadGitBase(tab) {
        const target = state;
        if (!isSourceTab(tab) || tab.problem || !target.cmModule || target.editorType !== 'codemirror' || !workspaceHas('git', target)) return;
        const { path } = tab;
        const turn = target.gitBaseTurn || 0;
        const running = tab.gitBaseRead && tab.gitBaseRead.path === path ? tab.gitBaseRead : null;
        if (running && running.turn === turn) return;
        const repository = gitBaseRepository(path);
        const file = repository === null ? '' : gitFileIn(repository, path);
        // Before the first answer nobody knows whether there is a repository.
        if (repository === null && !target.gitReview.found.loaded) return;
        // What is on its way is waited for and then asked again. Thrown away, it would never arrive on a slow computer where
        // Git is looked at more often than it answers.
        if (running && !running.done && running.repository === repository && performance.now() - running.since < GIT_BASE_PATIENCE_MS) {
            running.again = true;
            return;
        }
        const read = tab.gitBaseRead = { turn, path, repository, since: performance.now(), done: false, again: false };
        const none = { repository, file, commit: '', state: 'none', head: null, index: null, conflicted: false, renamedFrom: '' };
        if (repository === null || !file || /(^|\/)\.git(\/|$)/.test(file)) {
            read.done = true;
            takeGitBase(tab, none);
            return;
        }
        const old = tab.gitBase && tab.gitBase.repository === repository && tab.gitBase.file === file ? tab.gitBase : null;
        const ask = requestsOf(target);
        const current = () => tab.gitBaseRead === read && target.openTabs.includes(tab) && tab.path === path && !tab.problem;
        const get = async (ref, name, side) => {
            const answer = await ask(() => apiClient.gitFile(name, ref, side && side.blob, repository));
            if (!current()) throw new DOMException('Another answer counts', 'AbortError');
            return answer;
        };
        // An answer that does not say what the text is counts as no answer, never as an empty file.
        const usable = answer => !answer.binary && !answer.truncated && !answer.submodule && !/^(12|16)/.test(answer.mode || '')
            && (typeof answer.content === 'string' || !!answer.unchanged || !!answer.missing);
        const take = (answer, side) => (answer.unchanged ? side : runWithInstance(target, () => gitBaseSide(answer)));
        try {
            let answer = await get('HEAD', file, old && old.head);
            const { commit, index_blob: indexBlob } = answer;
            const base = { ...none, commit, conflicted: !!answer.conflicted };
            // A file that was renamed with Git is compared with the one it was.
            const change = answer.missing && indexBlob ? runWithInstance(target, () => gitChangesOf(repository).find(item => item.path === file && item.original_path)) : null;
            if (change) {
                base.renamedFrom = change.original_path;
                answer = await get('HEAD', change.original_path, old && old.renamedFrom === change.original_path ? old.head : null);
            }
            if (base.conflicted) {
                base.state = 'conflict';
                if (usable(answer)) base.head = take(answer, old && old.head);
            } else if ((indexBlob || !answer.missing) && usable(answer)) {
                base.head = take(answer, old && old.head);
                if (!indexBlob) {
                    // Taken out of the index: there is nothing that a part could be staged into.
                    base.index = base.head;
                    base.unlisted = true;
                    base.state = 'ready';
                } else if (indexBlob === base.head.blob) {
                    base.index = base.head;
                    base.state = 'ready';
                } else if (old && old.index && old.index.blob === indexBlob) {
                    base.index = old.index;
                    base.state = 'ready';
                } else {
                    const staged = await get(':0', file, null);
                    if (usable(staged) && !staged.missing) {
                        base.index = take(staged, null);
                        base.state = 'ready';
                    }
                }
            }
            read.done = true;
            runWithInstance(target, () => {
                takeGitBase(tab, base);
                if (read.again) loadGitBase(tab);
            });
        } catch (_) {
            if (tab.gitBaseRead !== read) return;
            // The next look at Git asks again. When nothing happens there, once more after a while.
            tab.gitBaseRead = null;
            if (tab.gitBaseFailed === turn && !read.again) return;
            tab.gitBaseFailed = turn;
            setTimeout(bindInstance(target, () => { if (isLiveInstance(target) && target.openTabs.includes(tab) && editorViewsOf(tab).length) loadGitBase(tab); }), read.again ? 0 : GIT_BASE_RETRY_MS);
        }
    }

    function takeGitBase(tab, base) {
        const old = tab.gitBase;
        const same = (a, b) => a === b || (!!a && !!b && a.blob === b.blob && a.missing === b.missing);
        const text = !old || old.state !== base.state || old.file !== base.file || old.repository !== base.repository || !same(old.head, base.head) || !same(old.index, base.index);
        const commit = !old || old.commit !== base.commit || old.file !== base.file || old.repository !== base.repository || old.renamedFrom !== base.renamedFrom;
        // The old objects stay when they say the same: what was worked out from them is kept with them.
        tab.gitBase = text || commit ? { ...base, head: old && same(old.head, base.head) ? old.head : base.head, index: old && same(old.index, base.index) ? old.index : base.index } : old;
        if (text || commit) gitBaseChanged(tab, { text, commit });
    }

    function gitBaseChanged(tab, what) {
        if (what.text) {
            showTabChanges(tab);
            showTabConflicts(tab);
        }
        if (what.commit) refreshGitBlame(tab);
    }

    on('git-status', () => {
        state.gitBaseTurn = (state.gitBaseTurn || 0) + 1;
        state.openTabs.forEach(tab => { if (editorViewsOf(tab).length) loadGitBase(tab); });
    });
    // When a look at Git is due anyway, as after a file was made, that one asks.
    on('editor-mount', ({ tab }) => { if (!gitRefreshIsDue()) loadGitBase(tab); });

    /* ---- Versions to compare ---- */

    // { type: 'git', ref: 'HEAD' | ':0' | ':1' | ':2' | ':3' | hash | hash + '^', path }, path as in the workspace. Without
    // repository the one that the file belongs to.
    function gitVersionLabel(ref) {
        switch (ref) {
            case 'HEAD': return tr('codeStudio.gitVersionHead', 'Last commit');
            case ':0': return tr('codeStudio.gitVersionIndex', 'Staged');
            case ':1': return tr('codeStudio.gitVersionBase', 'Common version');
            case ':2': return tr('codeStudio.gitVersionOurs', 'Current version');
            case ':3': return tr('codeStudio.gitVersionTheirs', 'Incoming version');
            default: return ref.endsWith('^') ? tr('codeStudio.gitVersionBefore', 'Before {{hash}}', { hash: ref.slice(0, 7) }) : ref.slice(0, 7);
        }
    }

    // known: an answer of before; when Git still has the same text it is not sent again and the same answer comes back. Beyond
    // what every source says there are the text as Git has it (raw), its blob, the mode and whether it is a submodule.
    // first: the commit has none before it, so the file was not there.
    registerDocSource('git', async ({ ref, path, repository = gitBaseRepository(path), renamed, first }, { known } = {}) => {
        const label = first ? tr('codeStudio.gitNoVersionBefore', 'Not there before') : gitVersionLabel(ref);
        if (repository === null || first) return { label, path, missing: true };
        const same = known && known.blob && known.path === path ? known : null;
        const { content, blob, mode, commit, size, missing, binary, truncated, submodule, conflicted, unchanged } = await apiClient.gitFile(gitFileIn(repository, path), ref, same ? same.blob : '', repository);
        const facts = { label, path, renamed: !!renamed, mode, commit, size, conflicted: !!conflicted };
        if (unchanged && same) return Object.assign(same, facts);
        return { ...facts, text: content, raw: typeof content === 'string' ? content : '', blob: missing ? '' : blob, missing, binary, truncated, submodule: !!submodule };
    });

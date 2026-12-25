    // A comparison that is too large for two editors: the patch that Git writes, as in the tab of a commit (patch-view.js).

    // Answers { dispose, counts } at once and fills body when the patch is here.
    function mountDiffPatch(body, diff) {
        const target = state;
        const ask = requestsOf(target);
        const { tab, kind, left, right } = diff;
        const stop = new AbortController();
        const counts = { added: 0, removed: 0 };
        const patch = { counts, dispose() { stop.abort(); if (view) view.dispose(); view = null; } };
        let view = null;
        const read = async () => {
            if (kind === 'unstaged' || kind === 'staged') {
                const answer = await ask(() => apiClient.gitDiff(gitFileIn(tab.left.repository, tab.path), kind === 'staged', kind === 'unstaged' && left.missing, tab.left.repository));
                return { text: answer.diff || '', cut: !!answer.truncated, binary: !!answer.binary };
            }
            if (tab.commitHash) {
                const known = target.gitRepository === tab.repository && target.gitReview.history.commits.get(tab.commitHash);
                const commit = known && known.commit || await ask(() => apiClient.gitShow(tab.commitHash, tab.repository));
                const { text, last } = gitPatchOfFile(commit.diff, tab.gitPath);
                return { text, cut: !!commit.truncated && last };
            }
            return { text: '' };
        };
        const large = () => {
            diff.patch = null;
            tellDiffReason(diff, { why: 'large' });
        };
        body.innerHTML = `<div class="cs-diff-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></div>`;
        runAsyncStep(target, read).then(bindInstance(target, ({ text, cut, binary }) => {
            if (stop.signal.aborted) return;
            const read = PATCH.readPatch(text, { truncated: cut });
            if (binary || !read.rows.some(({ kind }) => kind === 'line')) {
                large();
                return;
            }
            Object.assign(counts, { added: read.added, removed: read.removed });
            const note = cut ? tr('codeStudio.diffPatchCut', 'Too much for a comparison. This is the beginning of the changes as Git writes them, only to read.') : tr('codeStudio.diffPatch', 'Too much for a comparison. These are the changes as Git writes them, only to read.');
            const host = diffElement('cs-diff-body');
            body.innerHTML = `<div class="cs-diff-note">${csIcon('info', 14)}<span>${esc(note)}</span></div>`;
            body.append(host);
            view = mountPatchView(host, tab, { patch: read, label: signName(baseName(tab.path)), names: false });
            if (activeTab() === tab) syncFindWidget();
            diff.redraw();
        }), bindInstance(target, err => {
            if (stop.signal.aborted) return;
            if (left && right) large();
            else throw err;
        }));
        return patch;
    }

    function goInDiff(diff, step, options) {
        return diff.tab.patchView ? diff.tab.patchView.step(step) : stepInDiff(diff, step, options);
    }

    // The part of a patch that belongs to one file, and whether it is the last one, which is not whole when the patch was cut. An
    // empty text when it is not in it.
    function gitPatchOfFile(text, path) {
        const lines = String(text || '').split('\n');
        const heads = lines.reduce((found, line, index) => (line.startsWith('diff --') ? [...found, index] : found), []);
        const at = heads.findIndex(index => GIT_MODEL.patchFile(lines[index]) === path);
        return { text: at < 0 ? '' : lines.slice(heads[at], heads[at + 1]).join('\n').replace(/\n$/, ''), last: at === heads.length - 1 };
    }

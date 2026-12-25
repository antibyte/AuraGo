    // A language server works out a change for the files as they are at that moment, and names lines and columns. Applied to
    // another version of a file, they hit something else. So every file keeps the version it was worked out for, and before the
    // first one is written all of them are compared once more:
    //
    //   await lspActKeepVersions(target, files, settings, here)   when the change arrives; sets file.base
    //   await lspActCompareVersions(target, files, here)          before anything is written
    //       Both resolve with { moved, now }. moved: [{ file, why }], those that are something else now. Nothing is written then,
    //       or half of a rename would be. now: Map(path -> version), what the changes are applied to
    //
    // A version is { text, tab } for an open file, { text, sha, eol } for one on disk, or { problem }, a sentence.

    const LSP_ACT_READS = 6; // so many at a time

    async function lspActKeepVersions(target, files, settings, here) {
        const now = await lspActVersions(target, files, here);
        files.forEach(file => {
            const version = now.get(file.path);
            // What was typed while the server was still thinking is not in its answer.
            const before = version.tab && settings.docsBefore ? settings.docsBefore.get(version.tab) : undefined;
            file.base = before === undefined ? version : { ...version, text: before };
        });
        return { moved: lspActMoved(files.filter(({ base }) => !base.problem), now), now };
    }

    async function lspActCompareVersions(target, files, here) {
        const now = await lspActVersions(target, files, here);
        return { moved: lspActMoved(files, now), now };
    }

    function lspActMoved(files, now) { return files.map(file => ({ file, why: lspActWhyMoved(file, now.get(file.path)) })).filter(({ why }) => why); }

    // '' while the change still fits. 'unsaved': the server only knows the saved text of a tab that is not in front.
    function lspActWhyMoved({ base }, version) {
        if (version.problem || !DOC.sameText(base.text, version.text)) return 'changed';
        const { tab } = version;
        if (!tab) return '';
        return tab.pathMutation ? 'changed' : tab.modified && !lspActLiveView(tab) ? 'unsaved' : '';
    }

    async function lspActVersions(target, files, here) {
        const versions = new Map();
        const waiting = files.slice();
        const read = async () => {
            for (let file = waiting.shift(); file && here(); file = waiting.shift()) versions.set(file.path, await lspActVersion(target, file.path));
        };
        await Promise.all(Array.from({ length: LSP_ACT_READS }, read));
        if (!here()) throw workspaceChangedError(false);
        return versions;
    }

    async function lspActVersion(target, path) {
        const inTab = () => runWithInstance(target, () => {
            const tab = lspActOpenTab(path);
            return tab && { tab, text: lspActDocKey(tab) };
        });
        const label = searchResultLabel(path);
        const open = inTab();
        if (open) return open;
        let file;
        try {
            file = await runAsyncStep(target, () => apiClient.file(path));
        } catch (err) {
            return { problem: lspActFailure(label, err) };
        }
        // It can have been opened meanwhile, or the window has gone.
        const opened = file && inTab();
        if (opened || !file) return opened || { problem: lspActMovedText(label) };
        const { text, eol } = DOC.splitDiskText(file.content);
        // Text with U+FFFD is not valid UTF-8; writing it back would corrupt the file.
        if (file.binary === true || text.includes(LSP_ACT_INVALID_TEXT)) return { problem: tr('codeStudio.replaceSkippedEncoding', '{{path}}: not plain UTF-8 text, skipped', { path: label }) };
        return { text, eol, sha: typeof file.sha === 'string' ? file.sha : undefined };
    }

    // The same action for the files as they are now. Unsaved text is saved first; without that the server does not know it.
    async function lspActAgain(target, moved, again) {
        const tabs = moved.filter(({ why }) => why === 'unsaved').map(({ file }) => runWithInstance(target, () => lspActOpenTab(file.path))).filter(Boolean);
        const here = sameWorkspace(target);
        const saved = await Promise.all(tabs.map(tab => saveForGood(target, tab)));
        if (!here()) return;
        runWithInstance(target, () => {
            if (!saved.every(Boolean)) {
                showUnsavedTabs(tabs.filter((tab, index) => !saved[index]));
                return;
            }
            lspNotifyFilesChanged(moved.map(({ file }) => ({ path: file.path, type: 2 })));
            again();
        });
    }

    // Texts to compare, whatever they come from: the file as it is now, a version in Git or in the local history, a text.
    //
    //   registerDocSource('git', async (source, { signal }) => ({ text, label, missing, binary, truncated, readOnly }))
    //   await loadDocSource({ type: 'git', ref: 'HEAD', path }, { signal })
    //
    // The answer always has all fields; text has "\n" between its lines. missing: there is no such version, as for a new file.
    // readOnly is true unless the source says otherwise. A source that fails rejects, and whoever asked shows the reason.
    // Behind an await a source is outside of its window: what it needs of state, canWrite() and the like it asks before.
    // 'file', 'disk' and 'text' are here; the answer for 'file' has its tab when the file is open: that text is the one to change.

    const docSourceTable = new Map();

    function registerDocSource(type, load) {
        return registerExtensionPoint(docSourceTable, 'document source', type, { load }, ['load']);
    }

    async function loadDocSource(source, { signal } = {}) {
        const type = source && source.type;
        const entry = docSourceTable.get(type);
        if (!entry) throw new Error(`There is no document source "${type}"`);
        const answer = await runAsyncStep(state, () => entry.load(source, { signal })) || {};
        if (signal) signal.throwIfAborted();
        return {
            label: '', binary: false, truncated: false, readOnly: true, ...answer,
            text: DOC.plainText(answer.text).text, missing: !!answer.missing
        };
    }

    registerDocSource('text', async ({ text, label }) => ({ text, label }));

    registerDocSource('file', async ({ path }) => {
        const label = tr('codeStudio.fileNow', 'File now');
        const target = state;
        const readOnly = !canWrite();
        const tab = target.openTabs.find(item => isSourceTab(item) && item.path === path && !item.problem);
        // Places in a text with mixed line ends are others than in the one that is compared.
        if (tab) return tab.mixed ? { text: editorValue(tab), label } : { text: editorValue(tab), label, readOnly, tab };
        const read = await readTabFile(target, path, true);
        if (!read || read.gone) return { label, missing: true };
        if (!read.problem) return { text: read.file.content, label, readOnly };
        if (read.problem.kind === 'binary') return { label, binary: true };
        if (read.problem.kind === 'too-large') return { label, truncated: true };
        throw new Error(runWithInstance(target, () => readProblemLine({ path }, read.problem)));
    });

    // What is on disk, also while the file is open here with another text.
    registerDocSource('disk', async ({ path }) => {
        const label = tr('codeStudio.compareDisk', 'On disk');
        const target = state;
        const read = await readTabFile(target, path, true);
        if (!read || read.gone) return { label, missing: true };
        if (!read.problem) return { text: read.file.content, label };
        if (read.problem.kind === 'binary') return { label, binary: true };
        throw new Error(runWithInstance(target, () => readProblemLine({ path }, read.problem)));
    });
